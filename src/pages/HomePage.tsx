import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ScanSearch, Search, Send, X } from 'lucide-react';
import type {
  AdBanner,
  MoodCollection,
  MovieSummary,
  NewsArticle,
  SiteSettings,
} from '../types/cinema';
import { MovieCard } from '../components/MovieCard';
import { AdSlot } from '../components/AdSlot';
import { usePageSeo } from '../utils/seo';

interface CatalogPayload {
  usingDemoCatalog: boolean;
  nowPlaying: MovieSummary[];
  popular: MovieSummary[];
  topRated: MovieSummary[];
  moods: MoodCollection[];
  ads: AdBanner[];
  settings: SiteSettings;
  latestNews: NewsArticle[];
}

export function HomePage() {
  usePageSeo({
    title: 'КиноКод — киногид, подборки по настроению и поиск фильма по кадру',
    description:
      'Новинки кино, популярные фильмы, подборки по настроению, поиск фильма по кадру с ИИ и только официальные сервисы просмотра.',
  });

  const [catalog, setCatalog] = useState<CatalogPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<MovieSummary[] | null>(null);
  const [searching, setSearching] = useState(false);

  const [activeMoodId, setActiveMoodId] = useState<string>('evening-thriller');
  const [moodMovies, setMoodMovies] = useState<MovieSummary[]>([]);
  const [moodLoading, setMoodLoading] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/catalog')
      .then((res) => {
        if (!res.ok) throw new Error('Не удалось загрузить каталог');
        return res.json();
      })
      .then((data: CatalogPayload) => {
        if (!active) return;
        setCatalog(data);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Ошибка загрузки');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Mood loader
  useEffect(() => {
    let active = true;
    setMoodLoading(true);
    fetch(`/api/mood/${encodeURIComponent(activeMoodId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active) return;
        if (data?.results) {
          setMoodMovies(data.results);
        }
        setMoodLoading(false);
      })
      .catch(() => {
        if (active) setMoodLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeMoodId]);

  // Debounced search
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults(null);
      setSearching(false);
      return;
    }

    setSearching(true);
    const timer = window.setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(q)}`)
        .then((r) => (r.ok ? r.json() : { results: [] }))
        .then((data) => {
          setSearchResults(data.results ?? []);
          setSearching(false);
        })
        .catch(() => {
          setSearching(false);
        });
    }, 320);

    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const belowSearchAd = catalog?.ads.find((a) => a.placement === 'below_search') ?? null;
  const activeMood = catalog?.moods.find((m) => m.id === activeMoodId);

  return (
    <div>
      {/* Hero + Search Anchor */}
      <section className="relative overflow-hidden border-b border-white/[0.07]">
        <img
          src="/src/assets/images/hero_cinema_emerald_1796900441841.jpg"
          alt="Атмосфера приватного кинозала КиноКод"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#090C0B]/80 via-[#090C0B]/85 to-[#090C0B]" />

        <div className="relative mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8 lg:py-16">
          <div className="max-w-2xl space-y-4">
            <p className="text-xs font-medium tracking-widest text-[#76B99D] uppercase">
              Редакционный киногид
            </p>
            <h1 className="font-display text-4xl font-semibold leading-[1.08] tracking-tight text-[#F3F6F4] sm:text-5xl">
              Кино без лишнего шума — по настроению и по одному кадру
            </h1>
            <p className="text-sm leading-relaxed text-[#A8B4AE] sm:text-base">
              Ищите фильмы в базе TMDB, узнавайте картину по скриншоту и переходите только на официальные площадки просмотра.
            </p>
          </div>

          {/* Search Bar + Frame Finder Action */}
          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1 max-w-2xl">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-[#7B8A83]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Найти фильм по названию..."
                aria-label="Поиск фильма по названию"
                className="h-12 w-full rounded-xl border border-white/[0.12] bg-[#0F1513]/95 pl-11 pr-11 text-sm text-[#F1F5F3] placeholder:text-[#788680] transition-colors focus:border-[#22966C] focus:outline-none focus:ring-2 focus:ring-[#22966C]/30"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Очистить поиск"
                  className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[#8D9B95] hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <Link
              to="/find-by-frame"
              className="inline-flex h-12 shrink-0 items-center justify-center gap-2.5 rounded-xl bg-[#1B7A58] px-5 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#22966C] whitespace-nowrap"
            >
              <ScanSearch className="h-4.5 w-4.5 shrink-0" />
              <span>Найти фильм по кадру</span>
            </Link>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-10 px-4 py-6 sm:space-y-12 sm:px-6 sm:py-8 lg:px-8">
        {/* Live Search Results (when user types) */}
        {searchQuery.trim() !== '' && (
          <section aria-live="polite" className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-2xl font-semibold text-[#F1F5F3]">
                Результаты поиска: «{searchQuery.trim()}»
              </h2>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-xs font-medium text-[#7FC3A7] hover:text-white"
              >
                Сбросить
              </button>
            </div>

            {searching ? (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    className="aspect-[2/3] animate-pulse rounded-2xl bg-[#121916]"
                  />
                ))}
              </div>
            ) : searchResults && searchResults.length > 0 ? (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {searchResults.map((movie) => (
                  <MovieCard key={movie.id} movie={movie} />
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-white/[0.08] bg-[#101614] p-6 text-sm text-[#9AA7A1]">
                По этому запросу ничего не найдено. Попробуйте оригинальное название или{' '}
                <Link to="/find-by-frame" className="text-[#59C49B] underline underline-offset-4">
                  загрузите кадр из фильма
                </Link>
                .
              </div>
            )}
          </section>
        )}

        {/* Ad Placement 1: Below Search */}
        <AdSlot ad={belowSearchAd} />

        {/* Error / Loading State */}
        {error && (
          <div className="rounded-2xl border border-red-900/40 bg-red-950/20 p-5 text-sm text-red-200">
            {error}
          </div>
        )}

        {loading ? (
          <div className="space-y-8">
            <div className="h-10 w-64 animate-pulse rounded-xl bg-[#121916]" />
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-6">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="aspect-[2/3] animate-pulse rounded-2xl bg-[#121916]" />
              ))}
            </div>
          </div>
        ) : catalog ? (
          <>
            {/* Mood Collections */}
            <section className="space-y-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F1F5F3]">
                    Подборки по настроению
                  </h2>
                  {activeMood && (
                    <p className="mt-1 text-sm text-[#92A09A]">{activeMood.subtitle}</p>
                  )}
                </div>
              </div>

              <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                {catalog.moods.map((mood) => {
                  const isActive = mood.id === activeMoodId;
                  return (
                    <button
                      key={mood.id}
                      type="button"
                      onClick={() => setActiveMoodId(mood.id)}
                      className={`min-h-[44px] shrink-0 rounded-xl border px-4 py-2 text-sm font-medium transition-colors duration-150 whitespace-nowrap ${
                        isActive
                          ? 'border-[#22966C]/70 bg-[#143026] text-[#ECFAF3]'
                          : 'border-white/[0.08] bg-[#101614] text-[#9AA7A1] hover:border-white/20 hover:text-[#F1F5F3]'
                      }`}
                    >
                      {mood.title}
                    </button>
                  );
                })}
              </div>

              {moodLoading ? (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="aspect-[2/3] animate-pulse rounded-2xl bg-[#121916]" />
                  ))}
                </div>
              ) : (
                <div className="flex gap-3.5 overflow-x-auto pb-2 snap-x snap-mandatory no-scrollbar md:grid md:grid-cols-4 lg:grid-cols-6 md:gap-5 md:overflow-visible">
                  {moodMovies.slice(0, 6).map((movie) => (
                    <div
                      key={movie.id}
                      className="w-[44%] shrink-0 snap-start sm:w-[30%] md:w-auto"
                    >
                      <MovieCard movie={movie} />
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Now Playing */}
            <section className="space-y-4">
              <div className="flex items-baseline justify-between gap-4">
                <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F1F5F3]">
                  Новинки
                </h2>
                <span className="text-xs text-[#7D8C86]">Актуальные премьеры</span>
              </div>
              <div className="flex gap-3.5 overflow-x-auto pb-2 snap-x snap-mandatory no-scrollbar md:grid md:grid-cols-4 lg:grid-cols-6 md:gap-5 md:overflow-visible">
                {catalog.nowPlaying.slice(0, 6).map((movie) => (
                  <div
                    key={movie.id}
                    className="w-[44%] shrink-0 snap-start sm:w-[30%] md:w-auto"
                  >
                    <MovieCard movie={movie} />
                  </div>
                ))}
              </div>
            </section>

            {/* Popular */}
            <section className="space-y-4">
              <div className="flex items-baseline justify-between gap-4">
                <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F1F5F3]">
                  Популярное сейчас
                </h2>
                <span className="text-xs text-[#7D8C86]">Выбор зрителей</span>
              </div>
              <div className="flex gap-3.5 overflow-x-auto pb-2 snap-x snap-mandatory no-scrollbar md:grid md:grid-cols-4 lg:grid-cols-6 md:gap-5 md:overflow-visible">
                {catalog.popular.slice(0, 6).map((movie) => (
                  <div
                    key={movie.id}
                    className="w-[44%] shrink-0 snap-start sm:w-[30%] md:w-auto"
                  >
                    <MovieCard movie={movie} />
                  </div>
                ))}
              </div>
            </section>

            {/* News + Telegram Editorial Split */}
            <section className="grid gap-8 border-t border-white/[0.08] pt-8 lg:grid-cols-12">
              <div className="lg:col-span-8 space-y-5">
                <div className="flex items-baseline justify-between">
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F1F5F3]">
                    Новости кино
                  </h2>
                  <Link
                    to="/news"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[#60C69E] hover:text-white transition-colors"
                  >
                    <span>Все новости</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>

                <div className="divide-y divide-white/[0.07] rounded-2xl border border-white/[0.08] bg-[#101513]">
                  {catalog.latestNews.map((article) => (
                    <Link
                      key={article.id}
                      to={`/news/${article.slug}`}
                      className="group flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5 transition-colors hover:bg-white/[0.02]"
                    >
                      <div className="aspect-[4/3] w-full shrink-0 overflow-hidden rounded-xl bg-[#161E1B] sm:w-36">
                        <img
                          src={article.coverUrl}
                          alt={article.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      </div>
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex items-center gap-2 text-xs text-[#7D8B85] tabular-nums">
                          <span>{article.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{article.publishedAt}</span>
                        </div>
                        <h3 className="text-base font-semibold leading-snug text-[#F1F5F3] transition-colors group-hover:text-[#5AC49C]">
                          {article.title}
                        </h3>
                        <p className="line-clamp-2 text-sm text-[#95A39D]">{article.excerpt}</p>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>

              {/* Telegram Community Card */}
              <div className="lg:col-span-4 flex flex-col justify-between rounded-2xl border border-[#1B7A58]/35 bg-gradient-to-b from-[#11211B] to-[#0D1311] p-6">
                <div className="space-y-3">
                  <div className="text-xs font-medium tracking-wider text-[#6AC7A2] uppercase">
                    Сообщество
                  </div>
                  <h2 className="font-display text-3xl font-semibold leading-tight text-[#F1F5F3]">
                    {catalog.settings.telegramBannerTitle}
                  </h2>
                  <p className="text-sm leading-relaxed text-[#A1B0A9]">
                    {catalog.settings.telegramBannerText}
                  </p>
                </div>

                <div className="mt-8 space-y-3">
                  <a
                    href={catalog.settings.telegramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#1B7A58] px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-[#22966C]"
                  >
                    <Send className="h-4 w-4" />
                    <span>Подписаться · {catalog.settings.telegramHandle}</span>
                  </a>
                  <p className="text-center text-xs text-[#73837D]">
                    Без спама — только кинопремьеры и угадайки кадров
                  </p>
                </div>
              </div>
            </section>
          </>
        ) : null}
      </div>
    </div>
  );
}
