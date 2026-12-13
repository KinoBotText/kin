import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import {
  getStorageMode,
  getStoreState,
  hashPassword,
  updateStoreState,
  verifyPasswordHash,
} from './server/store.ts';
import {
  MOOD_COLLECTIONS,
  discoverByMood,
  findTmdbMatch,
  getHomeCatalog,
  getMovieDetail,
  isTmdbConfigured,
  searchMovies,
} from './server/tmdb.ts';
import { analyzeMovieFrame } from './server/gemini.ts';
import {
  downloadTelegramPhoto,
  getTelegramDiagnostics,
  getTelegramWebhookSecret,
  isTelegramBotConfigured,
  registerTelegramWebhook,
  sendTelegramMessage,
  verifyTelegramInitData,
} from './server/telegram.ts';
import { extractFilmIdFromParam, slugifyRu } from './src/utils/slug.ts';
import type {
  AdBanner,
  AdPlacement,
  CuratedFilmRecord,
  FrameIdentifyCandidate,
  NewsArticle,
  WatchLink,
  WatchlistItem,
} from './src/types/cinema.ts';

const PORT = Number(process.env.PORT) || 3000;
function resolveSessionSecret(): string {
  const explicit = process.env.ADMIN_SESSION_SECRET?.trim();
  if (explicit) return explicit;
  const seed = [
    process.env.ADMIN_PASSWORD?.trim(),
    process.env.DATABASE_URL?.trim(),
    process.env.TELEGRAM_BOT_TOKEN?.trim(),
  ]
    .filter(Boolean)
    .join('|');
  if (seed) {
    return crypto
      .createHmac('sha256', 'kinokod-session-secret-v1')
      .update(seed)
      .digest('hex');
  }
  return crypto.randomBytes(32).toString('hex');
}
const SESSION_SECRET = resolveSessionSecret();
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const DAILY_FRAME_LIMIT = 12;

// Per-IP daily quota tracker for fresh Gemini frame analyses (cache hits do not consume quota)
const frameQuotaMap = new Map<string, { count: number; resetAt: number }>();

function checkAndConsumeQuota(ip: string, consume: boolean): { allowed: boolean; remaining: number } {
  const now = Date.now();
  const windowMs = 24 * 60 * 60 * 1000;
  let entry = frameQuotaMap.get(ip);
  if (!entry || now > entry.resetAt) {
    entry = { count: 0, resetAt: now + windowMs };
    frameQuotaMap.set(ip, entry);
  }
  if (entry.count >= DAILY_FRAME_LIMIT) {
    return { allowed: false, remaining: 0 };
  }
  if (consume) {
    entry.count += 1;
  }
  return { allowed: true, remaining: Math.max(0, DAILY_FRAME_LIMIT - entry.count) };
}

function sanitizeHttpUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function sanitizeImageOrPath(rawUrl: string | undefined): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/src/assets/images/')) {
    return trimmed;
  }
  return sanitizeHttpUrl(trimmed) ?? '';
}

function createSessionToken(): string {
  const payload = Buffer.from(
    JSON.stringify({ role: 'admin', exp: Date.now() + SESSION_TTL_MS })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      role?: string;
      exp?: number;
    };
    return decoded.role === 'admin' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

function timingSafeComparePlain(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token || !verifySessionToken(token)) {
    res.status(401).json({ error: 'Требуется авторизация администратора.' });
    return;
  }
  next();
}

function getBaseUrl(req: Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL') {
    let normalized = envUrl.replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(normalized)) {
      normalized = `https://${normalized}`;
    } else if (
      normalized.startsWith('http://') &&
      !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(normalized)
    ) {
      normalized = normalized.replace(/^http:\/\//i, 'https://');
    }
    return normalized;
  }
  const host = req.get('host') || 'localhost:3000';
  const protoHeader = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const isLocal = /^(localhost|127\.0\.0\.1)(:|$)/i.test(host);
  const proto = isLocal ? protoHeader || 'http' : 'https';
  return `${proto}://${host}`;
}

interface FrameRecognitionOutcome {
  isUncertain: boolean;
  reasoningSummary: string;
  candidates: FrameIdentifyCandidate[];
  fromCache: boolean;
  remainingQuota: number;
}

class FrameQuotaError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 429) {
    super(message);
    this.statusCode = statusCode;
  }
}

