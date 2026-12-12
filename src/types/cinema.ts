export type AdPlacement = 'below_search' | 'film_page' | 'news_feed';

export interface WatchLink {
  id: string;
  serviceName: string;
  url: string;
  note?: string;
  clicks?: number;
}

export interface MovieSummary {
  id: number;
  slug: string;
  title: string;
  originalTitle: string;
  overview: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  releaseDate: string;
  year: string;
  voteAverage: number;
  genreIds: number[];
  genres?: string[];
  moodTags?: string[];
  editorialNote?: string;
  featured?: boolean;
  isDemo?: boolean;
}

export interface CastMember {
  id: number;
  name: string;
  character: string;
  profileUrl: string | null;
}

export interface TmdbProvider {
  providerName: string;
  logoUrl: string | null;
  type: 'Подписка' | 'Аренда' | 'Покупка';
  link: string;
}

export interface MovieDetail extends MovieSummary {
  runtime: number | null;
  tagline: string;
  genres: string[];
  cast: CastMember[];
  trailerKey: string | null;
  trailerUrl: string | null;
  similar: MovieSummary[];
  tmdbProviders: TmdbProvider[];
  customWatchLinks: WatchLink[];
}

export interface CuratedFilmRecord {
  tmdbId: number;
  slug: string;
  title: string;
  originalTitle: string;
  year: string;
  posterUrl: string | null;
  moodTags: string[];
  editorialNote: string;
  featured: boolean;
  watchLinks: WatchLink[];
  updatedAt: string;
}

export interface MoodCollection {
  id: string;
  title: string;
  subtitle: string;
  tmdbGenreIds: number[];
}

export interface NewsArticle {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  coverUrl: string;
  category: string;
  publishedAt: string;
}

export interface AdBanner {
  id: string;
  placement: AdPlacement;
  placementLabel: string;
  title: string;
  description: string;
  ctaText: string;
  targetUrl: string;
  imageUrl?: string;
  active: boolean;
  clicks: number;
}

export interface SiteSettings {
  telegramUrl: string;
  telegramHandle: string;
  telegramBannerTitle: string;
  telegramBannerText: string;
}

export interface FrameIdentifyCandidate {
  titleRu: string;
  originalTitle: string;
  year: string;
  confidence: number;
  clue: string;
  tmdbMatch: MovieSummary | null;
}

export interface FrameIdentifyResponse {
  isUncertain: boolean;
  reasoningSummary: string;
  candidates: FrameIdentifyCandidate[];
  fromCache?: boolean;
  remainingQuota?: number;
}

export interface WatchlistItem {
  id: number;
  slug: string;
  title: string;
  year: string;
  posterUrl: string | null;
  voteAverage: number;
  genres: string[];
  addedAt: string;
}

export interface CachedFrameRecord {
  hash: string;
  result: Omit<FrameIdentifyResponse, 'fromCache' | 'remainingQuota'>;
  hits: number;
  createdAt: string;
}

export interface TelegramAuthUser {
  id: number;
  firstName: string;
  username?: string;
}
