import { Link, NavLink, useLocation } from 'react-router-dom';
import { Bookmark, Film, Home, Newspaper, ScanSearch, Send } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import type { SiteSettings } from '../types/cinema';
import { useWatchlist } from '../hooks/useWatchlist';

interface LayoutProps {
  children: ReactNode;
}

const DEFAULT_TG: SiteSettings = {
  telegramUrl: 'https://t.me/kinokod_cinema',
  telegramHandle: '@kinokod_cinema',
  telegramBannerTitle: 'КиноКод в Telegram',
  telegramBannerText: 'Подборки фильмов, разборы новинок и угадайка по кадрам.',
};

export function Layout({ children }: LayoutProps) {
  const { items } = useWatchlist();
  const location = useLocation();
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_TG);

  useEffect(() => {
    let active = true;
    fetch('/api/site-meta')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.settings) {
          setSettings(data.settings);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [location.pathname]);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 pb-0.5 border-b ${
      isActive
        ? 'text-[#F1F5F3] border-[#22966C]'
        : 'text-[#9AA7A1] border-transparent hover:text-[#F1F5F3]'
    }`;

  const mobileTabClass = ({ isActive }: { isActive: boolean }) =>
    `flex flex-col items-center justify-center min-h-[44px] py-1.5 text-[11px] font-medium tracking-tight transition-colors ${
      isActive ? 'text-[#45B88E]' : 'text-[#8D9B95] hover:text-[#D5DFDA]'
    }`;

  return (
    <div className="min-h-screen bg-[#090C0B] text-[#F1F5F3] flex flex-col">
      {/* Desktop & Mobile Top Header (3-zone contract on desktop, compact 52px on mobile) */}
      <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#090C0B]/90 backdrop-blur-md">
        <div className="mx-auto flex h-13 md:h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single-element brand wordmark */}
          <Link
            to="/"
            className="font-display text-2xl font-semibold tracking-tight text-[#F1F5F3] whitespace-nowrap shrink-0"
          >
            КиноКод
          </Link>

          {/* Zone 2: 4 single-line nav links (desktop) */}
          <nav aria-label="Основная навигация" className="hidden md:flex items-center gap-7">
            <NavLink to="/" end className={navLinkClass}>
              Главная
            </NavLink>
            <NavLink to="/find-by-frame" className={navLinkClass}>
              По кадру
            </NavLink>
            <NavLink to="/news" className={navLinkClass}>
              Новости
            </NavLink>
            <NavLink to="/watchlist" className={navLinkClass}>
              Хочу посмотреть{items.length > 0 ? ` (${items.length})` : ''}
            </NavLink>
          </nav>

          {/* Zone 3: 1 primary CTA */}
          <div className="flex items-center shrink-0">
            <a
              href={settings.telegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] md:min-h-[42px] items-center gap-2 rounded-xl border border-[#1B7A58]/60 bg-[#12261F] px-3.5 md:px-4 py-2 text-xs md:text-sm font-medium text-[#E4F7EE] transition-colors duration-150 hover:bg-[#1B7A58] hover:text-white whitespace-nowrap shrink-0"
            >
              <Send className="h-3.5 w-3.5 shrink-0" />
              <span>Наш Telegram</span>
            </a>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 pb-20 md:pb-12">{children}</main>

      {/* Clean editorial footer */}
      <footer className="hidden md:block border-t border-white/[0.08] bg-[#0B0F0E]">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-8 lg:px-8 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="font-display text-xl font-semibold text-[#F1F5F3]">
              КиноКод
            </div>
            <p className="text-xs text-[#7E8C86]">
              Редакционный киногид. Только официальные площадки просмотра — без пиратских плееров.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs text-[#9AA7A1]">
            <Link to="/find-by-frame" className="hover:text-[#F1F5F3] transition-colors">
              Поиск по кадру
            </Link>
            <Link to="/news" className="hover:text-[#F1F5F3] transition-colors">
              Новости кино
            </Link>
            <a
              href={settings.telegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#F1F5F3] transition-colors"
            >
              {settings.telegramHandle}
            </a>
            <a href="/sitemap.xml" className="hover:text-[#F1F5F3] transition-colors">
              Sitemap
            </a>
            <Link to="/admin" className="text-[#6F7E78] hover:text-[#F1F5F3] transition-colors">
              Управление
            </Link>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Tab Bar (Thumb zone, <= 15% aggregate sticky cap) */}
      <nav
        aria-label="Мобильное меню"
        className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-4 border-t border-white/[0.08] bg-[#090C0B]/95 backdrop-blur-md pb-safe md:hidden"
      >
        <NavLink to="/" end className={mobileTabClass}>
          <Home className="h-5 w-5" />
          <span className="mt-0.5">Главная</span>
        </NavLink>
        <NavLink to="/find-by-frame" className={mobileTabClass}>
          <ScanSearch className="h-5 w-5" />
          <span className="mt-0.5">По кадру</span>
        </NavLink>
        <NavLink to="/news" className={mobileTabClass}>
          <Newspaper className="h-5 w-5" />
          <span className="mt-0.5">Новости</span>
        </NavLink>
        <NavLink to="/watchlist" className={mobileTabClass}>
          <div className="relative">
            <Bookmark className="h-5 w-5" />
            {items.length > 0 && (
              <span className="absolute -right-2.5 -top-1 rounded-sm bg-[#1B7A58] px-1 font-mono text-[10px] leading-tight text-white tabular-nums">
                {items.length}
              </span>
            )}
          </div>
          <span className="mt-0.5">Список</span>
        </NavLink>
      </nav>

      {/* Subtle mobile footer link strip above bottom bar */}
      <div className="border-t border-white/[0.06] px-4 py-5 pb-20 text-center text-xs text-[#707E78] md:hidden">
        <div className="flex items-center justify-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <Film className="h-3.5 w-3.5 text-[#1B7A58]" />
            КиноКод
          </span>
          <span aria-hidden="true">·</span>
          <Link to="/admin" className="hover:text-[#D5DFDA]">
            Управление
          </Link>
          <span aria-hidden="true">·</span>
          <a href="/sitemap.xml" className="hover:text-[#D5DFDA]">
            Карта сайта
          </a>
        </div>
      </div>
    </div>
  );
}
