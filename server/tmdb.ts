import type {
  CastMember,
  MoodCollection,
  MovieDetail,
  MovieSummary,
  TmdbProvider,
} from '../src/types/cinema.ts';
import { slugifyRu } from '../src/utils/slug.ts';

const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMG_W500 = 'https://image.tmdb.org/t/p/w500';
const TMDB_IMG_W780 = 'https://image.tmdb.org/t/p/w780';
const TMDB_IMG_W1280 = 'https://image.tmdb.org/t/p/w1280';

const GENRE_NAMES_RU: Record<number, string> = {
  28: 'Боевик',
  12: 'Приключения',
  16: 'Анимация',
  35: 'Комедия',
  80: 'Криминал',
  99: 'Документальный',
  18: 'Драма',
  10751: 'Семейный',
  14: 'Фэнтези',
  36: 'История',
  27: 'Ужасы',
  10402: 'Музыка',
  9648: 'Детектив',
  10749: 'Мелодрама',
  878: 'Фантастика',
  53: 'Триллер',
  10752: 'Военный',
  37: 'Вестерн',
};

export const MOOD_COLLECTIONS: MoodCollection[] = [
  {
    id: 'evening-thriller',
    title: 'Вечерний триллер',
    subtitle: 'Напряжённый сюжет и атмосфера ночного расследования',
    tmdbGenreIds: [53, 80, 9648],
  },
  {
    id: 'cozy-drama',
    title: 'Глубокая драма',
    subtitle: 'Сильные актёрские работы и истории, остающиеся надолго',
    tmdbGenreIds: [18, 10749],
  },
  {
    id: 'sci-fi',
    title: 'Фантастика и космос',
    subtitle: 'Миры будущего, время и масштабный визуальный язык',
    tmdbGenreIds: [878, 12],
  },
  {
    id: 'arthouse-classic',
    title: 'Высокий рейтинг',
    subtitle: 'Признанная классика и лауреаты мировых фестивалей',
    tmdbGenreIds: [18, 36],
  },
  {
    id: 'light-comedy',
    title: 'Лёгкий вечер',
    subtitle: 'Остроумные комедии и тёплые приключения без лишнего пафоса',
    tmdbGenreIds: [35, 12],
  },
];

interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}

const cache = new Map<string, CacheEntry<unknown>>();
const CACHE_TTL_MS = 10 * 60 * 1000;

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCached<T>(key: string, data: T): void {
  cache.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
}

export function isTmdbConfigured(): boolean {
  return Boolean(process.env.TMDB_API_KEY?.trim());
}

