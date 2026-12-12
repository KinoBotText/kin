import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Pool } from 'pg';
import type {
  AdBanner,
  CachedFrameRecord,
  CuratedFilmRecord,
  NewsArticle,
  SiteSettings,
  WatchlistItem,
} from '../src/types/cinema.ts';

export interface StoreState {
  curatedFilms: CuratedFilmRecord[];
  news: NewsArticle[];
  ads: AdBanner[];
  settings: SiteSettings;
  adminPasswordHash: string | null;
  frameCache: CachedFrameRecord[];
  telegramWatchlists: Record<string, WatchlistItem[]>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'kinokod-store.json');

const DEFAULT_SETTINGS: SiteSettings = {
  telegramUrl: 'https://t.me/kinokod_cinema',
  telegramHandle: '@kinokod_cinema',
  telegramBannerTitle: 'КиноКод в Telegram',
  telegramBannerText:
    'Ежедневные разборы премьер, скрытые шедевры по настроению и угадайки фильмов по одному кадру.',
};

const DEFAULT_ADS: AdBanner[] = [
  {
    id: 'ad-below-search',
    placement: 'below_search',
    placementLabel: 'Под поиском на главной',
    title: 'Подписка на кинотеатр Премиум — 30 дней для читателей КиноКода',
    description: 'Тысячи фильмов в 4K и оригинальной озвучке с русскими субтитрами без рекламных пауз.',
    ctaText: 'Открыть предложение',
    targetUrl: 'https://www.kinopoisk.ru/',
    active: true,
    clicks: 14,
  },
  {
    id: 'ad-film-page',
    placement: 'film_page',
    placementLabel: 'Страница фильма',
    title: 'Клубная карта КиноКода и закрытые показы в вашем городе',
    description: 'Обсуждения после сеанса, кураторские ретроспективы 35мм и скидки на билеты.',
    ctaText: 'Подробнее',
    targetUrl: 'https://t.me/kinokod_cinema',
    active: true,
    clicks: 9,
  },
  {
    id: 'ad-news-feed',
    placement: 'news_feed',
    placementLabel: 'В ленте новостей',
    title: 'Коллекционные артбуки и саундтреки на виниле',
    description: 'Лимитированные издания к культовым триллерам и научной фантастике десятилетия.',
    ctaText: 'Смотреть каталог',
    targetUrl: 'https://t.me/kinokod_cinema',
    active: true,
    clicks: 6,
  },
];

