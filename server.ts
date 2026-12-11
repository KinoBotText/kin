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
import { slugifyRu } from './src/utils/slug.ts';
import type {
  AdBanner,
  CuratedFilmRecord,
  FrameIdentifyCandidate,
  NewsArticle,
  WatchLink,
} from './src/types/cinema.ts';

const PORT = 3000;
const SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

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
    return envUrl.replace(/\/+$/, '');
  }
  return `${req.protocol}://${req.get('host')}`;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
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

  // Gemini frame recognition + TMDB verification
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

      const analysis = await analyzeMovieFrame(base64Data, mimeType);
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
        analysis.isUncertain ||
        verifiedCandidates.length === 0 ||
        !hasVerifiedMatch;

      res.json({
        isUncertain,
        reasoningSummary: analysis.reasoningSummary,
        candidates: verifiedCandidates,
      });
    } catch (err) {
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
      });
    } catch {
      res.status(500).json({ error: 'Не удалось проверить статус админки.' });
    }
  });

  // First-run admin password setup (only if ADMIN_PASSWORD env is unset and no hash saved)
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
      res.json({
        curatedFilms: state.curatedFilms,
        news: state.news,
        ads: state.ads,
        settings: state.settings,
        moods: MOOD_COLLECTIONS,
        tmdbConfigured: isTmdbConfigured(),
        storageMode: getStorageMode(),
      });
    } catch {
      res.status(500).json({ error: 'Не удалось загрузить данные админки.' });
    }
  });

  // Admin: upsert curated film + legal watch links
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

      const watchLinks: WatchLink[] = [];
      for (const link of body.watchLinks ?? []) {
        const cleanUrl = sanitizeHttpUrl(link.url);
        const serviceName = String(link.serviceName || '').trim();
        if (serviceName && cleanUrl) {
          watchLinks.push({
            id: String(link.id || crypto.randomUUID()),
            serviceName: serviceName.slice(0, 60),
            url: cleanUrl,
            note: String(link.note || '').trim().slice(0, 80) || undefined,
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

      const updated = await updateStoreState((state) => {
        const idx = state.curatedFilms.findIndex((f) => f.tmdbId === tmdbId);
        if (idx >= 0) {
          state.curatedFilms[idx] = record;
        } else {
          state.curatedFilms.unshift(record);
        }
        return state;
      });

      res.json({ curatedFilms: updated.curatedFilms, saved: record });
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

  // Frontend serving (Vite dev middleware or dist static build)
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`КиноКод server listening on http://localhost:${PORT}`);
  });
}

startServer();
