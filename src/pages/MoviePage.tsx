import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  Check,
  ExternalLink,
  Film,
  Play,
  Send,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import type { AdBanner, MovieDetail, SiteSettings } from '../types/cinema';
import { extractFilmIdFromParam } from '../utils/slug';
import { useWatchlist } from '../hooks/useWatchlist';
import { MovieCard } from '../components/MovieCard';
import { AdSlot } from '../components/AdSlot';
import { usePageSeo } from '../utils/seo';

interface MoviePayload {
  movie: MovieDetail;
  ad: AdBanner | null;
  settings: SiteSettings;
}

const TEMPLATE_PLATFORMS = [
  {
    serviceName: 'Кинопоиск',
    note: 'По подписке (макет)',
    url: 'https://www.kinopoisk.ru/',
  },
  {
    serviceName: 'Okko',
    note: '4K / Подписка (макет)',
    url: 'https://okko.tv/',
  },
  {
    serviceName: 'Иви',
    note: 'Прокат / Подписка (макет)',
    url: 'https://www.ivi.ru/',
  },
  {
    serviceName: 'Wink',
    note: 'Официальный сервис (макет)',
    url: 'https://wink.ru/',
  },
  {
    serviceName: 'YouTube Movies',
    note: 'Официальный цифровой прокат (макет)',
    url: 'https://www.youtube.com/',
  },
];

