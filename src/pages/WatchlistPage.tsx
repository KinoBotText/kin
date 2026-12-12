import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Check, Film, Share2, Trash2 } from 'lucide-react';
import { useWatchlist } from '../hooks/useWatchlist';
import { usePageSeo } from '../utils/seo';

export function WatchlistPage() {
  usePageSeo({
    title: 'Хочу посмотреть — ваш список фильмов | КиноКод',
    description:
      'Персональный список фильмов «Хочу посмотреть», сохранённый в вашем браузере на КиноКоде.',
  });

  const { items, telegramUser, syncedWithCloud, removeItem, clearAll } = useWatchlist();
  const [copied, setCopied] = useState(false);

  const handleShareList = async () => {
    if (items.length === 0) return;
    const text = `Мой список «Хочу посмотреть» на КиноКоде:\n${items
      .map((i, idx) => `${idx + 1}. ${i.title} (${i.year})`)
      .join('\n')}\n\n${window.location.origin}`;

    if (navigator.share) {
      try {
        await navigator.share({ title: 'Хочу посмотреть — КиноКод', text });
        return;
      } catch {
        // Fallback
      }
    }

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <p className="text-xs font-medium tracking-widest text-[#70BE9F] uppercase">
            {syncedWithCloud && telegramUser
              ? `Синхронизировано с Telegram · ${telegramUser.firstName}`
              : 'Сохранено в браузере'}
          </p>
          <h1 className="font-display text-3xl font-semibold text-[#F4F7F5] sm:text-5xl">
            Хочу посмотреть
          </h1>
          <p className="text-sm text-[#9AA7A1]">
            {syncedWithCloud
              ? 'Список привязан к вашему аккаунту Telegram и сохраняется между устройствами.'
              : 'Список хранится локально в вашем браузере — без регистрации.'}
          </p>
        </div>

        {items.length > 0 && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleShareList}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#1B7A58]/50 bg-[#12261F] px-4 py-2 text-sm font-medium text-[#DFF5EB] hover:bg-[#1B7A58]"
            >
              {copied ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
              <span>{copied ? 'Список скопирован' : 'Поделиться списком'}</span>
            </button>
            <button
              type="button"
              onClick={clearAll}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/[0.1] bg-[#101614] px-4 py-2 text-sm font-medium text-[#9AA7A1] hover:text-white"
            >
              <Trash2 className="h-4 w-4" />
              <span>Очистить</span>
            </button>
          </div>
        )}
      </header>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#101614] px-6 py-14 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#1B7A58]/40 bg-[#12261F] text-[#5AC49C]">
            <Bookmark className="h-5 w-5" />
          </div>
          <h2 className="font-display text-2xl font-semibold text-[#F1F5F3]">
            Ваш список пока пуст
          </h2>
          <p className="mx-auto max-w-md text-sm text-[#9AA7A1]">
            Нажимайте на иконку закладки на карточках фильмов или откройте подборку по настроению на главной.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link
              to="/"
              className="inline-flex min-h-[44px] items-center rounded-xl bg-[#1B7A58] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#22966C]"
            >
              Перейти в каталог
            </Link>
            <Link
              to="/find-by-frame"
              className="inline-flex min-h-[44px] items-center rounded-xl border border-white/[0.12] bg-[#141D1A] px-5 py-2.5 text-sm font-medium text-[#E5ECE9] hover:border-white/25"
            >
              Найти фильм по кадру
            </Link>
          </div>
        </div>
      ) : (
        <div className="divide-y divide-white/[0.07] rounded-2xl border border-white/[0.08] bg-[#101614]">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-4 p-4 sm:p-5"
            >
              <Link
                to={`/film/${item.slug}`}
                className="h-24 w-16 shrink-0 overflow-hidden rounded-xl border border-white/[0.08] bg-[#151D1A]"
              >
                {item.posterUrl ? (
                  <img
                    src={item.posterUrl}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-[#5A6D65]">
                    <Film className="h-5 w-5" />
                  </div>
                )}
              </Link>

              <div className="min-w-0 flex-1 space-y-1">
                <Link
                  to={`/film/${item.slug}`}
                  className="block text-base sm:text-lg font-semibold text-[#F1F5F3] hover:text-[#5AC49C] truncate"
                >
                  {item.title}
                </Link>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#889790] tabular-nums">
                  <span>{item.year}</span>
                  {item.genres.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{item.genres.slice(0, 2).join(', ')}</span>
                    </>
                  )}
                  {item.voteAverage > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[#C8B380]">{item.voteAverage.toFixed(1)}</span>
                    </>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => removeItem(item.id)}
                aria-label={`Удалить «${item.title}» из списка`}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] text-[#8E9D96] transition-colors hover:border-red-900/50 hover:bg-red-950/30 hover:text-red-200"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