const DEFAULT_NEWS: NewsArticle[] = [
  {
    id: 'news-1',
    slug: 'itogi-osennikh-kinofestivaley-2026',
    title: 'Главные открытия кинофестивалей: 5 фильмов, которые нельзя пропустить этой зимой',
    excerpt:
      'От скандинавского нео-нуара до камерной научной фантастики — разбираем картины, о которых все говорят в нашем Telegram-канале.',
    content:
      'Фестивальный сезон принёс неожиданный сдвиг в сторону спокойного, созерцательного кино с вниманием к звуку и архитектуре кадра.\n\nПервым в списке критиков остаётся психологический триллер «Тихая гавань», снятый на 35-миллиметровую плёнку. Режиссёр отказывается от резкого монтажа и строит саспенс на длинных планах дождливых набережных.\n\nВторая важная премьера — научно-фантастическая притча о памяти и времени, где почти вся история разворачивается внутри высокогорной обсерватории. Официальные цифровые релизы обеих лент ожидаются в российских онлайн-кинотеатрах в ближайшие месяцы.',
    coverUrl: '/src/assets/images/news_festival_premiere_1796900443287.jpg',
    category: 'Фестивали',
    publishedAt: '2026-12-09',
  },
  {
    id: 'news-2',
    slug: 'pochemu-anamorfotnaya-optika-vozvrashaetsya',
    title: 'Почему режиссёры снова выбирают анаморфотную оптику и тёплую плёнку',
    excerpt:
      'Операторы современных блокбастеров объясняют, как живое зерно и глубина резкости возвращают зрителя в тёмный зал.',
    content:
      'После десятилетия стерильной цифровой картинки крупные студии вновь заказывают винтажные объективы 1970-х годов.\n\nДело не только в ностальгии: мягкие блики по краям кадра и органичное падение резкости помогают зрителю сосредоточиться на лице актёра, а не на компьютерных фонах. Мы собрали заметки операторов о том, какие новинки проката стоит смотреть именно на большом экране.',
    coverUrl: '/src/assets/images/news_director_set_1796900443840.jpg',
    category: 'Индустрия',
    publishedAt: '2026-12-07',
  },
  {
    id: 'news-3',
    slug: 'novye-pravila-cifrovykh-relizov',
    title: 'Как изменились окна цифровых релизов: когда ждать главные премьеры на легальных платформах',
    excerpt:
      'Краткий гид для подписчиков КиноКода: сколько дней теперь проходит от премьеры в кинотеатре до выхода в подписке.',
    content:
      'Среднее кинотеатральное окно стабилизировалось на отметке 45–60 дней. Для зрителей это означает предсказуемость: крупные студии и независимые прокатчики всё чаще объявляют дату онлайн-релиза заранее.\n\nНа страницах фильмов КиноКода мы отмечаем проверенные легальные площадки — от Кинопоиска и Okko до официальных каналов на YouTube, чтобы вам не приходилось искать релиз по сомнительным сайтам.',
    coverUrl: '/src/assets/images/hero_cinema_emerald_1796900441841.jpg',
    category: 'Стриминг',
    publishedAt: '2026-12-04',
  },
  {
    id: 'news-4',
    slug: 'vechernie-trillery-s-idealnoy-atmosferoy',
    title: 'Редакционный выбор: неторопливые детективы для дождливого вечера',
    excerpt:
      'Пять фильмов без лишнего шума, где атмосфера города и музыка работают сильнее неожиданных поворотов.',
    content:
      'Иногда вечером хочется не адреналиновой гонки, а вдумчивого расследования с идеальной светотенью. В этой подборке собраны картины, где ключевую роль играет ночной город, диалоги и редкие, но точные сюжетные развязки.\n\nДобавляйте понравившиеся ленты в свой список «Хочу посмотреть», чтобы вернуться к ним на выходных.',
    coverUrl: '/src/assets/images/poster_emerald_thriller_1796900443782.jpg',
    category: 'Подборки',
    publishedAt: '2026-12-01',
  },
];

const DEFAULT_CURATED_FILMS: CuratedFilmRecord[] = [
  {
    tmdbId: 27205,
    slug: '27205-nachalo',
    title: 'Начало',
    originalTitle: 'Inception',
    year: '2010',
    posterUrl: '/src/assets/images/poster_emerald_thriller_1796900443782.jpg',
    moodTags: ['evening-thriller', 'sci-fi'],
    editorialNote:
      'Архитектурный триллер о снах внутри снов — эталонная режиссура Кристофера Нолана и гипнотическая музыка Ханса Циммера.',
    featured: true,
    watchLinks: [
      { id: 'wl-1', serviceName: 'Кинопоиск', url: 'https://www.kinopoisk.ru/', note: 'По подписке' },
      { id: 'wl-2', serviceName: 'Okko', url: 'https://okko.tv/', note: '4K HDR' },
      { id: 'wl-3', serviceName: 'Иви', url: 'https://www.ivi.ru/', note: 'Покупка / Аренда' },
      { id: 'wl-4', serviceName: 'YouTube Movies', url: 'https://www.youtube.com/', note: 'Официальный прокат' },
    ],
    updatedAt: '2026-12-09T10:00:00.000Z',
  },
  {
    tmdbId: 157336,
    slug: '157336-interstellar',
    title: 'Интерстеллар',
    originalTitle: 'Interstellar',
    year: '2014',
    posterUrl: '/src/assets/images/poster_scifi_horizon_1796900444494.jpg',
    moodTags: ['sci-fi', 'cozy-drama'],
    editorialNote:
      'Космическая одиссея о времени, гравитации и связи между отцом и дочерью.',
    featured: true,
    watchLinks: [
      { id: 'wl-5', serviceName: 'YouTube', url: 'https://www.youtube.com/', note: 'Только официальный трейлер / прокат' },
    ],
    updatedAt: '2026-12-08T10:00:00.000Z',
  },
];