export function MoviePage() {
  const { slug } = useParams<{ slug: string }>();
  const movieId = extractFilmIdFromParam(slug);

  const [data, setData] = useState<MoviePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [posterErr, setPosterErr] = useState(false);

  const { isSaved, toggleItem } = useWatchlist();

  const movie = data?.movie;
  usePageSeo({
    title: movie
      ? `${movie.title} (${movie.year}) — где смотреть легально | КиноКод`
      : 'Страница фильма | КиноКод',
    description: movie
      ? `${movie.title} (${movie.year}): ${movie.overview.slice(0, 130)}... Трейлер, актёры и официальные сервисы просмотра.`
      : 'Описание фильма, трейлер, актёры и легальные площадки просмотра на КиноКоде.',
  });

  useEffect(() => {
    if (!movieId) {
      setError('Некорректный адрес фильма.');
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    setPosterErr(false);
    window.scrollTo({ top: 0 });

    fetch(`/api/movie/${movieId}`)
      .then((res) => {
        if (!res.ok) throw new Error('Фильм не найден.');
        return res.json();
      })
      .then((payload: MoviePayload) => {
        if (!active) return;
        setData(payload);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Ошибка загрузки фильма');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [movieId]);

  const handleShare = async () => {
    if (!movie) return;
    const shareUrl = window.location.href;
    const shareText = `«${movie.title}» (${movie.year}) на КиноКоде`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: shareText,
          text: movie.overview.slice(0, 120),
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard copy
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Ignore if clipboard unavailable
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
        <div className="h-64 animate-pulse rounded-2xl bg-[#121916]" />
        <div className="h-40 animate-pulse rounded-2xl bg-[#121916]" />
      </div>
    );
  }

  if (error || !movie) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-3xl font-semibold text-[#F1F5F3]">
          {error || 'Фильм не найден'}
        </h1>
        <Link
          to="/"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1B7A58] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#22966C]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Вернуться на главную</span>
        </Link>
      </div>
    );
  }

  const saved = isSaved(movie.id);
  const hasCustomWatchLinks = movie.customWatchLinks && movie.customWatchLinks.length > 0;
  const hasTmdbProviders = movie.tmdbProviders && movie.tmdbProviders.length > 0;

  return (
    <div>
      {/* Hero Backdrop & Poster Split */}
      <section className="relative overflow-hidden border-b border-white/[0.08]">
        <img
          src={movie.backdropUrl || '/src/assets/images/hero_cinema_emerald_1796900441841.jpg'}
          alt={`Кадр из фильма «${movie.title}»`}
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-30"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#090C0B]/75 via-[#090C0B]/88 to-[#090C0B]" />

        <div className="relative mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
          <Link
            to="/"
            className="mb-6 inline-flex min-h-[40px] items-center gap-2 text-sm text-[#9FB0A9] transition-colors hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>На главную</span>
          </Link>

          <div className="grid gap-6 md:grid-cols-12 md:gap-10">
            {/* Poster */}
            <div className="mx-auto w-48 sm:w-56 md:col-span-4 md:w-full max-w-[300px]">
              <div className="aspect-[2/3] overflow-hidden rounded-2xl border border-white/[0.1] bg-[#121916]">
                {movie.posterUrl && !posterErr ? (
                  <img
                    src={movie.posterUrl}
                    alt={`Постер фильма «${movie.title}»`}
                    referrerPolicy="no-referrer"
                    onError={() => setPosterErr(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-3 bg-[#111916] p-6 text-center">
                    <Film className="h-10 w-10 text-[#1B7A58]" />
                    <span className="font-display text-xl font-semibold text-[#DCE5E0]">
                      {movie.title}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Info & Actions */}
            <div className="md:col-span-8 flex flex-col justify-center space-y-5">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-[#9AA8A2] tabular-nums">
                  <span>{movie.year}</span>
                  {movie.runtime && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{movie.runtime} мин</span>
                    </>
                  )}
                  {movie.genres.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{movie.genres.join(', ')}</span>
                    </>
                  )}
                  {movie.voteAverage > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-medium text-[#C8B380]">
                        TMDB {movie.voteAverage.toFixed(1)}
                      </span>
                    </>
                  )}
                </div>

                <h1 className="font-display text-3xl font-semibold leading-tight text-[#F4F7F5] sm:text-5xl">
                  {movie.title}
                </h1>
                {movie.originalTitle && movie.originalTitle !== movie.title && (
                  <p className="text-sm text-[#86958E]">{movie.originalTitle}</p>
                )}
                {movie.tagline && (
                  <p className="font-display text-lg italic text-[#B5C4BD]">«{movie.tagline}»</p>
                )}
              </div>

              <p className="max-w-2xl text-sm leading-relaxed text-[#CED7D3] sm:text-base">
                {movie.overview}
              </p>

              {movie.editorialNote && (
                <div className="max-w-2xl rounded-2xl border border-[#1B7A58]/35 bg-[#101D18] p-4 text-sm leading-relaxed text-[#CDE4DA]">
                  <span className="block text-xs font-medium tracking-wide text-[#6BC8A3] uppercase mb-1">
                    Заметка редакции КиноКода
                  </span>
                  {movie.editorialNote}
                </div>
              )}

              {/* Primary Action Buttons */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => toggleItem(movie)}
                  className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    saved
                      ? 'border border-[#22966C] bg-[#143328] text-[#E6F9F0]'
                      : 'bg-[#1B7A58] text-white hover:bg-[#22966C]'
                  }`}
                >
                  <Bookmark className={`h-4 w-4 ${saved ? 'fill-current' : ''}`} />
                  <span>{saved ? 'В «Хочу посмотреть»' : 'Хочу посмотреть'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleShare}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/[0.12] bg-[#121916] px-4 py-2.5 text-sm font-medium text-[#E5ECE9] transition-colors hover:border-white/25 hover:bg-[#18211E] whitespace-nowrap"
                >
                  {copied ? <Check className="h-4 w-4 text-[#45B88E]" /> : <Share2 className="h-4 w-4" />}
                  <span>{copied ? 'Ссылка скопирована' : 'Поделиться'}</span>
                </button>

                <a
                  href={data?.settings.telegramUrl || 'https://t.me/kinokod_cinema'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#1B7A58]/40 bg-[#0F1B16] px-4 py-2.5 text-sm font-medium text-[#CBEAD9] transition-colors hover:bg-[#162C23] whitespace-nowrap"
                >
                  <Send className="h-4 w-4" />
                  <span>Наш Telegram</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-10 px-4 py-8 sm:space-y-12 sm:px-6 lg:px-8">
        {/* Legal Streaming Block */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#101614] p-5 sm:p-6 space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-5 w-5 text-[#37A97F] shrink-0" />
              <h2 className="font-display text-2xl font-semibold text-[#F1F5F3]">
                Где смотреть легально
              </h2>
            </div>
            <span className="text-xs text-[#7D8C85]">
              Только официальные площадки · Без пиратских плееров
            </span>
          </div>

          {hasCustomWatchLinks ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {movie.customWatchLinks.map((link) => (
                <a
                  key={link.id}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    fetch('/api/watch-click', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ tmdbId: movie.id, linkId: link.id }),
                    }).catch(() => {});
                  }}
                  className="flex min-h-[56px] items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#141D1A] px-4 py-3 transition-colors hover:border-[#22966C]/60 hover:bg-[#172620]"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#F1F5F3] truncate">
                      {link.serviceName}
                    </div>
                    {link.note && (
                      <div className="text-xs text-[#8C9B95] truncate">{link.note}</div>
                    )}
                  </div>
                  <ExternalLink className="h-4 w-4 shrink-0 text-[#5BC49B]" />
                </a>
              ))}
            </div>
          ) : hasTmdbProviders ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {movie.tmdbProviders.map((p, idx) => (
                <a
                  key={`${p.providerName}-${idx}`}
                  href={p.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[56px] items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#141D1A] px-4 py-3 transition-colors hover:border-[#22966C]/60 hover:bg-[#172620]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {p.logoUrl && (
                      <img
                        src={p.logoUrl}
                        alt={p.providerName}
                        referrerPolicy="no-referrer"
                        className="h-8 w-8 rounded-lg object-cover shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#F1F5F3] truncate">
                        {p.providerName}
                      </div>
                      <div className="text-xs text-[#8C9B95]">{p.type}</div>
                    </div>
                  </div>
                  <ExternalLink className="h-4 w-4 shrink-0 text-[#5BC49B]" />
                </a>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-[#889891]">
                Макет блока площадок: конкретные ссылки (от одного YouTube до 5 сервисов) можно указать для этого фильма в{' '}
                <Link to="/admin" className="text-[#5BC49B] underline underline-offset-4">
                  админке
                </Link>
                .
              </p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {TEMPLATE_PLATFORMS.map((tpl) => (
                  <a
                    key={tpl.serviceName}
                    href={tpl.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[56px] items-center justify-between gap-3 rounded-xl border border-dashed border-white/[0.12] bg-[#121916]/70 px-4 py-3 transition-colors hover:border-[#22966C]/50 hover:bg-[#15211C]"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#DDE6E2] truncate">
                        {tpl.serviceName}
                      </div>
                      <div className="text-xs text-[#7D8C85] truncate">{tpl.note}</div>
                    </div>
                    <ExternalLink className="h-4 w-4 shrink-0 text-[#73857E]" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Official Trailer */}
        {movie.trailerKey && (
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <Play className="h-5 w-5 text-[#37A97F]" />
                <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F1F5F3]">
                  Официальный трейлер
                </h2>
              </div>
              {movie.trailerUrl && (
                <a
                  href={movie.trailerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-medium text-[#60C69E] hover:text-white"
                >
                  Открыть на YouTube
                </a>
              )}
            </div>
            <div className="aspect-video w-full overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0B0F0E]">
              <iframe
                title={`Трейлер фильма ${movie.title}`}
                src={`https://www.youtube.com/embed/${movie.trailerKey}?rel=0`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="h-full w-full border-0"
              />
            </div>
          </section>
        )}

        {/* Cast */}
        {movie.cast.length > 0 && (
          <section className="space-y-4">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F1F5F3]">
              В главных ролях
            </h2>
            <div className="flex gap-3.5 overflow-x-auto pb-2 no-scrollbar sm:grid sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 sm:overflow-visible">
              {movie.cast.map((actor) => (
                <div
                  key={actor.id}
                  className="w-32 shrink-0 sm:w-auto rounded-2xl border border-white/[0.07] bg-[#101614] p-3 space-y-2.5"
                >
                  <div className="aspect-square overflow-hidden rounded-xl bg-[#161F1B]">
                    {actor.profileUrl ? (
                      <img
                        src={actor.profileUrl}
                        alt={actor.name}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center font-display text-2xl font-semibold text-[#5E746B]">
                        {actor.name
                          .split(' ')
                          .map((p) => p[0])
                          .slice(0, 2)
                          .join('')}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#F1F5F3] truncate">{actor.name}</div>
                    <div className="text-xs text-[#86968F] truncate">{actor.character}</div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Ad Placement 2: Film Page */}
        <AdSlot ad={data?.ad} />

        {/* Similar Movies */}
        {movie.similar.length > 0 && (
          <section className="space-y-4">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F1F5F3]">
              Похожие фильмы
            </h2>
            <div className="flex gap-3.5 overflow-x-auto pb-2 snap-x snap-mandatory no-scrollbar md:grid md:grid-cols-4 lg:grid-cols-6 md:gap-5 md:overflow-visible">
              {movie.similar.slice(0, 6).map((sim) => (
                <div
                  key={sim.id}
                  className="w-[44%] shrink-0 snap-start sm:w-[30%] md:w-auto"
                >
                  <MovieCard movie={sim} />
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