async function runFrameRecognition(
  base64Data: string,
  mimeType: string,
  quotaKey: string
): Promise<FrameRecognitionOutcome> {
  const frameHash = crypto.createHash('sha256').update(base64Data).digest('hex');
  const state = await getStoreState();
  const cached = state.frameCache.find((c) => c.hash === frameHash);

  if (cached) {
    const quotaStatus = checkAndConsumeQuota(quotaKey, false);
    void updateStoreState((s) => {
      const item = s.frameCache.find((c) => c.hash === frameHash);
      if (item) item.hits += 1;
      return s;
    }).catch(() => {});
    return {
      ...cached.result,
      fromCache: true,
      remainingQuota: quotaStatus.remaining,
    };
  }

  const quotaCheck = checkAndConsumeQuota(quotaKey, false);
  if (!quotaCheck.allowed) {
    throw new FrameQuotaError(
      `Достигнут суточный лимит (${DAILY_FRAME_LIMIT} распознаваний в сутки). Попробуйте снова завтра или подпишитесь на наш Telegram.`,
      429
    );
  }

  const analysis = await analyzeMovieFrame(base64Data, mimeType);
  const quotaAfter = checkAndConsumeQuota(quotaKey, true);

  const verifiedCandidates: FrameIdentifyCandidate[] = await Promise.all(
    analysis.candidates.slice(0, 3).map(async (cand) => {
      const tmdbMatch = await findTmdbMatch(cand.titleRu, cand.originalTitle, cand.year);
      return {
        ...cand,
        tmdbMatch,
      };
    })
  );

  const hasVerifiedMatch = verifiedCandidates.some((c) => c.tmdbMatch !== null);
  const isUncertain =
    analysis.isUncertain || verifiedCandidates.length === 0 || !hasVerifiedMatch;

  const resultPayload = {
    isUncertain,
    reasoningSummary: analysis.reasoningSummary,
    candidates: verifiedCandidates,
  };

  // Save to Neon/local cache (cap at 200 entries)
  void updateStoreState((s) => {
    const nextCache = [
      {
        hash: frameHash,
        result: resultPayload,
        hits: 1,
        createdAt: new Date().toISOString(),
      },
      ...s.frameCache.filter((c) => c.hash !== frameHash),
    ].slice(0, 200);
    return { ...s, frameCache: nextCache };
  }).catch(() => {});

  return {
    ...resultPayload,
    fromCache: false,
    remainingQuota: quotaAfter.remaining,
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface DynamicSeoTags {
  title: string;
  description: string;
  imageUrl?: string;
  url: string;
  jsonLd?: Record<string, unknown>;
}

async function resolveDynamicSeo(req: Request): Promise<DynamicSeoTags> {
  const baseUrl = getBaseUrl(req);
  const reqPath = req.path;
  const canonicalUrl = `${baseUrl}${reqPath === '/' ? '' : reqPath}`;
  const defaultTags: DynamicSeoTags = {
    title: 'КиноКод — киногид, подборки по настроению и поиск фильма по кадру',
    description:
      'КиноКод — новинки кино, подборки по настроению, новости кино, поиск фильма по кадру и ссылки только на официальные площадки.',
    imageUrl: `${baseUrl}/src/assets/images/hero_cinema_emerald_1796900441841.jpg`,
    url: canonicalUrl,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'КиноКод',
      url: baseUrl,
    },
  };

  try {
    if (reqPath.startsWith('/film/')) {
      const slug = reqPath.slice('/film/'.length);
      const id = extractFilmIdFromParam(slug);
      if (id) {
        const movie = await getMovieDetail(id);
        if (movie) {
          const title = `${movie.title} (${movie.year}) — где смотреть легально | КиноКод`;
          const desc = `${movie.title} (${movie.year}): ${movie.overview.slice(0, 145)}`;
          const rawImg = movie.backdropUrl || movie.posterUrl;
          const imageUrl = rawImg
            ? rawImg.startsWith('http')
              ? rawImg
              : `${baseUrl}${rawImg}`
            : defaultTags.imageUrl;
          return {
            title,
            description: desc,
            imageUrl,
            url: canonicalUrl,
            jsonLd: {
              '@context': 'https://schema.org',
              '@type': 'Movie',
              name: movie.title,
              alternateName: movie.originalTitle,
              datePublished: movie.releaseDate || movie.year,
              description: movie.overview,
              image: imageUrl,
              url: canonicalUrl,
            },
          };
        }
      }
    }

    if (reqPath.startsWith('/news/')) {
      const slug = reqPath.slice('/news/'.length);
      const state = await getStoreState();
      const article = state.news.find((n) => n.slug === slug);
      if (article) {
        const imageUrl = article.coverUrl.startsWith('http')
          ? article.coverUrl
          : `${baseUrl}${article.coverUrl}`;
        return {
          title: `${article.title} | КиноКод`,
          description: article.excerpt,
          imageUrl,
          url: canonicalUrl,
          jsonLd: {
            '@context': 'https://schema.org',
            '@type': 'NewsArticle',
            headline: article.title,
            datePublished: article.publishedAt,
            description: article.excerpt,
            image: imageUrl,
            url: canonicalUrl,
          },
        };
      }
    }

    if (reqPath === '/find-by-frame') {
      return {
        ...defaultTags,
        title: 'Найти фильм по кадру — распознавание по скриншоту | КиноКод',
        description:
          'Загрузите скриншот из фильма: анализ сцены и проверка совпадений по базе TMDB с оценкой уверенности.',
      };
    }

    if (reqPath === '/news') {
      return {
        ...defaultTags,
        title: 'Новости кино — премьеры, фестивали и стриминг | КиноКод',
        description:
          'Свежие новости киноиндустрии, обзоры фестивалей и даты цифровых релизов на КиноКоде.',
      };
    }

    if (reqPath === '/watchlist') {
      return {
        ...defaultTags,
        title: 'Хочу посмотреть — ваш список фильмов | КиноКод',
        description: 'Персональный список фильмов «Хочу посмотреть» на КиноКоде.',
      };
    }
  } catch {
    // Fallback cleanly to default tags
  }

  return defaultTags;
}

function applySeoToHtml(html: string, seo: DynamicSeoTags): string {
  const safeTitle = escapeHtml(seo.title);
  const safeDesc = escapeHtml(seo.description);
  const safeUrl = escapeHtml(seo.url);
  const safeImg = seo.imageUrl ? escapeHtml(seo.imageUrl) : '';

  let out = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  out = out.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${safeDesc}" />`
  );
  out = out.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${safeTitle}" />`
  );
  out = out.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${safeDesc}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${safeTitle}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${safeDesc}" />`
  );

  const extraTags: string[] = [
    `<meta property="og:url" content="${safeUrl}" />`,
    `<link rel="canonical" href="${safeUrl}" />`,
  ];
  if (safeImg) {
    extraTags.push(`<meta property="og:image" content="${safeImg}" />`);
    extraTags.push(`<meta name="twitter:image" content="${safeImg}" />`);
  }
  if (seo.jsonLd) {
    const safeJson = JSON.stringify(seo.jsonLd).replace(/</g, '\\u003c');
    extraTags.push(`<script type="application/ld+json">${safeJson}</script>`);
  }

  return out.replace('</head>', `    ${extraTags.join('\n    ')}\n  </head>`);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '8mb' }));

  // Health
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Home catalog
  app.get('/api/catalog', async (_req, res) => {
    try {
      const [tmdb, state] = await Promise.all([getHomeCatalog(), getStoreState()]);
      const curatedMap = new Map(state.curatedFilms.map((f) => [f.tmdbId, f]));

      const enrich = <T extends { id: number }>(items: T[]) =>
        items.map((item) => {
          const override = curatedMap.get(item.id);
          return override
            ? {
                ...item,
                moodTags: override.moodTags,
                editorialNote: override.editorialNote,
                featured: override.featured,
              }
            : item;
        });

      const featuredCurated = state.curatedFilms.filter((f) => f.featured);

      res.json({
        usingDemoCatalog: tmdb.usingDemoCatalog,
        nowPlaying: enrich(tmdb.nowPlaying),
        popular: enrich(tmdb.popular),
        topRated: enrich(tmdb.topRated),
        moods: MOOD_COLLECTIONS,
        featuredCurated,
        ads: state.ads.filter((a) => a.active),
        settings: state.settings,
        latestNews: state.news.slice(0, 3),
      });
    } catch {
      res.status(500).json({ error: 'Не удалось загрузить каталог фильмов.' });
    }
  });

  // Search
  app.get('/api/search', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      const data = await searchMovies(q);
      res.json(data);
    } catch {
      res.status(500).json({ error: 'Ошибка поиска фильмов.' });
    }
  });

  // Mood discover
  app.get('/api/mood/:moodId', async (req, res) => {
    try {
      const moodId = String(req.params.moodId || 'evening-thriller');
      const [tmdbRes, state] = await Promise.all([discoverByMood(moodId), getStoreState()]);
      const curatedForMood = state.curatedFilms.filter((f) => f.moodTags.includes(moodId));
      const existingIds = new Set(tmdbRes.results.map((r) => r.id));

      const merged = [
        ...curatedForMood
          .filter((c) => !existingIds.has(c.tmdbId))
          .map((c) => ({
            id: c.tmdbId,
            slug: c.slug,
            title: c.title,
            originalTitle: c.originalTitle,
            overview: c.editorialNote || 'Редакционная рекомендация КиноКода.',
            posterUrl: c.posterUrl,
            backdropUrl: null,
            releaseDate: c.year ? `${c.year}-01-01` : '',
            year: c.year || '—',
            voteAverage: 8.0,
            genreIds: [],
            genres: [],
            moodTags: c.moodTags,
            editorialNote: c.editorialNote,
            featured: c.featured,
          })),
        ...tmdbRes.results,
      ];

      res.json({
        usingDemoCatalog: tmdbRes.usingDemoCatalog,
        mood: tmdbRes.mood,
        results: merged,
      });
    } catch {
      res.status(500).json({ error: 'Не удалось загрузить подборку по настроению.' });
    }
  });

  // Movie detail
  app.get('/api/movie/:id', async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id) || id <= 0) {
        res.status(400).json({ error: 'Некорректный идентификатор фильма.' });
        return;
      }

      const [detail, state] = await Promise.all([getMovieDetail(id), getStoreState()]);
      if (!detail) {
        res.status(404).json({ error: 'Фильм не найден.' });
        return;
      }

      const curated = state.curatedFilms.find((f) => f.tmdbId === id);
      const filmAd = state.ads.find((a) => a.placement === 'film_page' && a.active) ?? null;

      res.json({
        movie: {
          ...detail,
          moodTags: curated?.moodTags ?? detail.moodTags ?? [],
          editorialNote: curated?.editorialNote || detail.editorialNote || '',
          customWatchLinks: curated?.watchLinks ?? [],
        },
        ad: filmAd,
        settings: state.settings,
      });
    } catch {
      res.status(500).json({ error: 'Не удалось загрузить страницу фильма.' });
    }
  });

  // Watch-link click counter ("Где смотреть легально")
  app.post('/api/watch-click', async (req, res) => {
    try {
      const body = req.body as { tmdbId?: number; linkId?: string };
      const tmdbId = Number(body.tmdbId);
      const linkId = String(body.linkId || '').trim();
      if (!Number.isFinite(tmdbId) || !linkId) {
        res.status(400).json({ error: 'Некорректные параметры площадки.' });
        return;
      }

      let updatedClicks = 0;
      await updateStoreState((state) => {
        const film = state.curatedFilms.find((f) => f.tmdbId === tmdbId);
        if (film) {
          const link = film.watchLinks.find((w) => w.id === linkId);
          if (link) {
            link.clicks = (link.clicks ?? 0) + 1;
            updatedClicks = link.clicks;
          }
        }
        return state;
      });

      res.json({ ok: true, clicks: updatedClicks });
    } catch {
      res.status(500).json({ error: 'Не удалось учесть переход.' });
    }
  });

  // Gemini frame recognition + SHA-256 cache + daily IP quota + TMDB verification
  app.post('/api/identify-frame', async (req, res) => {
    try {
      const body = req.body as { imageBase64?: string; mimeType?: string };
      const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
      const mimeType = String(body.mimeType || '').toLowerCase();
      if (!allowedMimes.includes(mimeType)) {
        res.status(400).json({
          error: 'Поддерживаются только изображения JPEG, PNG или WebP.',
        });
        return;
      }

      let base64Data = String(body.imageBase64 || '').trim();
      if (base64Data.includes(',')) {
        base64Data = base64Data.split(',')[1] || '';
      }
      if (!base64Data) {
        res.status(400).json({ error: 'Не передано изображение для анализа.' });
        return;
      }

      const approxBytes = Math.ceil((base64Data.length * 3) / 4);
      if (approxBytes > 6 * 1024 * 1024) {
        res.status(400).json({ error: 'Размер изображения превышает 6 МБ.' });
        return;
      }

      const clientIp = req.ip || 'unknown';
      const outcome = await runFrameRecognition(base64Data, mimeType, clientIp);
      res.json(outcome);
    } catch (err) {
      if (err instanceof FrameQuotaError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      const msg =
        err instanceof Error ? err.message : 'Не удалось распознать кадр через Gemini API.';
      res.status(500).json({ error: msg });
    }
  });

  // News
  app.get('/api/news', async (_req, res) => {
    try {
      const state = await getStoreState();
      const feedAd = state.ads.find((a) => a.placement === 'news_feed' && a.active) ?? null;
      res.json({
        news: [...state.news].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)),
        ad: feedAd,
        settings: state.settings,
      });
    } catch {
      res.status(500).json({ error: 'Не удалось загрузить новости кино.' });
    }
  });

  app.get('/api/news/:slug', async (req, res) => {
    try {
      const slug = String(req.params.slug || '');
      const state = await getStoreState();
      const article = state.news.find((n) => n.slug === slug);
      if (!article) {
        res.status(404).json({ error: 'Новость не найдена.' });
        return;
      }
      const feedAd = state.ads.find((a) => a.placement === 'news_feed' && a.active) ?? null;
      res.json({ article, ad: feedAd, settings: state.settings });
    } catch {
      res.status(500).json({ error: 'Не удалось загрузить публикацию.' });
    }
  });

  // Public settings + active ads
  app.get('/api/site-meta', async (_req, res) => {
    try {
      const state = await getStoreState();
      res.json({
        settings: state.settings,
        ads: state.ads.filter((a) => a.active),
      });
    } catch {
      res.status(500).json({ error: 'Ошибка загрузки настроек сайта.' });
    }
  });

  // Ad click counter
  app.post('/api/ads/:id/click', async (req, res) => {
    try {
      const id = String(req.params.id || '');
      let clickedBanner: AdBanner | null = null;
      await updateStoreState((state) => {
        const idx = state.ads.findIndex((a) => a.id === id);
        if (idx >= 0) {
          state.ads[idx].clicks += 1;
          clickedBanner = state.ads[idx];
        }
        return state;
      });
      if (!clickedBanner) {
        res.status(404).json({ error: 'Рекламный блок не найден.' });
        return;
      }
      res.json({
        ok: true,
        clicks: (clickedBanner as AdBanner).clicks,
        targetUrl: (clickedBanner as AdBanner).targetUrl,
      });
    } catch {
      res.status(500).json({ error: 'Не удалось учесть переход.' });
    }
  });

  // Telegram Mini App Watchlist Sync (verified via TELEGRAM_BOT_TOKEN HMAC-SHA256)
  app.get('/api/watchlist/sync', async (req, res) => {
    try {
      const initData = String(req.headers['x-telegram-init-data'] || '');
      const user = verifyTelegramInitData(initData);
      if (!user) {
        res.status(401).json({ error: 'Сессия Telegram Mini App не подтверждена.' });
        return;
      }
      const state = await getStoreState();
      const items = state.telegramWatchlists[String(user.id)] ?? [];
      res.json({ user, items });
    } catch {
      res.status(500).json({ error: 'Ошибка синхронизации списка.' });
    }
  });

  app.put('/api/watchlist/sync', async (req, res) => {
    try {
      const initData = String(req.headers['x-telegram-init-data'] || '');
      const user = verifyTelegramInitData(initData);
      if (!user) {
        res.status(401).json({ error: 'Сессия Telegram Mini App не подтверждена.' });
        return;
      }

      const rawItems = (req.body as { items?: unknown }).items;
      if (!Array.isArray(rawItems)) {
        res.status(400).json({ error: 'Некорректный формат списка.' });
        return;
      }

      const sanitized: WatchlistItem[] = rawItems.slice(0, 200).map((it) => {
        const item = it as Partial<WatchlistItem>;
        return {
          id: Number(item.id) || 0,
          slug: String(item.slug || '').slice(0, 120),
          title: String(item.title || 'Фильм').slice(0, 140),
          year: String(item.year || '—').slice(0, 10),
          posterUrl: sanitizeImageOrPath(item.posterUrl ?? undefined) || null,
          voteAverage: Number(item.voteAverage) || 0,
          genres: Array.isArray(item.genres)
            ? item.genres.map((g) => String(g).slice(0, 40)).slice(0, 5)
            : [],
          addedAt: String(item.addedAt || new Date().toISOString()),
        };
      }).filter((it) => it.id > 0);

      await updateStoreState((state) => ({
        ...state,
        telegramWatchlists: {
          ...state.telegramWatchlists,
          [String(user.id)]: sanitized,
        },
      }));

      res.json({ ok: true, count: sanitized.length });
    } catch {
      res.status(500).json({ error: 'Не удалось сохранить список в облако.' });
    }
  });

  // Telegram Bot Webhook (for users -> Mini App button, for owner TELEGRAM_ADMIN_ID -> manage site from Telegram!)
  app.post('/api/telegram/webhook', async (req, res) => {
    try {
      if (!isTelegramBotConfigured()) {
        res.status(200).json({ ok: true });
        return;
      }
      const headerSecret = String(req.headers['x-telegram-bot-api-secret-token'] || '');
      const expectedSecret = getTelegramWebhookSecret();
      if (!headerSecret || !timingSafeComparePlain(headerSecret, expectedSecret)) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }

      const update = req.body as {
        message?: {
          chat?: { id: number };
          from?: { id: number; first_name?: string };
          text?: string;
          photo?: Array<{ file_id: string; width: number; height: number }>;
        };
      };

      const msg = update.message;
      if (!msg?.chat?.id) {
        res.json({ ok: true });
        return;
      }

      const chatId = msg.chat.id;
      const fromId = msg.from?.id;
      const text = (msg.text || '').trim();
      const baseUrl = getBaseUrl(req);
      const adminIdEnv = Number(process.env.TELEGRAM_ADMIN_ID?.trim() || 0);
      const isOwner = Number.isFinite(adminIdEnv) && adminIdEnv > 0 && fromId === adminIdEnv;

      const sendWithMiniAppFallback = async (messageText: string, buttons: unknown[][]) => {
        const resMsg = await sendTelegramMessage(chatId, messageText, {
          inline_keyboard: buttons,
        });
        if (!resMsg.ok) {
          await sendTelegramMessage(
            chatId,
            `${messageText}\n\nСайт: ${baseUrl}`
          );
        }
      };

      // Photo sent directly to bot -> recognize movie frame!
      if (Array.isArray(msg.photo) && msg.photo.length > 0 && !text) {
        const bestPhoto = msg.photo[msg.photo.length - 1];
        const downloaded = await downloadTelegramPhoto(bestPhoto.file_id);
        if (!downloaded) {
          await sendWithMiniAppFallback(
            'Не удалось загрузить фото. Попробуйте загрузить кадр прямо в разделе поиска по кадру:',
            [[{ text: 'Найти фильм по кадру', web_app: { url: `${baseUrl}/find-by-frame` } }]]
          );
          res.json({ ok: true });
          return;
        }

        try {
          const outcome = await runFrameRecognition(
            downloaded.base64,
            downloaded.mimeType,
            `tg:${fromId || chatId}`
          );
          const top = outcome.candidates[0];
          if (!top) {
            await sendWithMiniAppFallback(
              `Не удалось точно узнать фильм по этому кадру.\n\n${escapeHtml(outcome.reasoningSummary)}`,
              [[{ text: 'Открыть поиск по кадру', web_app: { url: `${baseUrl}/find-by-frame` } }]]
            );
          } else {
            const titleLine = top.tmdbMatch
              ? `${top.tmdbMatch.title} (${top.tmdbMatch.year})`
              : `${top.titleRu || top.originalTitle} (${top.year})`;
            const filmUrl = top.tmdbMatch
              ? `${baseUrl}/film/${top.tmdbMatch.id}-${slugifyRu(top.tmdbMatch.title)}`
              : `${baseUrl}/find-by-frame`;
            const lines = [
              outcome.isUncertain
                ? `<b>Возможный вариант (${top.confidence}%):</b> ${escapeHtml(titleLine)}`
                : `<b>Похоже, это фильм (${top.confidence}%):</b> ${escapeHtml(titleLine)}`,
              top.clue ? `\n${escapeHtml(top.clue)}` : '',
            ]
              .filter(Boolean)
              .join('\n');

            await sendWithMiniAppFallback(lines, [
              [{ text: top.tmdbMatch ? 'Где смотреть и подробности' : 'Открыть в КиноКоде', web_app: { url: filmUrl } }],
            ]);
          }
        } catch (err) {
          const reason =
            err instanceof FrameQuotaError
              ? err.message
              : 'Распознавание по фото ещё не настроено (добавьте GEMINI_API_KEY на сервере). А каталог и поиск уже работают!';
          await sendWithMiniAppFallback(escapeHtml(reason), [
            [{ text: 'Открыть КиноКод', web_app: { url: baseUrl } }],
          ]);
        }

        res.json({ ok: true });
        return;
      }

      if (!text) {
        res.json({ ok: true });
        return;
      }

      if (text.startsWith('/myid')) {
        await sendTelegramMessage(
          chatId,
          `Ваш числовой Telegram ID: <code>${fromId ?? chatId}</code>\n\nСкопируйте это число в переменную <code>TELEGRAM_ADMIN_ID</code> на сервере, чтобы включить команды администратора в боте.`
        );
        res.json({ ok: true });
        return;
      }

      if (text.startsWith('/start')) {
        await sendWithMiniAppFallback(
          '<b>Добро пожаловать в КиноКод!</b>\n\nИщите фильмы, присылайте кадр прямо в этот чат для распознавания и сохраняйте подборки в «Хочу посмотреть».',
          [
            [{ text: 'Открыть КиноКод', web_app: { url: baseUrl } }],
            [{ text: 'Найти фильм по кадру', web_app: { url: `${baseUrl}/find-by-frame` } }],
          ]
        );
        res.json({ ok: true });
        return;
      }

      if (!isOwner) {
        const isAdminCmd =
          text.startsWith('/stats') || text.startsWith('/news') || text.startsWith('/ad');
        const extraHint = isAdminCmd
          ? `\n\n<i>Команды администратора доступны только владельцу (TELEGRAM_ADMIN_ID). Ваш ID: <code>${fromId ?? chatId}</code></i>`
          : '';
        await sendWithMiniAppFallback(
          `Нажмите кнопку ниже, чтобы открыть каталог фильмов и поиск по кадру КиноКод:${extraHint}`,
          [[{ text: 'Открыть КиноКод', web_app: { url: baseUrl } }]]
        );
        res.json({ ok: true });
        return;
      }

      // Owner-only commands
      if (text.startsWith('/stats')) {
        const state = await getStoreState();
        const totalAdClicks = state.ads.reduce((acc, a) => acc + a.clicks, 0);
        const totalWatchClicks = state.curatedFilms.reduce(
          (acc, f) => acc + f.watchLinks.reduce((s, w) => s + (w.clicks ?? 0), 0),
          0
        );
        await sendTelegramMessage(
          chatId,
          `<b>Статистика КиноКода</b>\n\n` +
            `• Клики по рекламе: <b>${totalAdClicks}</b>\n` +
            `• Клики по площадкам просмотра: <b>${totalWatchClicks}</b>\n` +
            `• Настроенных фильмов: <b>${state.curatedFilms.length}</b>\n` +
            `• Новостей: <b>${state.news.length}</b>\n` +
            `• Кадров в кэше: <b>${state.frameCache.length}</b>`
        );
      } else if (text.startsWith('/news ')) {
        const raw = text.slice('/news '.length).trim();
        const [rawTitle, ...restParts] = raw.split('|');
        const title = (rawTitle || '').trim();
        const content = restParts.join('|').trim();
        if (!title || !content) {
          await sendTelegramMessage(
            chatId,
            'Формат команды:\n<code>/news Заголовок новости | Полный текст новости</code>'
          );
        } else {
          const id = `news-${Date.now()}`;
          const article: NewsArticle = {
            id,
            slug: `${slugifyRu(title)}-${id.slice(-4)}`,
            title: title.slice(0, 180),
            excerpt: content.slice(0, 180),
            content: content.slice(0, 8000),
            coverUrl: '/src/assets/images/news_festival_premiere_1796900443287.jpg',
            category: 'Киноновости',
            publishedAt: new Date().toISOString().slice(0, 10),
          };
          await updateStoreState((s) => ({ ...s, news: [article, ...s.news] }));
          await sendTelegramMessage(
            chatId,
            `Новость опубликована: <b>${escapeHtml(article.title)}</b>\n${baseUrl}/news/${article.slug}`
          );
        }
      } else if (text.startsWith('/ad ')) {
        const raw = text.slice('/ad '.length).trim();
        const [placementRaw, titleRaw, urlRaw] = raw.split('|').map((s) => (s || '').trim());
        const validPlacements: AdPlacement[] = ['below_search', 'film_page', 'news_feed'];
        const cleanUrl = sanitizeHttpUrl(urlRaw);
        if (!validPlacements.includes(placementRaw as AdPlacement) || !titleRaw || !cleanUrl) {
          await sendTelegramMessage(
            chatId,
            'Формат команды:\n<code>/ad below_search | Заголовок | https://ссылка</code>\nМеста: below_search, film_page, news_feed'
          );
        } else {
          await updateStoreState((s) => ({
            ...s,
            ads: s.ads.map((a) =>
              a.placement === placementRaw
                ? { ...a, title: titleRaw.slice(0, 140), targetUrl: cleanUrl, active: true }
                : a
            ),
          }));
          await sendTelegramMessage(chatId, `Баннер <b>${placementRaw}</b> обновлён.`);
        }
      } else {
        await sendTelegramMessage(
          chatId,
          '<b>Команды администратора КиноКода:</b>\n\n' +
            '• <code>/stats</code> — статистика кликов и контента\n' +
            '• <code>/news Заголовок | Текст</code> — добавить новость\n' +
            '• <code>/ad below_search | Заголовок | https://...</code> — обновить баннер'
        );
      }

      res.json({ ok: true });
    } catch {
      res.status(200).json({ ok: true });
    }
  });

  // Admin auth status
  app.get('/api/admin/status', async (_req, res) => {
    try {
      const state = await getStoreState();
      const envPass = Boolean(process.env.ADMIN_PASSWORD?.trim());
      const hasStoredHash = Boolean(state.adminPasswordHash);
      res.json({
        needsSetup: !envPass && !hasStoredHash,
        tmdbConfigured: isTmdbConfigured(),
        storageMode: getStorageMode(),
        telegramBotConfigured: isTelegramBotConfigured(),
        telegramAdminConfigured: Boolean(process.env.TELEGRAM_ADMIN_ID?.trim()),
      });
    } catch {
      res.status(500).json({ error: 'Не удалось проверить статус админки.' });
    }
  });

  // First-run admin password setup
  app.post('/api/admin/setup', async (req, res) => {
    try {
      const envPass = process.env.ADMIN_PASSWORD?.trim();
      if (envPass) {
        res.status(403).json({
          error: 'Пароль уже задан через переменную окружения ADMIN_PASSWORD.',
        });
        return;
      }
      const password = String((req.body as { password?: string }).password || '').trim();
      if (password.length < 6) {
        res.status(400).json({ error: 'Пароль должен содержать не менее 6 символов.' });
        return;
      }

      const current = await getStoreState();
      if (current.adminPasswordHash) {
        res.status(409).json({ error: 'Пароль администратора уже настроен.' });
        return;
      }

      const hashed = hashPassword(password);
      await updateStoreState((state) => ({
        ...state,
        adminPasswordHash: hashed,
      }));

      res.json({ token: createSessionToken() });
    } catch {
      res.status(500).json({ error: 'Ошибка настройки пароля.' });
    }
  });

  // Admin login
  app.post('/api/admin/login', async (req, res) => {
    try {
      const password = String((req.body as { password?: string }).password || '');
      const envPass = process.env.ADMIN_PASSWORD?.trim();
      if (envPass) {
        if (!timingSafeComparePlain(password, envPass)) {
          res.status(401).json({ error: 'Неверный пароль.' });
          return;
        }
        res.json({ token: createSessionToken() });
        return;
      }

      const state = await getStoreState();
      if (!state.adminPasswordHash) {
        res.status(400).json({ error: 'Сначала задайте пароль администратора.' });
        return;
      }
      if (!verifyPasswordHash(password, state.adminPasswordHash)) {
        res.status(401).json({ error: 'Неверный пароль.' });
        return;
      }
      res.json({ token: createSessionToken() });
    } catch {
      res.status(500).json({ error: 'Ошибка входа в админку.' });
    }
  });

  // Admin overview
  app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
    try {
      const state = await getStoreState();
      const totalWatchClicks = state.curatedFilms.reduce(
        (acc, f) => acc + f.watchLinks.reduce((s, w) => s + (w.clicks ?? 0), 0),
        0
      );
      res.json({
        curatedFilms: state.curatedFilms,
        news: state.news,
        ads: state.ads,
        settings: state.settings,
        moods: MOOD_COLLECTIONS,
        tmdbConfigured: isTmdbConfigured(),
        storageMode: getStorageMode(),
        telegramBotConfigured: isTelegramBotConfigured(),
        telegramAdminConfigured: Boolean(process.env.TELEGRAM_ADMIN_ID?.trim()),
        cachedFramesCount: state.frameCache.length,
        totalWatchClicks,
      });
    } catch {
      res.status(500).json({ error: 'Не удалось загрузить данные админки.' });
    }
  });

  // Admin: Telegram diagnostics (getMe + getWebhookInfo + adminId validation)
  app.get('/api/admin/telegram/diagnostics', requireAdmin, async (req, res) => {
    const diag = await getTelegramDiagnostics();
    const adminRaw = process.env.TELEGRAM_ADMIN_ID?.trim() || '';
    const adminNum = Number(adminRaw);
    res.json({
      ...diag,
      resolvedBaseUrl: getBaseUrl(req),
      adminIdConfigured: Boolean(adminRaw),
      adminIdValid: Boolean(adminRaw) && Number.isInteger(adminNum) && adminNum > 0,
    });
  });

  // Admin: send test message to TELEGRAM_ADMIN_ID
  app.post('/api/admin/telegram/test', requireAdmin, async (req, res) => {
    const adminRaw = process.env.TELEGRAM_ADMIN_ID?.trim() || '';
    const adminNum = Number(adminRaw);
    if (!adminRaw || !Number.isInteger(adminNum) || adminNum <= 0) {
      res.status(400).json({
        error:
          'TELEGRAM_ADMIN_ID должен быть числовым ID (узнайте его через команду /myid в вашем боте).',
      });
      return;
    }
    const baseUrl = getBaseUrl(req);
    const result = await sendTelegramMessage(
      adminNum,
      `<b>КиноКод на связи!</b>\n\nБот и вебхук работают корректно.\nДомен: <code>${escapeHtml(baseUrl)}</code>`,
      {
        inline_keyboard: [[{ text: 'Открыть КиноКод', web_app: { url: baseUrl } }]],
      }
    );
    if (!result.ok) {
      res.status(400).json({
        error:
          result.description ||
          'Telegram отклонил отправку. Убедитесь, что вы уже нажали Start в диалоге с этим ботом.',
      });
      return;
    }
    res.json({ ok: true });
  });

  // Admin: register Telegram webhook + menu button
  app.post('/api/admin/telegram/set-webhook', requireAdmin, async (req, res) => {
    const baseUrl = getBaseUrl(req);
    const result = await registerTelegramWebhook(baseUrl);
    if (!result.ok) {
      res.status(400).json({ error: result.description || 'Не удалось привязать вебхук.' });
      return;
    }
    res.json({
      ok: true,
      webhookUrl: `${baseUrl}/api/telegram/webhook`,
      menuConfigured: Boolean(result.menuConfigured),
    });
  });

  // Admin: upsert curated film + legal watch links (preserving existing click counts)
  app.post('/api/admin/films', requireAdmin, async (req, res) => {
    try {
      const body = req.body as Partial<CuratedFilmRecord>;
      const tmdbId = Number(body.tmdbId);
      if (!Number.isFinite(tmdbId) || tmdbId <= 0) {
        res.status(400).json({ error: 'Укажите корректный TMDB ID фильма.' });
        return;
      }
      const title = String(body.title || '').trim();
      if (!title) {
        res.status(400).json({ error: 'Укажите название фильма.' });
        return;
      }

      const updated = await updateStoreState((state) => {
        const existingFilm = state.curatedFilms.find((f) => f.tmdbId === tmdbId);
        const existingClicksById = new Map(
          (existingFilm?.watchLinks ?? []).map((w) => [w.id, w.clicks ?? 0])
        );

        const watchLinks: WatchLink[] = [];
        for (const link of body.watchLinks ?? []) {
          const cleanUrl = sanitizeHttpUrl(link.url);
          const serviceName = String(link.serviceName || '').trim();
          if (serviceName && cleanUrl) {
            const linkId = String(link.id || crypto.randomUUID());
            watchLinks.push({
              id: linkId,
              serviceName: serviceName.slice(0, 60),
              url: cleanUrl,
              note: String(link.note || '').trim().slice(0, 80) || undefined,
              clicks: existingClicksById.get(linkId) ?? link.clicks ?? 0,
            });
          }
        }

        const record: CuratedFilmRecord = {
          tmdbId,
          slug: `${tmdbId}-${slugifyRu(title)}`,
          title: title.slice(0, 140),
          originalTitle: String(body.originalTitle || title).trim().slice(0, 140),
          year: String(body.year || '—').trim().slice(0, 10),
          posterUrl: sanitizeImageOrPath(body.posterUrl ?? undefined) || null,
          moodTags: Array.isArray(body.moodTags)
            ? body.moodTags.map((t) => String(t).trim()).filter(Boolean)
            : [],
          editorialNote: String(body.editorialNote || '').trim().slice(0, 600),
          featured: Boolean(body.featured),
          watchLinks,
          updatedAt: new Date().toISOString(),
        };

        const idx = state.curatedFilms.findIndex((f) => f.tmdbId === tmdbId);
        if (idx >= 0) {
          state.curatedFilms[idx] = record;
        } else {
          state.curatedFilms.unshift(record);
        }
        return state;
      });

      const saved = updated.curatedFilms.find((f) => f.tmdbId === tmdbId);
      res.json({ curatedFilms: updated.curatedFilms, saved });
    } catch {
      res.status(500).json({ error: 'Не удалось сохранить фильм в админке.' });
    }
  });

  app.delete('/api/admin/films/:tmdbId', requireAdmin, async (req, res) => {
    try {
      const tmdbId = Number(req.params.tmdbId);
      const updated = await updateStoreState((state) => ({
        ...state,
        curatedFilms: state.curatedFilms.filter((f) => f.tmdbId !== tmdbId),
      }));
      res.json({ curatedFilms: updated.curatedFilms });
    } catch {
      res.status(500).json({ error: 'Не удалось удалить фильм.' });
    }
  });

  // Admin: news CRUD
  app.post('/api/admin/news', requireAdmin, async (req, res) => {
    try {
      const body = req.body as Partial<NewsArticle>;
      const title = String(body.title || '').trim();
      const excerpt = String(body.excerpt || '').trim();
      const content = String(body.content || '').trim();
      if (!title || !content) {
        res.status(400).json({ error: 'Заголовок и текст новости обязательны.' });
        return;
      }

      const id = String(body.id || `news-${Date.now()}`);
      const slug = `${slugifyRu(title)}-${id.slice(-4)}`;
      const article: NewsArticle = {
        id,
        slug: body.id && body.slug ? body.slug : slug,
        title: title.slice(0, 180),
        excerpt: (excerpt || content.slice(0, 160)).slice(0, 320),
        content: content.slice(0, 8000),
        coverUrl:
          sanitizeImageOrPath(body.coverUrl) ||
          '/src/assets/images/news_festival_premiere_1796900443287.jpg',
        category: String(body.category || 'Киноновости').trim().slice(0, 40),
        publishedAt:
          String(body.publishedAt || '').trim() || new Date().toISOString().slice(0, 10),
      };

      const updated = await updateStoreState((state) => {
        const idx = state.news.findIndex((n) => n.id === id);
        if (idx >= 0) {
          state.news[idx] = article;
        } else {
          state.news.unshift(article);
        }
        return state;
      });

      res.json({ news: updated.news });
    } catch {
      res.status(500).json({ error: 'Не удалось сохранить новость.' });
    }
  });

  app.delete('/api/admin/news/:id', requireAdmin, async (req, res) => {
    try {
      const id = String(req.params.id || '');
      const updated = await updateStoreState((state) => ({
        ...state,
        news: state.news.filter((n) => n.id !== id),
      }));
      res.json({ news: updated.news });
    } catch {
      res.status(500).json({ error: 'Не удалось удалить новость.' });
    }
  });

  // Admin: update ad banner & reset click counter
  app.put('/api/admin/ads/:id', requireAdmin, async (req, res) => {
    try {
      const id = String(req.params.id || '');
      const body = req.body as Partial<AdBanner>;
      const cleanTarget = sanitizeHttpUrl(body.targetUrl);
      if (!cleanTarget) {
        res.status(400).json({ error: 'Укажите корректную ссылку (https://...)' });
        return;
      }

      const updated = await updateStoreState((state) => {
        const idx = state.ads.findIndex((a) => a.id === id);
        if (idx >= 0) {
          state.ads[idx] = {
            ...state.ads[idx],
            title: String(body.title || state.ads[idx].title).trim().slice(0, 140),
            description: String(body.description || state.ads[idx].description)
              .trim()
              .slice(0, 260),
            ctaText: String(body.ctaText || state.ads[idx].ctaText).trim().slice(0, 40),
            targetUrl: cleanTarget,
            imageUrl: sanitizeImageOrPath(body.imageUrl) || undefined,
            active: typeof body.active === 'boolean' ? body.active : state.ads[idx].active,
          };
        }
        return state;
      });

      res.json({ ads: updated.ads });
    } catch {
      res.status(500).json({ error: 'Не удалось обновить рекламный баннер.' });
    }
  });

  app.post('/api/admin/ads/:id/reset-clicks', requireAdmin, async (req, res) => {
    try {
      const id = String(req.params.id || '');
      const updated = await updateStoreState((state) => {
        const idx = state.ads.findIndex((a) => a.id === id);
        if (idx >= 0) {
          state.ads[idx].clicks = 0;
        }
        return state;
      });
      res.json({ ads: updated.ads });
    } catch {
      res.status(500).json({ error: 'Не удалось сбросить счётчик.' });
    }
  });

  // Admin: Telegram & site settings
  app.put('/api/admin/settings', requireAdmin, async (req, res) => {
    try {
      const body = req.body as Partial<{
        telegramUrl: string;
        telegramHandle: string;
        telegramBannerTitle: string;
        telegramBannerText: string;
      }>;
      const cleanTg = sanitizeHttpUrl(body.telegramUrl);
      if (!cleanTg) {
        res.status(400).json({ error: 'Укажите корректную ссылку на Telegram (https://t.me/...).' });
        return;
      }
      const updated = await updateStoreState((state) => ({
        ...state,
        settings: {
          telegramUrl: cleanTg,
          telegramHandle: String(body.telegramHandle || state.settings.telegramHandle)
            .trim()
            .slice(0, 64),
          telegramBannerTitle: String(
            body.telegramBannerTitle || state.settings.telegramBannerTitle
          )
            .trim()
            .slice(0, 100),
          telegramBannerText: String(
            body.telegramBannerText || state.settings.telegramBannerText
          )
            .trim()
            .slice(0, 260),
        },
      }));
      res.json({ settings: updated.settings });
    } catch {
      res.status(500).json({ error: 'Не удалось сохранить настройки Telegram.' });
    }
  });

  // SEO: sitemap.xml and robots.txt
  app.get('/robots.txt', (req, res) => {
    const baseUrl = getBaseUrl(req);
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${baseUrl}/sitemap.xml\n`
    );
  });

  app.get('/sitemap.xml', async (req, res) => {
    try {
      const baseUrl = getBaseUrl(req);
      const [state, catalog] = await Promise.all([getStoreState(), getHomeCatalog()]);

      const staticPaths = ['/', '/find-by-frame', '/news', '/watchlist'];
      const filmMap = new Map<number, string>();
      for (const f of state.curatedFilms) {
        filmMap.set(f.tmdbId, `/film/${f.slug}`);
      }
      for (const f of [...catalog.nowPlaying, ...catalog.popular]) {
        if (!filmMap.has(f.id)) {
          filmMap.set(f.id, `/film/${f.slug}`);
        }
      }

      const urls: { loc: string; changefreq: string; priority: string }[] = [
        ...staticPaths.map((p) => ({
          loc: `${baseUrl}${p}`,
          changefreq: p === '/' ? 'daily' : 'weekly',
          priority: p === '/' ? '1.0' : '0.8',
        })),
        ...Array.from(filmMap.values()).map((p) => ({
          loc: `${baseUrl}${p}`,
          changefreq: 'weekly',
          priority: '0.7',
        })),
        ...state.news.map((n) => ({
          loc: `${baseUrl}/news/${n.slug}`,
          changefreq: 'monthly',
          priority: '0.6',
        })),
      ];

      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
        .map(
          (u) =>
            `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
        )
        .join('\n')}\n</urlset>`;

      res.type('application/xml').send(xml);
    } catch {
      res.status(500).type('text/plain').send('Error generating sitemap');
    }
  });

  // Frontend serving with dynamic server-side OG/SEO meta injection for Telegram & search crawlers
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.use(async (req, res, next) => {
      if (
        req.method !== 'GET' ||
        req.path.startsWith('/api/') ||
        req.path.startsWith('/src/') ||
        req.path.startsWith('/@') ||
        req.path.startsWith('/node_modules/') ||
        path.extname(req.path) !== ''
      ) {
        return next();
      }
      try {
        const rawHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8');
        const seo = await resolveDynamicSeo(req);
        const withSeo = applySeoToHtml(rawHtml, seo);
        const transformed = await vite.transformIndexHtml(req.originalUrl, withSeo);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');
    const cachedTemplate = fs.existsSync(indexHtmlPath)
      ? fs.readFileSync(indexHtmlPath, 'utf-8')
      : '';

    app.use(express.static(distDir, { index: false }));
    app.get('*', async (req, res) => {
      if (!cachedTemplate) {
        res.status(404).send('Build not found');
        return;
      }
      const seo = await resolveDynamicSeo(req);
      const html = applySeoToHtml(cachedTemplate, seo);
      res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`КиноКод server listening on http://localhost:${PORT}`);
  });
}

startServer();
