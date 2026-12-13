import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  ExternalLink,
  Film,
  KeyRound,
  LogOut,
  Newspaper,
  Plus,
  RotateCcw,
  Save,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import type {
  AdBanner,
  CuratedFilmRecord,
  MoodCollection,
  MovieSummary,
  NewsArticle,
  SiteSettings,
  WatchLink,
} from '../types/cinema';
import { usePageSeo } from '../utils/seo';

interface AdminStatus {
  needsSetup: boolean;
  tmdbConfigured: boolean;
  storageMode: 'neon' | 'local';
  telegramBotConfigured?: boolean;
  telegramAdminConfigured?: boolean;
}

interface AdminOverview {
  curatedFilms: CuratedFilmRecord[];
  news: NewsArticle[];
  ads: AdBanner[];
  settings: SiteSettings;
  moods: MoodCollection[];
  tmdbConfigured: boolean;
  storageMode: 'neon' | 'local';
  telegramBotConfigured?: boolean;
  telegramAdminConfigured?: boolean;
  cachedFramesCount?: number;
  totalWatchClicks?: number;
}

interface TelegramDiagnostics {
  configured: boolean;
  resolvedBaseUrl: string;
  adminIdConfigured: boolean;
  adminIdValid: boolean;
  bot?: {
    id: number;
    username: string;
    firstName: string;
  };
  webhook?: {
    url: string;
    pendingUpdateCount: number;
    lastErrorMessage?: string;
    lastErrorDate?: string;
  };
  error?: string;
}

const PRESET_SERVICES = ['YouTube', 'Кинопоиск', 'Okko', 'Иви', 'Wink', 'Kion', 'Premier', 'Apple TV'];

const COVER_PRESETS = [
  {
    label: 'Кинофестиваль (холл)',
    url: '/src/assets/images/news_festival_premiere_1796900443287.jpg',
  },
  {
    label: 'Кинокамера на площадке',
    url: '/src/assets/images/news_director_set_1796900443840.jpg',
  },
  {
    label: 'Изумрудный кинозал',
    url: '/src/assets/images/hero_cinema_emerald_1796900441841.jpg',
  },
  {
    label: 'Ночной триллер',
    url: '/src/assets/images/poster_emerald_thriller_1796900443782.jpg',
  },
];

type AdminTab = 'films' | 'news' | 'ads' | 'settings';