async function tmdbFetch<T>(
  endpoint: string,
  params: Record<string, string | number> = {}
): Promise<T | null> {
  const apiKey = process.env.TMDB_API_KEY?.trim();
  if (!apiKey) return null;

  const url = new URL(`${TMDB_BASE}${endpoint}`);
  const isBearer = apiKey.startsWith('eyJ') || apiKey.length > 48;
  if (!isBearer) {
    url.searchParams.set('api_key', apiKey);
  }
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, String(v));
  }

  const cacheKey = url.toString();
  const cached = getCached<T>(cacheKey);
  if (cached) return cached;

  try {
    const response = await fetch(url.toString(), {
      headers: {
        Accept: 'application/json',
        ...(isBearer ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      return null;
    }
    const json = (await response.json()) as T;
    setCached(cacheKey, json);
    return json;
  } catch {
    return null;
  }
}

interface TmdbRawMovie {
  id: number;
  title?: string;
  original_title?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  vote_average?: number;
  genre_ids?: number[];
  genres?: { id: number; name: string }[];
  runtime?: number | null;
  tagline?: string;
}

function mapRawMovie(raw: TmdbRawMovie): MovieSummary {
  const title = raw.title || raw.original_title || 'Без названия';
  const releaseDate = raw.release_date || '';
  const year = releaseDate ? releaseDate.slice(0, 4) : '—';
  const genreIds = raw.genre_ids ?? raw.genres?.map((g) => g.id) ?? [];
  const genres = raw.genres
    ? raw.genres.map((g) => g.name)
    : genreIds.map((id) => GENRE_NAMES_RU[id]).filter(Boolean);

  return {
    id: raw.id,
    slug: `${raw.id}-${slugifyRu(title)}`,
    title,
    originalTitle: raw.original_title || title,
    overview: raw.overview || 'Описание скоро появится.',
    posterUrl: raw.poster_path ? `${TMDB_IMG_W500}${raw.poster_path}` : null,
    backdropUrl: raw.backdrop_path ? `${TMDB_IMG_W1280}${raw.backdrop_path}` : null,
    releaseDate,
    year,
    voteAverage: Number((raw.vote_average ?? 0).toFixed(1)),
    genreIds,
    genres,
  };
}

// Curated offline/demo catalog used strictly when TMDB_API_KEY is missing or unreachable
const DEMO_CATALOG: MovieDetail[] = [
  {
    id: 27205,
    slug: '27205-nachalo',
    title: 'Начало',
    originalTitle: 'Inception',
    overview:
      'Кобб — талантливый вор, лучший из лучших в опасном искусстве извлечения: он крадёт ценные секреты из глубин подсознания во время сна, когда человеческий разум наиболее уязвим.',
    posterUrl: '/src/assets/images/poster_emerald_thriller_1796900443782.jpg',
    backdropUrl: '/src/assets/images/hero_cinema_emerald_1796900441841.jpg',
    releaseDate: '2010-07-16',
    year: '2010',
    voteAverage: 8.4,
    genreIds: [28, 878, 53],
    genres: ['Фантастика', 'Триллер', 'Боевик'],
    moodTags: ['evening-thriller', 'sci-fi'],
    runtime: 148,
    tagline: 'Твой разум — место преступления',
    cast: [
      { id: 6193, name: 'Леонардо ДиКаприо', character: 'Доминик Кобб', profileUrl: null },
      { id: 24045, name: 'Джозеф Гордон-Левитт', character: 'Артур', profileUrl: null },
      { id: 27578, name: 'Эллиот Пейдж', character: 'Ариадна', profileUrl: null },
      { id: 2524, name: 'Том Харди', character: 'Имс', profileUrl: null },
      { id: 2037, name: 'Киллиан Мёрфи', character: 'Роберт Фишер', profileUrl: null },
    ],
    trailerKey: 'YoHD9XEInc0',
    trailerUrl: 'https://www.youtube.com/watch?v=YoHD9XEInc0',
    similar: [],
    tmdbProviders: [],
    customWatchLinks: [],
    isDemo: true,
  },
  {
    id: 157336,
    slug: '157336-interstellar',
    title: 'Интерстеллар',
    originalTitle: 'Interstellar',
    overview:
      'Когда засуха, пыльные бури и вымирание растений приводят человечество к продовольственному кризису, коллектив исследователей и учёных отправляется сквозь червоточину в поисках новой планеты.',
    posterUrl: '/src/assets/images/poster_scifi_horizon_1796900444494.jpg',
    backdropUrl: '/src/assets/images/hero_cinema_emerald_1796900441841.jpg',
    releaseDate: '2014-11-05',
    year: '2014',
    voteAverage: 8.4,
    genreIds: [12, 18, 878],
    genres: ['Фантастика', 'Драма', 'Приключения'],
    moodTags: ['sci-fi', 'cozy-drama'],
    runtime: 169,
    tagline: 'Следующий шаг человечества станет величайшим',
    cast: [
      { id: 10297, name: 'Мэттью МакКонахи', character: 'Купер', profileUrl: null },
      { id: 1813, name: 'Энн Хэтэуэй', character: 'Амелия Бренд', profileUrl: null },
      { id: 83002, name: 'Джессика Честейн', character: 'Мёрф', profileUrl: null },
      { id: 3895, name: 'Майкл Кейн', character: 'Профессор Бренд', profileUrl: null },
    ],
    trailerKey: 'zSWdZVtXT7E',
    trailerUrl: 'https://www.youtube.com/watch?v=zSWdZVtXT7E',
    similar: [],
    tmdbProviders: [],
    customWatchLinks: [],
    isDemo: true,
  },
  {
    id: 496243,
    slug: '496243-parazity',
    title: 'Паразиты',
    originalTitle: 'Gisaengchung',
    overview:
      'Обычное корейское семейство Кимов жизнь не балует: приходится жить в сыром полуподвале и перебиваться случайными заработками. Всё меняется, когда старший сын устраивается репетитором в богатый дом Пак.',
    posterUrl: '/src/assets/images/news_festival_premiere_1796900443287.jpg',
    backdropUrl: '/src/assets/images/news_festival_premiere_1796900443287.jpg',
    releaseDate: '2019-05-30',
    year: '2019',
    voteAverage: 8.5,
    genreIds: [35, 53, 18],
    genres: ['Триллер', 'Драма', 'Комедия'],
    moodTags: ['evening-thriller', 'arthouse-classic'],
    runtime: 132,
    tagline: 'Найди своё место в чужом доме',
    cast: [
      { id: 20738, name: 'Сон Кан Хо', character: 'Ки Тхэк', profileUrl: null },
      { id: 1254840, name: 'Чхве У Сик', character: 'Ки У', profileUrl: null },
      { id: 1473486, name: 'Пак Со Дам', character: 'Ки Чон', profileUrl: null },
    ],
    trailerKey: '5xH0HfJHsaY',
    trailerUrl: 'https://www.youtube.com/watch?v=5xH0HfJHsaY',
    similar: [],
    tmdbProviders: [],
    customWatchLinks: [],
    isDemo: true,
  },
  {
    id: 438631,
    slug: '438631-dyuna',
    title: 'Дюна',
    originalTitle: 'Dune',
    overview:
      'Наследник знаменитого дома Атрейдесов Пол отправляется вместе с семьёй на самую опасную планету во Вселенной — Арракис, где нет ничего, кроме песка, палящего солнца, гигантских чудовищ и главной ценности космоса.',
    posterUrl: '/src/assets/images/poster_scifi_horizon_1796900444494.jpg',
    backdropUrl: '/src/assets/images/news_director_set_1796900443840.jpg',
    releaseDate: '2021-09-15',
    year: '2021',
    voteAverage: 7.8,
    genreIds: [878, 12],
    genres: ['Фантастика', 'Приключения'],
    moodTags: ['sci-fi'],
    runtime: 155,
    tagline: 'За пределами страха ждёт судьба',
    cast: [
      { id: 1190668, name: 'Тимоти Шаламе', character: 'Пол Атрейдес', profileUrl: null },
      { id: 933238, name: 'Ребекка Фергюсон', character: 'Леди Джессика', profileUrl: null },
      { id: 25072, name: 'Оскар Айзек', character: 'Герцог Лето', profileUrl: null },
      { id: 505710, name: 'Зендея', character: 'Чани', profileUrl: null },
    ],
    trailerKey: '8g18jFHCLXk',
    trailerUrl: 'https://www.youtube.com/watch?v=8g18jFHCLXk',
    similar: [],
    tmdbProviders: [],
    customWatchLinks: [],
    isDemo: true,
  },
  {
    id: 329865,
    slug: '329865-pribytie',
    title: 'Прибытие',
    originalTitle: 'Arrival',
    overview:
      'Неожиданное появление неопознанных летающих объектов в разных точках планеты повергает мир в трепет. Лингвист Луиза Бэнкс пытается расшифровать язык пришельцев, пока человечество стоит на пороге глобальной войны.',
    posterUrl: '/src/assets/images/poster_scifi_horizon_1796900444494.jpg',
    backdropUrl: '/src/assets/images/hero_cinema_emerald_1796900441841.jpg',
    releaseDate: '2016-11-10',
    year: '2016',
    voteAverage: 7.6,
    genreIds: [18, 878, 9648],
    genres: ['Фантастика', 'Драма', 'Детектив'],
    moodTags: ['sci-fi', 'cozy-drama'],
    runtime: 116,
    tagline: 'Почему они здесь?',
    cast: [
      { id: 9273, name: 'Эми Адамс', character: 'Луиза Бэнкс', profileUrl: null },
      { id: 17604, name: 'Джереми Реннер', character: 'Иэн Доннелли', profileUrl: null },
    ],
    trailerKey: 'tFMo3UJ4B4g',
    trailerUrl: 'https://www.youtube.com/watch?v=tFMo3UJ4B4g',
    similar: [],
    tmdbProviders: [],
    customWatchLinks: [],
    isDemo: true,
  },
  {
    id: 155,
    slug: '155-tyomnyy-rytsar',
    title: 'Тёмный рыцарь',
    originalTitle: 'The Dark Knight',
    overview:
      'Бэтмен поднимает ставки в войне с криминалом. С помощью лейтенанта Джима Гордона и прокурора Харви Дента он намерен очистить улицы Готэма от преступности, но в городе появляется гений хаоса — Джокер.',
    posterUrl: '/src/assets/images/poster_emerald_thriller_1796900443782.jpg',
    backdropUrl: '/src/assets/images/news_director_set_1796900443840.jpg',
    releaseDate: '2008-07-16',
    year: '2008',
    voteAverage: 8.5,
    genreIds: [18, 28, 80, 53],
    genres: ['Криминал', 'Триллер', 'Драма'],
    moodTags: ['evening-thriller', 'arthouse-classic'],
    runtime: 152,
    tagline: 'Добро пожаловать в мир без правил',
    cast: [
      { id: 3894, name: 'Кристиан Бэйл', character: 'Брюс Уэйн', profileUrl: null },
      { id: 1810, name: 'Хит Леджер', character: 'Джокер', profileUrl: null },
      { id: 64, name: 'Гэри Олдман', character: 'Джим Гордон', profileUrl: null },
    ],
    trailerKey: 'EXeTwQWrcwY',
    trailerUrl: 'https://www.youtube.com/watch?v=EXeTwQWrcwY',
    similar: [],
    tmdbProviders: [],
    customWatchLinks: [],
    isDemo: true,
  },
  {
    id: 244786,
    slug: '244786-oderzhimost',
    title: 'Одержимость',
    originalTitle: 'Whiplash',
    overview:
      'Эндрю мечтает стать великим джазовым барабанщиком. Желание быть замеченным приводит юношу в оркестр беспощадного дирижёра Флетчера, чьи методы граничат с безумием.',
    posterUrl: '/src/assets/images/news_director_set_1796900443840.jpg',
    backdropUrl: '/src/assets/images/news_director_set_1796900443840.jpg',
    releaseDate: '2014-10-10',
    year: '2014',
    voteAverage: 8.4,
    genreIds: [18, 10402],
    genres: ['Драма', 'Музыка'],
    moodTags: ['cozy-drama', 'arthouse-classic'],
    runtime: 107,
    tagline: 'Путь к величию требует предельной отдачи',
    cast: [
      { id: 996701, name: 'Майлз Теллер', character: 'Эндрю Ниман', profileUrl: null },
      { id: 18999, name: 'Дж. К. Симмонс', character: 'Теренс Флетчер', profileUrl: null },
    ],
    trailerKey: '7d_jQycdQGo',
    trailerUrl: 'https://www.youtube.com/watch?v=7d_jQycdQGo',
    similar: [],
    tmdbProviders: [],
    customWatchLinks: [],
    isDemo: true,
  },
  {
    id: 120467,
    slug: '120467-otel-grand-budapesht',
    title: 'Отель «Гранд Будапешт»',
    originalTitle: 'The Grand Budapest Hotel',
    overview:
      'История невероятных приключений легендарного консьержа Густава и его юного друга портье Зеро Мустафы в вымышленной восточноевропейской стране Зубровка между двумя мировыми войнами.',
    posterUrl: '/src/assets/images/news_festival_premiere_1796900443287.jpg',
    backdropUrl: '/src/assets/images/hero_cinema_emerald_1796900441841.jpg',
    releaseDate: '2014-02-26',
    year: '2014',
    voteAverage: 8.1,
    genreIds: [35, 18, 12],
    genres: ['Комедия', 'Драма', 'Приключения'],
    moodTags: ['light-comedy', 'arthouse-classic'],
    runtime: 99,
    tagline: 'Изящная детективная авантюра Уэса Андерсона',
    cast: [
      { id: 5469, name: 'Рэйф Файнс', character: 'Месье Густав', profileUrl: null },
      { id: 1291350, name: 'Тони Револори', character: 'Зеро Мустафа', profileUrl: null },
    ],
    trailerKey: '1Fg5iWmQjwk',
    trailerUrl: 'https://www.youtube.com/watch?v=1Fg5iWmQjwk',
    similar: [],
    tmdbProviders: [],
    customWatchLinks: [],
    isDemo: true,
  },
];

function demoSummary(d: MovieDetail): MovieSummary {
  return {
    id: d.id,
    slug: d.slug,
    title: d.title,
    originalTitle: d.originalTitle,
    overview: d.overview,
    posterUrl: d.posterUrl,
    backdropUrl: d.backdropUrl,
    releaseDate: d.releaseDate,
    year: d.year,
    voteAverage: d.voteAverage,
    genreIds: d.genreIds,
    genres: d.genres,
    moodTags: d.moodTags,
    isDemo: true,
  };
}

export async function getHomeCatalog(): Promise<{
  usingDemoCatalog: boolean;
  nowPlaying: MovieSummary[];
  popular: MovieSummary[];
  topRated: MovieSummary[];
}> {
  const [nowPlayingRes, popularRes, topRatedRes] = await Promise.all([
    tmdbFetch<{ results: TmdbRawMovie[] }>('/movie/now_playing', { language: 'ru-RU', page: 1 }),
    tmdbFetch<{ results: TmdbRawMovie[] }>('/movie/popular', { language: 'ru-RU', page: 1 }),
    tmdbFetch<{ results: TmdbRawMovie[] }>('/movie/top_rated', { language: 'ru-RU', page: 1 }),
  ]);

  if (nowPlayingRes?.results?.length && popularRes?.results?.length) {
    return {
      usingDemoCatalog: false,
      nowPlaying: nowPlayingRes.results.slice(0, 12).map(mapRawMovie),
      popular: popularRes.results.slice(0, 12).map(mapRawMovie),
      topRated: (topRatedRes?.results ?? popularRes.results).slice(0, 12).map(mapRawMovie),
    };
  }

  const summaries = DEMO_CATALOG.map(demoSummary);
  return {
    usingDemoCatalog: true,
    nowPlaying: summaries.slice(0, 6),
    popular: [...summaries].reverse().slice(0, 6),
    topRated: summaries,
  };
}

export async function searchMovies(query: string): Promise<{
  usingDemoCatalog: boolean;
  results: MovieSummary[];
}> {
  const q = query.trim();
  if (!q) return { usingDemoCatalog: !isTmdbConfigured(), results: [] };

  const res = await tmdbFetch<{ results: TmdbRawMovie[] }>('/search/movie', {
    query: q,
    language: 'ru-RU',
    include_adult: 'false',
    page: 1,
  });

  if (res?.results) {
    return {
      usingDemoCatalog: false,
      results: res.results.slice(0, 16).map(mapRawMovie),
    };
  }

  const lower = q.toLowerCase();
  const filtered = DEMO_CATALOG.filter(
    (m) =>
      m.title.toLowerCase().includes(lower) ||
      m.originalTitle.toLowerCase().includes(lower) ||
      m.overview.toLowerCase().includes(lower)
  ).map(demoSummary);

  return {
    usingDemoCatalog: true,
    results: filtered,
  };
}

export async function discoverByMood(moodId: string): Promise<{
  usingDemoCatalog: boolean;
  mood: MoodCollection;
  results: MovieSummary[];
}> {
  const mood = MOOD_COLLECTIONS.find((m) => m.id === moodId) ?? MOOD_COLLECTIONS[0];

  const res = await tmdbFetch<{ results: TmdbRawMovie[] }>('/discover/movie', {
    language: 'ru-RU',
    with_genres: mood.tmdbGenreIds.join('|'),
    sort_by: mood.id === 'arthouse-classic' ? 'vote_average.desc' : 'popularity.desc',
    'vote_count.gte': 300,
    page: 1,
  });

  if (res?.results?.length) {
    return {
      usingDemoCatalog: false,
      mood,
      results: res.results.slice(0, 12).map(mapRawMovie),
    };
  }

  const matches = DEMO_CATALOG.filter(
    (m) =>
      m.moodTags?.includes(mood.id) ||
      m.genreIds.some((gid) => mood.tmdbGenreIds.includes(gid))
  ).map(demoSummary);

  return {
    usingDemoCatalog: true,
    mood,
    results: matches.length ? matches : DEMO_CATALOG.slice(0, 4).map(demoSummary),
  };
}

interface TmdbDetailResponse extends TmdbRawMovie {
  credits?: {
    cast?: { id: number; name: string; character: string; profile_path: string | null }[];
  };
  videos?: {
    results?: { key: string; site: string; type: string; official?: boolean }[];
  };
  similar?: {
    results?: TmdbRawMovie[];
  };
  'watch/providers'?: {
    results?: Record<
      string,
      {
        link?: string;
        flatrate?: { provider_name: string; logo_path: string | null }[];
        rent?: { provider_name: string; logo_path: string | null }[];
        buy?: { provider_name: string; logo_path: string | null }[];
      }
    >;
  };
}

export async function getMovieDetail(id: number): Promise<MovieDetail | null> {
  const res = await tmdbFetch<TmdbDetailResponse>(`/movie/${id}`, {
    language: 'ru-RU',
    append_to_response: 'credits,videos,similar,watch/providers',
  });

  if (res && res.id) {
    let videos = res.videos?.results ?? [];
    if (!videos.some((v) => v.site === 'YouTube')) {
      const enVideos = await tmdbFetch<{
        results?: { key: string; site: string; type: string; official?: boolean }[];
      }>(`/movie/${id}/videos`, { language: 'en-US' });
      if (enVideos?.results?.length) {
        videos = enVideos.results;
      }
    }

    const trailer =
      videos.find((v) => v.site === 'YouTube' && v.type === 'Trailer' && v.official) ||
      videos.find((v) => v.site === 'YouTube' && v.type === 'Trailer') ||
      videos.find((v) => v.site === 'YouTube');

    const cast: CastMember[] = (res.credits?.cast ?? []).slice(0, 10).map((c) => ({
      id: c.id,
      name: c.name,
      character: c.character || 'Роль',
      profileUrl: c.profile_path ? `${TMDB_IMG_W500}${c.profile_path}` : null,
    }));

    const ruProviders = res['watch/providers']?.results?.RU;
    const tmdbProviders: TmdbProvider[] = [];
    if (ruProviders) {
      const link = ruProviders.link || `https://www.themoviedb.org/movie/${id}/watch`;
      for (const p of ruProviders.flatrate ?? []) {
        tmdbProviders.push({
          providerName: p.provider_name,
          logoUrl: p.logo_path ? `${TMDB_IMG_W500}${p.logo_path}` : null,
          type: 'Подписка',
          link,
        });
      }
      for (const p of ruProviders.rent ?? []) {
        tmdbProviders.push({
          providerName: p.provider_name,
          logoUrl: p.logo_path ? `${TMDB_IMG_W500}${p.logo_path}` : null,
          type: 'Аренда',
          link,
        });
      }
      for (const p of ruProviders.buy ?? []) {
        tmdbProviders.push({
          providerName: p.provider_name,
          logoUrl: p.logo_path ? `${TMDB_IMG_W500}${p.logo_path}` : null,
          type: 'Покупка',
          link,
        });
      }
    }

    const summary = mapRawMovie(res);
    return {
      ...summary,
      backdropUrl: res.backdrop_path ? `${TMDB_IMG_W1280}${res.backdrop_path}` : summary.posterUrl ? `${TMDB_IMG_W780}${res.poster_path}` : null,
      runtime: res.runtime ?? null,
      tagline: res.tagline || '',
      genres: summary.genres ?? [],
      cast,
      trailerKey: trailer?.key ?? null,
      trailerUrl: trailer?.key ? `https://www.youtube.com/watch?v=${trailer.key}` : null,
      similar: (res.similar?.results ?? []).slice(0, 8).map(mapRawMovie),
      tmdbProviders,
      customWatchLinks: [],
    };
  }

  const demo = DEMO_CATALOG.find((m) => m.id === id);
  if (!demo) return null;
  const similar = DEMO_CATALOG.filter((m) => m.id !== id).slice(0, 4).map(demoSummary);
  return { ...demo, similar };
}

export async function findTmdbMatch(
  titleRu: string,
  originalTitle?: string,
  year?: string
): Promise<MovieSummary | null> {
  const queries = [originalTitle, titleRu].filter(
    (q): q is string => Boolean(q && q.trim().length > 0)
  );

  for (const q of queries) {
    const numericYear = year && /^\d{4}$/.test(year) ? Number(year) : undefined;
    const res = await tmdbFetch<{ results: TmdbRawMovie[] }>('/search/movie', {
      query: q,
      language: 'ru-RU',
      ...(numericYear ? { year: numericYear } : {}),
      page: 1,
    });
    if (res?.results?.length) {
      return mapRawMovie(res.results[0]);
    }
    // Retry without year constraint if strict year returned empty
    if (numericYear) {
      const retry = await tmdbFetch<{ results: TmdbRawMovie[] }>('/search/movie', {
        query: q,
        language: 'ru-RU',
        page: 1,
      });
      if (retry?.results?.length) {
        return mapRawMovie(retry.results[0]);
      }
    }
  }

  // Fallback check against demo catalog if TMDB key isn't active
  const lowerRu = titleRu.toLowerCase();
  const lowerOrig = (originalTitle || '').toLowerCase();
  const demoMatch = DEMO_CATALOG.find(
    (m) =>
      m.title.toLowerCase().includes(lowerRu) ||
      lowerRu.includes(m.title.toLowerCase()) ||
      (lowerOrig && m.originalTitle.toLowerCase().includes(lowerOrig))
  );
  return demoMatch ? demoSummary(demoMatch) : null;
}