let pool: Pool | null = null;
let pgInitialized = false;

function getPool(): Pool | null {
  const rawUrl = process.env.DATABASE_URL?.trim();
  if (!rawUrl) return null;
  if (!pool) {
    let connectionString = rawUrl;
    let isLocal = rawUrl.includes('localhost') || rawUrl.includes('127.0.0.1');
    try {
      const parsed = new URL(rawUrl);
      isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
      parsed.searchParams.delete('channel_binding');
      parsed.searchParams.delete('sslmode');
      connectionString = parsed.toString();
    } catch {
      // Keep raw connection string if URL parsing fails
    }
    pool = new Pool({
      connectionString,
      ssl: isLocal ? false : { rejectUnauthorized: false },
    });
  }
  return pool;
}

async function ensurePgTables(pgPool: Pool): Promise<void> {
  if (pgInitialized) return;
  await pgPool.query(`
    CREATE TABLE IF NOT EXISTS kinokod_kv_store (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  const existing = await pgPool.query<{ key: string }>(
    `SELECT key FROM kinokod_kv_store WHERE key = 'state'`
  );
  if (existing.rowCount === 0) {
    const initialState = normalizeState(null);
    await pgPool.query(
      `INSERT INTO kinokod_kv_store (key, value) VALUES ('state', $1::jsonb)`,
      [JSON.stringify(initialState)]
    );
  }
  pgInitialized = true;
}

function normalizeState(parsed: Partial<StoreState> | null | undefined): StoreState {
  return {
    curatedFilms: parsed?.curatedFilms ?? DEFAULT_CURATED_FILMS,
    news: parsed?.news ?? DEFAULT_NEWS,
    ads: parsed?.ads ?? DEFAULT_ADS,
    settings: { ...DEFAULT_SETTINGS, ...(parsed?.settings ?? {}) },
    adminPasswordHash: parsed?.adminPasswordHash ?? null,
    frameCache: Array.isArray(parsed?.frameCache) ? parsed.frameCache : [],
    telegramWatchlists:
      parsed?.telegramWatchlists && typeof parsed.telegramWatchlists === 'object'
        ? parsed.telegramWatchlists
        : {},
  };
}

function readLocalState(): StoreState {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    const initial = normalizeState(null);
    fs.writeFileSync(DATA_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<StoreState>;
    return normalizeState(parsed);
  } catch {
    return normalizeState(null);
  }
}

function writeLocalState(state: StoreState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DATA_FILE);
}

export async function getStoreState(): Promise<StoreState> {
  const pgPool = getPool();
  if (pgPool) {
    await ensurePgTables(pgPool);
    const res = await pgPool.query<{ value: StoreState }>(
      `SELECT value FROM kinokod_kv_store WHERE key = 'state'`
    );
    if (res.rows[0]?.value) {
      return normalizeState(res.rows[0].value);
    }
  }
  return readLocalState();
}

export async function updateStoreState(
  updater: (current: StoreState) => StoreState
): Promise<StoreState> {
  const current = await getStoreState();
  const next = updater(structuredClone(current));
  const pgPool = getPool();
  if (pgPool) {
    await ensurePgTables(pgPool);
    await pgPool.query(
      `INSERT INTO kinokod_kv_store (key, value, updated_at)
       VALUES ('state', $1::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [JSON.stringify(next)]
    );
  } else {
    writeLocalState(next);
  }
  return next;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function getStorageMode(): 'neon' | 'local' {
  return process.env.DATABASE_URL?.trim() ? 'neon' : 'local';
}