export function AdminPage() {
  usePageSeo({
    title: 'Админка — управление фильмами, новостями и рекламой | КиноКод',
    description: 'Панель управления КиноКода: редактирование легальных площадок просмотра, новостей кино и рекламных баннеров.',
  });

  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>('films');
  const [notice, setNotice] = useState<string | null>(null);

  // Film editor state
  const [tmdbSearch, setTmdbSearch] = useState('');
  const [tmdbSearchResults, setTmdbSearchResults] = useState<MovieSummary[]>([]);
  const [filmForm, setFilmForm] = useState<{
    tmdbId: string;
    title: string;
    originalTitle: string;
    year: string;
    posterUrl: string;
    moodTags: string[];
    editorialNote: string;
    featured: boolean;
    watchLinks: WatchLink[];
  }>({
    tmdbId: '',
    title: '',
    originalTitle: '',
    year: '',
    posterUrl: '',
    moodTags: [],
    editorialNote: '',
    featured: false,
    watchLinks: [],
  });

  // News editor state
  const [newsForm, setNewsForm] = useState<{
    id?: string;
    slug?: string;
    title: string;
    category: string;
    publishedAt: string;
    coverUrl: string;
    excerpt: string;
    content: string;
  }>({
    title: '',
    category: 'Киноновости',
    publishedAt: new Date().toISOString().slice(0, 10),
    coverUrl: COVER_PRESETS[0].url,
    excerpt: '',
    content: '',
  });

  // Ads local edits
  const [adsDraft, setAdsDraft] = useState<AdBanner[]>([]);
  const [settingsDraft, setSettingsDraft] = useState<SiteSettings | null>(null);
  const [telegramDiag, setTelegramDiag] = useState<TelegramDiagnostics | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);

  const showToast = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 4000);
  };

  const handleUnauthorized = (res: Response): boolean => {
    if (res.status === 401) {
      setToken(null);
      setOverview(null);
      setAuthError('Сессия администратора истекла — войдите заново.');
      return true;
    }
    return false;
  };

  useEffect(() => {
    fetch('/api/admin/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: AdminStatus | null) => setStatus(d))
      .catch(() => {});
  }, []);

  const loadTelegramDiagnostics = async (authToken: string) => {
    setDiagLoading(true);
    try {
      const res = await fetch('/api/admin/telegram/diagnostics', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (handleUnauthorized(res)) return;
      if (res.ok) {
        setTelegramDiag((await res.json()) as TelegramDiagnostics);
      }
    } finally {
      setDiagLoading(false);
    }
  };

  const loadOverview = async (authToken: string) => {
    const res = await fetch('/api/admin/overview', {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (handleUnauthorized(res)) return;
    if (!res.ok) return;
    const data = (await res.json()) as AdminOverview;
    setOverview(data);
    setAdsDraft(data.ads);
    setSettingsDraft(data.settings);
    void loadTelegramDiagnostics(authToken);
  };

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const endpoint = status?.needsSetup ? '/api/admin/setup' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.error || 'Ошибка авторизации.');
      }
      setToken(payload.token);
      setPassword('');
      setStatus((prev) => (prev ? { ...prev, needsSetup: false } : prev));
      await loadOverview(payload.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Ошибка входа');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleTmdbQuickSearch = async (e: FormEvent) => {
    e.preventDefault();
    if (!tmdbSearch.trim()) return;
    const res = await fetch(`/api/search?q=${encodeURIComponent(tmdbSearch.trim())}`);
    if (res.ok) {
      const data = await res.json();
      setTmdbSearchResults(data.results ?? []);
    }
  };

  const selectMovieForEdit = (movie: MovieSummary) => {
    const existing = overview?.curatedFilms.find((f) => f.tmdbId === movie.id);
    setFilmForm({
      tmdbId: String(movie.id),
      title: movie.title,
      originalTitle: movie.originalTitle,
      year: movie.year,
      posterUrl: movie.posterUrl || '',
      moodTags: existing?.moodTags ?? [],
      editorialNote: existing?.editorialNote ?? '',
      featured: existing?.featured ?? false,
      watchLinks: existing?.watchLinks ?? [],
    });
    setTmdbSearchResults([]);
  };

  const editCuratedFilm = (film: CuratedFilmRecord) => {
    setFilmForm({
      tmdbId: String(film.tmdbId),
      title: film.title,
      originalTitle: film.originalTitle,
      year: film.year,
      posterUrl: film.posterUrl || '',
      moodTags: film.moodTags,
      editorialNote: film.editorialNote,
      featured: film.featured,
      watchLinks: film.watchLinks,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const addWatchLinkRow = (serviceName = '') => {
    setFilmForm((prev) => ({
      ...prev,
      watchLinks: [
        ...prev.watchLinks,
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          serviceName,
          url: '',
          note: '',
        },
      ],
    }));
  };

  const saveCuratedFilm = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    const res = await fetch('/api/admin/films', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        tmdbId: Number(filmForm.tmdbId),
        title: filmForm.title,
        originalTitle: filmForm.originalTitle,
        year: filmForm.year,
        posterUrl: filmForm.posterUrl || null,
        moodTags: filmForm.moodTags,
        editorialNote: filmForm.editorialNote,
        featured: filmForm.featured,
        watchLinks: filmForm.watchLinks,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Не удалось сохранить фильм');
      return;
    }
    setOverview((prev) => (prev ? { ...prev, curatedFilms: data.curatedFilms } : prev));
    showToast('Фильм и площадки просмотра сохранены.');
  };

  const deleteCuratedFilm = async (tmdbId: number) => {
    if (!token) return;
    const res = await fetch(`/api/admin/films/${tmdbId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const data = await res.json();
      setOverview((prev) => (prev ? { ...prev, curatedFilms: data.curatedFilms } : prev));
      showToast('Запись о фильме удалена.');
    }
  };

  const saveNewsArticle = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    const res = await fetch('/api/admin/news', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(newsForm),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Ошибка сохранения новости');
      return;
    }
    setOverview((prev) => (prev ? { ...prev, news: data.news } : prev));
    setNewsForm({
      title: '',
      category: 'Киноновости',
      publishedAt: new Date().toISOString().slice(0, 10),
      coverUrl: COVER_PRESETS[0].url,
      excerpt: '',
      content: '',
    });
    showToast('Новость опубликована.');
  };

  const deleteNews = async (id: string) => {
    if (!token) return;
    const res = await fetch(`/api/admin/news/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const data = await res.json();
      setOverview((prev) => (prev ? { ...prev, news: data.news } : prev));
      showToast('Новость удалена.');
    }
  };

  const saveAdBanner = async (banner: AdBanner) => {
    if (!token) return;
    const res = await fetch(`/api/admin/ads/${encodeURIComponent(banner.id)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(banner),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Ошибка обновления баннера');
      return;
    }
    setAdsDraft(data.ads);
    setOverview((prev) => (prev ? { ...prev, ads: data.ads } : prev));
    showToast(`Баннер «${banner.placementLabel}» обновлён.`);
  };

  const resetAdClicks = async (id: string) => {
    if (!token) return;
    const res = await fetch(`/api/admin/ads/${encodeURIComponent(id)}/reset-clicks`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const data = await res.json();
      setAdsDraft(data.ads);
      setOverview((prev) => (prev ? { ...prev, ads: data.ads } : prev));
      showToast('Счётчик кликов сброшен.');
    }
  };

  const saveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !settingsDraft) return;
    const res = await fetch('/api/admin/settings', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(settingsDraft),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Ошибка сохранения настроек');
      return;
    }
    setOverview((prev) => (prev ? { ...prev, settings: data.settings } : prev));
    showToast('Настройки Telegram сохранены.');
  };

  // Login / Setup gate
  if (!token || !overview) {
    return (
      <div className="mx-auto max-w-md px-4 py-14 sm:px-6">
        <div className="rounded-2xl border border-white/[0.08] bg-[#101614] p-6 sm:p-7 space-y-6">
          <div className="space-y-2">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#1B7A58]/50 bg-[#12261F] text-[#59C49B]">
              <KeyRound className="h-5 w-5" />
            </div>
            <h1 className="font-display text-3xl font-semibold text-[#F4F7F5]">
              {status?.needsSetup ? 'Создание пароля админки' : 'Вход в админку'}
            </h1>
            <p className="text-sm text-[#9AA7A1] leading-relaxed">
              {status?.needsSetup
                ? 'Переменная ADMIN_PASSWORD не задана — установите пароль администратора для первого входа (от 6 символов).'
                : 'Введите пароль администратора для управления фильмами, новостями и рекламными блоками.'}
            </p>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="admin-password" className="block text-xs font-medium text-[#A4B3AC]">
                Пароль администратора
              </label>
              <input
                id="admin-password"
                type="password"
                required
                minLength={status?.needsSetup ? 6 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={status?.needsSetup ? 'Минимум 6 символов' : 'Введите пароль'}
                className="h-12 w-full rounded-xl border border-white/[0.12] bg-[#0B100E] px-4 text-sm text-[#F1F5F3] placeholder:text-[#687771] focus:border-[#22966C] focus:outline-none"
              />
            </div>

            {authError && (
              <div className="rounded-xl border border-red-900/50 bg-red-950/30 p-3 text-xs text-red-200">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[#1B7A58] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#22966C] disabled:opacity-60"
            >
              {authLoading
                ? 'Проверка...'
                : status?.needsSetup
                ? 'Сохранить пароль и войти'
                : 'Войти'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <header className="flex flex-col gap-4 border-b border-white/[0.08] pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F4F7F5]">
            Управление КиноКодом
          </h1>
          <p className="mt-1 text-xs text-[#889891]">
            Хранилище: {overview.storageMode === 'neon' ? 'Neon PostgreSQL' : 'Локальный серверный файл (готово к подключению Neon)'} · TMDB:{' '}
            {overview.tmdbConfigured ? 'подключён' : 'демо-каталог (добавьте TMDB_API_KEY в Secrets)'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setToken(null);
            setOverview(null);
          }}
          className="inline-flex min-h-[42px] items-center gap-2 self-start rounded-xl border border-white/[0.12] bg-[#101614] px-4 py-2 text-sm text-[#C7D2CD] hover:text-white"
        >
          <LogOut className="h-4 w-4" />
          <span>Выйти</span>
        </button>
      </header>

      {notice && (
        <div className="rounded-xl border border-[#22966C]/50 bg-[#122B22] px-4 py-3 text-sm text-[#E0F7EC]">
          {notice}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
        <button
          type="button"
          onClick={() => setActiveTab('films')}
          className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium whitespace-nowrap ${
            activeTab === 'films'
              ? 'border-[#22966C]/70 bg-[#143026] text-white'
              : 'border-white/[0.08] bg-[#101614] text-[#9AA7A1] hover:text-white'
          }`}
        >
          <Film className="h-4 w-4" />
          <span>Фильмы и площадки</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('news')}
          className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium whitespace-nowrap ${
            activeTab === 'news'
              ? 'border-[#22966C]/70 bg-[#143026] text-white'
              : 'border-white/[0.08] bg-[#101614] text-[#9AA7A1] hover:text-white'
          }`}
        >
          <Newspaper className="h-4 w-4" />
          <span>Новости ({overview.news.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ads')}
          className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium whitespace-nowrap ${
            activeTab === 'ads'
              ? 'border-[#22966C]/70 bg-[#143026] text-white'
              : 'border-white/[0.08] bg-[#101614] text-[#9AA7A1] hover:text-white'
          }`}
        >
          <BarChart3 className="h-4 w-4" />
          <span>Баннеры и клики</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium whitespace-nowrap ${
            activeTab === 'settings'
              ? 'border-[#22966C]/70 bg-[#143026] text-white'
              : 'border-white/[0.08] bg-[#101614] text-[#9AA7A1] hover:text-white'
          }`}
        >
          <Send className="h-4 w-4" />
          <span>Telegram</span>
        </button>
      </div>

      {/* TAB 1: FILMS & LEGAL WATCH LINKS */}
      {activeTab === 'films' && (
        <div className="space-y-8">
          <section className="rounded-2xl border border-white/[0.08] bg-[#101614] p-5 sm:p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="font-display text-2xl font-semibold text-[#F1F5F3]">
                Настройка фильма и блока «Где смотреть легально»
              </h2>
              <p className="text-xs text-[#8D9C95]">
                Найдите фильм в базе или укажите TMDB ID вручную, чтобы добавить официальные площадки (от одного YouTube до нескольких онлайн-кинотеатров).
              </p>
            </div>

            {/* Quick TMDB Lookup */}
            <form onSubmit={handleTmdbQuickSearch} className="flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#76867F]" />
                <input
                  type="text"
                  value={tmdbSearch}
                  onChange={(e) => setTmdbSearch(e.target.value)}
                  placeholder="Быстрый поиск фильма по названию для заполнения..."
                  className="h-11 w-full rounded-xl border border-white/[0.1] bg-[#0B100E] pl-10 pr-4 text-sm text-[#F1F5F3] placeholder:text-[#6B7B74] focus:border-[#22966C] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] rounded-xl border border-[#1B7A58]/60 bg-[#132920] px-4 py-2 text-sm font-medium text-[#DCF4E9] hover:bg-[#1B7A58]"
              >
                Найти
              </button>
            </form>

            {tmdbSearchResults.length > 0 && (
              <div className="divide-y divide-white/[0.07] rounded-xl border border-white/[0.1] bg-[#0B100E]">
                {tmdbSearchResults.slice(0, 5).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => selectMovieForEdit(m)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm hover:bg-white/[0.04]"
                  >
                    <span className="font-medium text-[#F1F5F3]">
                      {m.title} ({m.year})
                    </span>
                    <span className="font-mono text-xs text-[#69C7A1] tabular-nums">
                      ID: {m.id}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Film Form */}
            <form onSubmit={saveCuratedFilm} className="space-y-5 border-t border-white/[0.07] pt-5">
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs text-[#9AA7A1]">TMDB ID *</label>
                  <input
                    type="number"
                    required
                    value={filmForm.tmdbId}
                    onChange={(e) => setFilmForm((p) => ({ ...p, tmdbId: e.target.value }))}
                    placeholder="Например, 27205"
                    className="h-11 w-full rounded-xl border border-white/[0.1] bg-[#0B100E] px-3.5 font-mono text-sm text-[#F1F5F3] focus:border-[#22966C] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-[#9AA7A1]">Название *</label>
                  <input
                    type="text"
                    required
                    value={filmForm.title}
                    onChange={(e) => setFilmForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Начало"
                    className="h-11 w-full rounded-xl border border-white/[0.1] bg-[#0B100E] px-3.5 text-sm text-[#F1F5F3] focus:border-[#22966C] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-[#9AA7A1]">Год</label>
                  <input
                    type="text"
                    value={filmForm.year}
                    onChange={(e) => setFilmForm((p) => ({ ...p, year: e.target.value }))}
                    placeholder="2010"
                    className="h-11 w-full rounded-xl border border-white/[0.1] bg-[#0B100E] px-3.5 font-mono text-sm text-[#F1F5F3] focus:border-[#22966C] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <span className="mb-2 block text-xs text-[#9AA7A1]">Подборки по настроению</span>
                <div className="flex flex-wrap gap-2">
                  {overview.moods.map((m) => {
                    const checked = filmForm.moodTags.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setFilmForm((p) => ({
                            ...p,
                            moodTags: checked
                              ? p.moodTags.filter((t) => t !== m.id)
                              : [...p.moodTags, m.id],
                          }))
                        }
                        className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                          checked
                            ? 'border-[#22966C] bg-[#143026] text-white'
                            : 'border-white/[0.1] bg-[#0B100E] text-[#9AA7A1]'
                        }`}
                      >
                        {m.title}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs text-[#9AA7A1]">
                  Заметка редакции (необязательно)
                </label>
                <textarea
                  rows={2}
                  value={filmForm.editorialNote}
                  onChange={(e) => setFilmForm((p) => ({ ...p, editorialNote: e.target.value }))}
                  placeholder="Короткий комментарий для читателей из Telegram..."
                  className="w-full rounded-xl border border-white/[0.1] bg-[#0B100E] p-3.5 text-sm text-[#F1F5F3] focus:border-[#22966C] focus:outline-none"
                />
              </div>

              {/* Dynamic Legal Watch Links Builder */}
              <div className="space-y-3 rounded-xl border border-white/[0.08] bg-[#0B100E] p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="text-sm font-semibold text-[#F1F5F3]">
                      Ссылки «Где смотреть легально»
                    </div>
                    <div className="text-xs text-[#83928B]">
                      Добавьте 1 или несколько официальных сервисов именно для этого фильма.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => addWatchLinkRow('')}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#1B7A58]/60 bg-[#12261F] px-3 py-1.5 text-xs font-medium text-[#DCF4E9] hover:bg-[#1B7A58]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Добавить площадку</span>
                  </button>
                </div>

                {/* Quick preset service buttons */}
                <div className="flex flex-wrap gap-1.5">
                  {PRESET_SERVICES.map((srv) => (
                    <button
                      key={srv}
                      type="button"
                      onClick={() => addWatchLinkRow(srv)}
                      className="rounded-lg border border-white/[0.08] bg-[#121916] px-2.5 py-1 text-xs text-[#A3B2AB] hover:border-[#22966C]/50 hover:text-white"
                    >
                      + {srv}
                    </button>
                  ))}
                </div>

                {filmForm.watchLinks.length > 0 && (
                  <div className="space-y-2.5 pt-2">
                    {filmForm.watchLinks.map((wl, idx) => (
                      <div key={wl.id} className="grid gap-2 sm:grid-cols-12 sm:items-center">
                        <input
                          type="text"
                          value={wl.serviceName}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFilmForm((p) => {
                              const next = [...p.watchLinks];
                              next[idx] = { ...next[idx], serviceName: val };
                              return { ...p, watchLinks: next };
                            });
                          }}
                          placeholder="Сервис (YouTube, Okko...)"
                          className="h-10 rounded-lg border border-white/[0.1] bg-[#101614] px-3 text-xs text-[#F1F5F3] sm:col-span-3"
                        />
                        <input
                          type="url"
                          value={wl.url}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFilmForm((p) => {
                              const next = [...p.watchLinks];
                              next[idx] = { ...next[idx], url: val };
                              return { ...p, watchLinks: next };
                            });
                          }}
                          placeholder="https://..."
                          className="h-10 rounded-lg border border-white/[0.1] bg-[#101614] px-3 text-xs text-[#F1F5F3] sm:col-span-4"
                        />
                        <input
                          type="text"
                          value={wl.note || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFilmForm((p) => {
                              const next = [...p.watchLinks];
                              next[idx] = { ...next[idx], note: val };
                              return { ...p, watchLinks: next };
                            });
                          }}
                          placeholder="Подпись (4K, Подписка)"
                          className="h-10 rounded-lg border border-white/[0.1] bg-[#101614] px-3 text-xs text-[#F1F5F3] sm:col-span-3"
                        />
                        <div className="flex items-center gap-1.5 sm:col-span-2">
                          <button
                            type="button"
                            title="Добавить UTM-метку для партнёрской программы"
                            onClick={() => {
                              if (!wl.url) return;
                              try {
                                const u = new URL(wl.url);
                                u.searchParams.set('utm_source', 'kinokod');
                                u.searchParams.set('utm_medium', 'telegram');
                                if (filmForm.tmdbId) {
                                  u.searchParams.set('utm_campaign', `film_${filmForm.tmdbId}`);
                                }
                                setFilmForm((p) => {
                                  const next = [...p.watchLinks];
                                  next[idx] = { ...next[idx], url: u.toString() };
                                  return { ...p, watchLinks: next };
                                });
                                showToast('UTM-метка добавлена к ссылке.');
                              } catch {
                                showToast('Сначала введите корректный URL (https://...)');
                              }
                            }}
                            className="flex h-10 flex-1 items-center justify-center rounded-lg border border-white/[0.1] bg-[#121916] px-2 font-mono text-[11px] text-[#7AC8A8] hover:border-[#22966C]/60 hover:text-white"
                          >
                            + UTM
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setFilmForm((p) => ({
                                ...p,
                                watchLinks: p.watchLinks.filter((_, i) => i !== idx),
                              }))
                            }
                            aria-label="Удалить площадку"
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] text-[#8E9D96] hover:text-red-300"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="submit"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1B7A58] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#22966C]"
              >
                <Save className="h-4 w-4" />
                <span>Сохранить фильм</span>
              </button>
            </form>
          </section>

          {/* Saved curated films list */}
          <section className="space-y-3">
            <h3 className="font-display text-2xl font-semibold text-[#F1F5F3]">
              Настроенные фильмы ({overview.curatedFilms.length})
            </h3>
            <div className="divide-y divide-white/[0.07] rounded-2xl border border-white/[0.08] bg-[#101614]">
              {overview.curatedFilms.map((film) => (
                <div
                  key={film.tmdbId}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="font-medium text-[#F1F5F3]">
                      {film.title} ({film.year}) ·{' '}
                      <span className="font-mono text-xs text-[#8D9C95]">ID {film.tmdbId}</span>
                    </div>
                    <div className="text-xs text-[#8D9C95] tabular-nums">
                      Площадок: {film.watchLinks.length}
                      {film.watchLinks.length > 0 &&
                        ` (${film.watchLinks
                          .map((w) => `${w.serviceName}: ${w.clicks ?? 0} кл.`)
                          .join(' · ')})`}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/film/${film.slug}`}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 py-1.5 text-xs text-[#D5DFDA] hover:border-white/25"
                    >
                      <span>Открыть</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => editCuratedFilm(film)}
                      className="min-h-[38px] rounded-lg border border-[#1B7A58]/50 bg-[#12261F] px-3 py-1.5 text-xs text-[#DCF4E9] hover:bg-[#1B7A58]"
                    >
                      Редактировать
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteCuratedFilm(film.tmdbId)}
                      className="min-h-[38px] rounded-lg border border-white/[0.1] px-3 py-1.5 text-xs text-[#9AA7A1] hover:text-red-300"
                    >
                      Удалить
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: NEWS */}
      {activeTab === 'news' && (
        <div className="space-y-8">
          <form
            onSubmit={saveNewsArticle}
            className="rounded-2xl border border-white/[0.08] bg-[#101614] p-5 sm:p-6 space-y-4"
          >
            <h2 className="font-display text-2xl font-semibold text-[#F1F5F3]">
              {newsForm.id ? 'Редактировать новость' : 'Добавить новость кино'}
            </h2>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs text-[#9AA7A1]">Заголовок *</label>
                <input
                  type="text"
                  required
                  value={newsForm.title}
                  onChange={(e) => setNewsForm((p) => ({ ...p, title: e.target.value }))}
                  className="h-11 w-full rounded-xl border border-white/[0.1] bg-[#0B100E] px-3.5 text-sm text-[#F1F5F3]"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs text-[#9AA7A1]">Категория</label>
                <input
                  type="text"
                  value={newsForm.category}
                  onChange={(e) => setNewsForm((p) => ({ ...p, category: e.target.value }))}
                  className="h-11 w-full rounded-xl border border-white/[0.1] bg-[#0B100E] px-3.5 text-sm text-[#F1F5F3]"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs text-[#9AA7A1]">Дата публикации</label>
                <input
                  type="date"
                  value={newsForm.publishedAt}
                  onChange={(e) => setNewsForm((p) => ({ ...p, publishedAt: e.target.value }))}
                  className="h-11 w-full rounded-xl border border-white/[0.1] bg-[#0B100E] px-3.5 text-sm text-[#F1F5F3]"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs text-[#9AA7A1]">Обложка</label>
                <select
                  value={newsForm.coverUrl}
                  onChange={(e) => setNewsForm((p) => ({ ...p, coverUrl: e.target.value }))}
                  className="h-11 w-full rounded-xl border border-white/[0.1] bg-[#0B100E] px-3.5 text-sm text-[#F1F5F3]"
                >
                  {COVER_PRESETS.map((c) => (
                    <option key={c.url} value={c.url}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs text-[#9AA7A1]">Краткий анонс (лид)</label>
              <input
                type="text"
                value={newsForm.excerpt}
                onChange={(e) => setNewsForm((p) => ({ ...p, excerpt: e.target.value }))}
                className="h-11 w-full rounded-xl border border-white/[0.1] bg-[#0B100E] px-3.5 text-sm text-[#F1F5F3]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs text-[#9AA7A1]">Текст публикации *</label>
              <textarea
                rows={5}
                required
                value={newsForm.content}
                onChange={(e) => setNewsForm((p) => ({ ...p, content: e.target.value }))}
                className="w-full rounded-xl border border-white/[0.1] bg-[#0B100E] p-3.5 text-sm text-[#F1F5F3]"
              />
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1B7A58] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#22966C]"
              >
                <Save className="h-4 w-4" />
                <span>{newsForm.id ? 'Сохранить изменения' : 'Опубликовать новость'}</span>
              </button>
              {newsForm.id && (
                <button
                  type="button"
                  onClick={() =>
                    setNewsForm({
                      title: '',
                      category: 'Киноновости',
                      publishedAt: new Date().toISOString().slice(0, 10),
                      coverUrl: COVER_PRESETS[0].url,
                      excerpt: '',
                      content: '',
                    })
                  }
                  className="min-h-[44px] rounded-xl border border-white/[0.1] px-4 py-2 text-sm text-[#9AA7A1]"
                >
                  Отмена
                </button>
              )}
            </div>
          </form>

          <div className="divide-y divide-white/[0.07] rounded-2xl border border-white/[0.08] bg-[#101614]">
            {overview.news.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="text-xs text-[#83928B] tabular-nums">
                    {item.category} · {item.publishedAt}
                  </div>
                  <div className="font-medium text-[#F1F5F3] truncate">{item.title}</div>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setNewsForm({
                        id: item.id,
                        slug: item.slug,
                        title: item.title,
                        category: item.category,
                        publishedAt: item.publishedAt,
                        coverUrl: item.coverUrl,
                        excerpt: item.excerpt,
                        content: item.content,
                      })
                    }
                    className="min-h-[38px] rounded-lg border border-white/[0.1] px-3 py-1.5 text-xs text-[#D5DFDA]"
                  >
                    Изменить
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteNews(item.id)}
                    className="min-h-[38px] rounded-lg border border-white/[0.1] px-3 py-1.5 text-xs text-[#9AA7A1] hover:text-red-300"
                  >
                    Удалить
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: AD BANNERS & CLICK COUNTER */}
      {activeTab === 'ads' && (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-white/[0.08] bg-[#101614] p-4">
              <div className="text-xs text-[#889891]">Всего кликов по баннерам</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-[#F1F5F3] tabular-nums">
                {adsDraft.reduce((acc, b) => acc + b.clicks, 0)}
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-[#101614] p-4">
              <div className="text-xs text-[#889891]">Переходов на площадки просмотра</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-[#5BC49B] tabular-nums">
                {overview.totalWatchClicks ?? 0}
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-[#101614] p-4">
              <div className="text-xs text-[#889891]">Кадров в кэше Gemini</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-[#C8B380] tabular-nums">
                {overview.cachedFramesCount ?? 0}
              </div>
            </div>
          </div>

          {adsDraft.map((banner, idx) => (
            <div
              key={banner.id}
              className="rounded-2xl border border-white/[0.08] bg-[#101614] p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="text-xs font-medium text-[#6AC7A2] uppercase tracking-wider">
                    Место: {banner.placementLabel}
                  </div>
                  <div className="mt-1 font-mono text-sm text-[#C8B380] tabular-nums">
                    Кликов по баннеру: {banner.clicks}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#D5DFDA]">
                    <input
                      type="checkbox"
                      checked={banner.active}
                      onChange={(e) => {
                        const val = e.target.checked;
                        setAdsDraft((prev) =>
                          prev.map((a, i) => (i === idx ? { ...a, active: val } : a))
                        );
                      }}
                      className="h-4 w-4 accent-[#1B7A58]"
                    />
                    <span>Показывать на сайте</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => resetAdClicks(banner.id)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 py-1 text-xs text-[#9AA7A1] hover:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Сбросить клики</span>
                  </button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-[#9AA7A1]">Заголовок баннера</label>
                  <input
                    type="text"
                    value={banner.title}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAdsDraft((prev) =>
                        prev.map((a, i) => (i === idx ? { ...a, title: val } : a))
                      );
                    }}
                    className="h-11 w-full rounded-xl border border-white/[0.1] bg-[#0B100E] px-3.5 text-sm text-[#F1F5F3]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#9AA7A1]">Текст кнопки</label>
                  <input
                    type="text"
                    value={banner.ctaText}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAdsDraft((prev) =>
                        prev.map((a, i) => (i === idx ? { ...a, ctaText: val } : a))
                      );
                    }}
                    className="h-11 w-full rounded-xl border border-white/[0.1] bg-[#0B100E] px-3.5 text-sm text-[#F1F5F3]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs text-[#9AA7A1]">Описание</label>
                <input
                  type="text"
                  value={banner.description}
                  onChange={(e) => {
                    const val = e.target.value;
                    setAdsDraft((prev) =>
                      prev.map((a, i) => (i === idx ? { ...a, description: val } : a))
                    );
                  }}
                  className="h-11 w-full rounded-xl border border-white/[0.1] bg-[#0B100E] px-3.5 text-sm text-[#F1F5F3]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-[#9AA7A1]">Целевая ссылка (https://...)</label>
                <input
                  type="url"
                  value={banner.targetUrl}
                  onChange={(e) => {
                    const val = e.target.value;
                    setAdsDraft((prev) =>
                      prev.map((a, i) => (i === idx ? { ...a, targetUrl: val } : a))
                    );
                  }}
                  className="h-11 w-full rounded-xl border border-white/[0.1] bg-[#0B100E] px-3.5 text-sm text-[#F1F5F3]"
                />
              </div>

              <button
                type="button"
                onClick={() => saveAdBanner(banner)}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#1B7A58] px-4 py-2 text-sm font-medium text-white hover:bg-[#22966C]"
              >
                <Save className="h-4 w-4" />
                <span>Сохранить баннер</span>
              </button>
            </div>
          ))}
        </div>
      )}

      {/* TAB 4: TELEGRAM SETTINGS & BOT */}
      {activeTab === 'settings' && settingsDraft && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={saveSettings}
            className="rounded-2xl border border-white/[0.08] bg-[#101614] p-5 sm:p-6 space-y-4 lg:col-span-7"
          >
            <h2 className="font-display text-2xl font-semibold text-[#F1F5F3]">
              Настройки канала Telegram
            </h2>
            <div>
              <label className="mb-1.5 block text-xs text-[#9AA7A1]">Ссылка на канал</label>
              <input
                type="url"
                required
                value={settingsDraft.telegramUrl}
                onChange={(e) =>
                  setSettingsDraft((p) => (p ? { ...p, telegramUrl: e.target.value } : p))
                }
                className="h-11 w-full rounded-xl border border-white/[0.1] bg-[#0B100E] px-3.5 text-sm text-[#F1F5F3]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-[#9AA7A1]">Имя канала (@username)</label>
              <input
                type="text"
                required
                value={settingsDraft.telegramHandle}
                onChange={(e) =>
                  setSettingsDraft((p) => (p ? { ...p, telegramHandle: e.target.value } : p))
                }
                className="h-11 w-full rounded-xl border border-white/[0.1] bg-[#0B100E] px-3.5 text-sm text-[#F1F5F3]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-[#9AA7A1]">Заголовок блока на главной</label>
              <input
                type="text"
                required
                value={settingsDraft.telegramBannerTitle}
                onChange={(e) =>
                  setSettingsDraft((p) => (p ? { ...p, telegramBannerTitle: e.target.value } : p))
                }
                className="h-11 w-full rounded-xl border border-white/[0.1] bg-[#0B100E] px-3.5 text-sm text-[#F1F5F3]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-[#9AA7A1]">Описание канала</label>
              <textarea
                rows={3}
                required
                value={settingsDraft.telegramBannerText}
                onChange={(e) =>
                  setSettingsDraft((p) => (p ? { ...p, telegramBannerText: e.target.value } : p))
                }
                className="w-full rounded-xl border border-white/[0.1] bg-[#0B100E] p-3.5 text-sm text-[#F1F5F3]"
              />
            </div>
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1B7A58] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#22966C]"
            >
              <Save className="h-4 w-4" />
              <span>Сохранить настройки</span>
            </button>
          </form>

          <div className="rounded-2xl border border-white/[0.08] bg-[#101614] p-5 sm:p-6 space-y-4 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-semibold text-[#F1F5F3]">
                Telegram-бот и Mini App
              </h2>
              <button
                type="button"
                disabled={diagLoading || !token}
                onClick={() => token && void loadTelegramDiagnostics(token)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0B100E] px-2.5 py-1 text-xs text-[#A9B7B0] hover:text-white disabled:opacity-50"
              >
                <RotateCcw className={`h-3.5 w-3.5 ${diagLoading ? 'animate-spin' : ''}`} />
                <span>Проверить</span>
              </button>
            </div>
            <p className="text-xs leading-relaxed text-[#9AA7A1]">
              Привяжите вебхук и проверьте диагностику: здесь сразу видно, какой бот подключён, доходят ли обновления и верный ли числовой <span className="font-mono">TELEGRAM_ADMIN_ID</span>.
            </p>

            <div className="space-y-2 rounded-xl border border-white/[0.08] bg-[#0B100E] p-4 text-xs text-[#C6D1CC]">
              <div>
                Токен бота: {overview.telegramBotConfigured ? 'подключён' : 'не задан'}
              </div>
              {telegramDiag?.bot && (
                <div>
                  Бот: <span className="font-mono text-[#70BE9F]">@{telegramDiag.bot.username}</span> ({telegramDiag.bot.firstName})
                </div>
              )}
              <div>
                ID владельца:{' '}
                {!overview.telegramAdminConfigured
                  ? 'не задан'
                  : telegramDiag && !telegramDiag.adminIdValid
                    ? 'ошибка формата (нужен числовой ID, узнайте через /myid в боте)'
                    : 'подключён'}
              </div>
              {telegramDiag?.resolvedBaseUrl && (
                <div className="break-all">
                  Адрес сайта: <span className="font-mono text-[#A9B7B0]">{telegramDiag.resolvedBaseUrl}</span>
                </div>
              )}
              {telegramDiag?.webhook && (
                <div className="space-y-1 border-t border-white/[0.06] pt-2">
                  <div className="break-all">
                    Вебхук в Telegram:{' '}
                    <span className="font-mono text-[#70BE9F]">
                      {telegramDiag.webhook.url || 'не привязан'}
                    </span>
                  </div>
                  {telegramDiag.webhook.pendingUpdateCount > 0 && (
                    <div className="text-[#E6C57A]">
                      Ожидают обработки: {telegramDiag.webhook.pendingUpdateCount}
                    </div>
                  )}
                  {telegramDiag.webhook.lastErrorMessage && (
                    <div className="text-[#E09B9B]">
                      Ошибка Telegram: {telegramDiag.webhook.lastErrorMessage}
                    </div>
                  )}
                </div>
              )}
              {telegramDiag?.error && (
                <div className="text-[#E09B9B]">Ошибка токена: {telegramDiag.error}</div>
              )}
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={!overview.telegramBotConfigured}
                onClick={async () => {
                  if (!token) return;
                  const res = await fetch('/api/admin/telegram/set-webhook', {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${token}` },
                  });
                  if (handleUnauthorized(res)) return;
                  const data = await res.json();
                  if (!res.ok) {
                    showToast(data.error || 'Не удалось привязать вебхук.');
                    return;
                  }
                  showToast(
                    data.menuConfigured
                      ? `Вебхук и кнопка меню «КиноКод» подключены: ${data.webhookUrl}`
                      : `Вебхук бота подключён: ${data.webhookUrl}`
                  );
                  void loadTelegramDiagnostics(token);
                }}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#1B7A58]/60 bg-[#132920] px-4 py-2.5 text-sm font-medium text-[#DCF4E9] hover:bg-[#1B7A58] disabled:opacity-45"
              >
                <Send className="h-4 w-4" />
                <span>Привязать вебхук и кнопку меню</span>
              </button>

              <button
                type="button"
                disabled={!overview.telegramBotConfigured || !overview.telegramAdminConfigured}
                onClick={async () => {
                  if (!token) return;
                  const res = await fetch('/api/admin/telegram/test', {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${token}` },
                  });
                  if (handleUnauthorized(res)) return;
                  const data = await res.json();
                  if (!res.ok) {
                    showToast(data.error || 'Не удалось отправить тест.');
                    return;
                  }
                  showToast('Тестовое сообщение отправлено вам в Telegram!');
                }}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-white/[0.12] bg-[#0B100E] px-4 py-2 text-xs font-medium text-[#D5DFDA] hover:border-[#22966C]/50 hover:text-white disabled:opacity-45"
              >
                <span>Отправить тестовое сообщение мне</span>
              </button>
            </div>

            <div className="space-y-1.5 border-t border-white/[0.07] pt-3 text-xs text-[#8D9C95]">
              <div className="font-medium text-[#D5DFDA]">Команды и возможности бота:</div>
              <div><span className="font-mono text-[#70BE9F]">/start</span> — меню и кнопки Mini App</div>
              <div><span className="font-mono text-[#70BE9F]">/myid</span> — узнать свой числовой Telegram ID</div>
              <div><span className="font-mono text-[#70BE9F]">Фото кадра</span> — отправьте кадр боту, и он найдёт фильм</div>
              <div><span className="font-mono text-[#70BE9F]">/stats</span> — статистика кликов (админ)</div>
              <div><span className="font-mono text-[#70BE9F]">/news Заголовок | Текст</span> — новая статья (админ)</div>
              <div><span className="font-mono text-[#70BE9F]">/ad below_search | Заголовок | Ссылка</span> — баннер (админ)</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
