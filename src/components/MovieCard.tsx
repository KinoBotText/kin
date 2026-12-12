import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Film } from 'lucide-react';
import type { MovieSummary } from '../types/cinema';
import { useWatchlist } from '../hooks/useWatchlist';

interface MovieCardProps {
  movie: MovieSummary;
  compact?: boolean;
}

export function MovieCard({ movie, compact = false }: MovieCardProps) {
  const { isSaved, toggleItem } = useWatchlist();
  const [imgError, setImgError] = useState(false);
  const saved = isSaved(movie.id);

  const metaParts: string[] = [];
  if (movie.year && movie.year !== '—') metaParts.push(movie.year);
  if (movie.genres && movie.genres.length > 0) metaParts.push(movie.genres[0]);
  if (movie.voteAverage > 0) metaParts.push(movie.voteAverage.toFixed(1));

  return (
    <article className="group relative flex flex-col">
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121916]">
        <Link
          to={`/film/${movie.slug}`}
          className="block h-full w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22966C]"
        >
          {movie.posterUrl && !imgError ? (
            <img
              src={movie.posterUrl}
              alt={`Постер фильма «${movie.title}»`}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-between bg-gradient-to-b from-[#13201B] via-[#0F1613] to-[#0A0E0C] p-4 text-center">
              <span className="font-mono text-xs text-[#6B7A74] tabular-nums">
                {movie.year}
              </span>
              <Film className="h-8 w-8 text-[#1B7A58]/70" />
              <span className="line-clamp-3 font-display text-lg font-semibold leading-tight text-[#DCE4E0]">
                {movie.title}
              </span>
            </div>
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090C0B]/80 via-transparent to-transparent opacity-60 transition-opacity duration-200 group-hover:opacity-80" />
        </Link>

        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleItem(movie);
          }}
          aria-label={saved ? `Убрать «${movie.title}» из списка` : `Добавить «${movie.title}» в «Хочу посмотреть»`}
          title={saved ? 'В списке «Хочу посмотреть»' : 'Хочу посмотреть'}
          className={`absolute right-2.5 top-2.5 flex h-11 w-11 items-center justify-center rounded-xl border backdrop-blur-md transition-colors duration-150 ${
            saved
              ? 'border-[#22966C]/70 bg-[#1B7A58]/90 text-white'
              : 'border-white/15 bg-[#090C0B]/70 text-[#D9E2DE] hover:border-[#22966C]/60 hover:bg-[#13241D]'
          }`}
        >
          <Bookmark className={`h-4 w-4 ${saved ? 'fill-current' : ''}`} />
        </button>
      </div>

      <Link
        to={`/film/${movie.slug}`}
        className="mt-2.5 block space-y-1 focus-visible:outline-none"
      >
        <h3
          className={`font-semibold leading-snug text-[#F1F5F3] transition-colors group-hover:text-[#57C299] line-clamp-2 ${
            compact ? 'text-sm' : 'text-[15px]'
          }`}
        >
          {movie.title}
        </h3>
        {metaParts.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#8D9B95] tabular-nums">
            {metaParts.map((part, idx) => (
              <span key={part + idx} className="inline-flex items-center gap-1.5">
                {idx > 0 && <span aria-hidden="true">·</span>}
                <span className={idx === metaParts.length - 1 && movie.voteAverage > 0 ? 'font-mono text-[#C8B380]' : ''}>
                  {part}
                </span>
              </span>
            ))}
          </div>
        )}
      </Link>
    </article>
  );
}
