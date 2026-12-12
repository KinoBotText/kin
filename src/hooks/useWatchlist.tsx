import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { MovieSummary, TelegramAuthUser, WatchlistItem } from '../types/cinema';
import {
  getTelegramInitData,
  initTelegramMiniApp,
  triggerTelegramHaptic,
} from '../utils/telegram';

const STORAGE_KEY = 'kinokod_watchlist_v1';

interface WatchlistContextValue {
  items: WatchlistItem[];
  telegramUser: TelegramAuthUser | null;
  syncedWithCloud: boolean;
  isSaved: (id: number) => boolean;
  toggleItem: (movie: MovieSummary) => boolean;
  removeItem: (id: number) => void;
  clearAll: () => void;
}

const WatchlistContext = createContext<WatchlistContextValue | null>(null);

function loadFromStorage(): WatchlistItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function WatchlistProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<WatchlistItem[]>(() => loadFromStorage());
  const [telegramUser, setTelegramUser] = useState<TelegramAuthUser | null>(null);
  const [syncedWithCloud, setSyncedWithCloud] = useState(false);
  const initialSyncDone = useRef(false);

  // Initialize Telegram Mini App and sync watchlist with Neon if inside Telegram
  useEffect(() => {
    initTelegramMiniApp();
    const initData = getTelegramInitData();
    if (!initData) return;

    let active = true;
    fetch('/api/watchlist/sync', {
      headers: { 'X-Telegram-Init-Data': initData },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { user?: TelegramAuthUser; items?: WatchlistItem[] } | null) => {
        if (!active || !data?.user) return;
        setTelegramUser(data.user);
        setSyncedWithCloud(true);
        const remote = Array.isArray(data.items) ? data.items : [];
        setItems((local) => {
          const mergedMap = new Map<number, WatchlistItem>();
          for (const item of remote) mergedMap.set(item.id, item);
          for (const item of local) {
            if (!mergedMap.has(item.id)) mergedMap.set(item.id, item);
          }
          const merged = Array.from(mergedMap.values()).sort((a, b) =>
            b.addedAt.localeCompare(a.addedAt)
          );
          initialSyncDone.current = true;
          return merged;
        });
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore quota errors cleanly
    }

    const initData = getTelegramInitData();
    if (initData && syncedWithCloud && initialSyncDone.current) {
      fetch('/api/watchlist/sync', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-Telegram-Init-Data': initData,
        },
        body: JSON.stringify({ items }),
      }).catch(() => {});
    }
  }, [items, syncedWithCloud]);

  const isSaved = useCallback(
    (id: number) => items.some((item) => item.id === id),
    [items]
  );

  const toggleItem = useCallback((movie: MovieSummary) => {
    triggerTelegramHaptic();
    let added = false;
    setItems((prev) => {
      const exists = prev.some((item) => item.id === movie.id);
      if (exists) {
        added = false;
        return prev.filter((item) => item.id !== movie.id);
      }
      added = true;
      const nextItem: WatchlistItem = {
        id: movie.id,
        slug: movie.slug,
        title: movie.title,
        year: movie.year,
        posterUrl: movie.posterUrl,
        voteAverage: movie.voteAverage,
        genres: movie.genres ?? [],
        addedAt: new Date().toISOString(),
      };
      return [nextItem, ...prev];
    });
    return added;
  }, []);

  const removeItem = useCallback((id: number) => {
    triggerTelegramHaptic();
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearAll = useCallback(() => {
    setItems([]);
  }, []);

  return (
    <WatchlistContext.Provider
      value={{ items, telegramUser, syncedWithCloud, isSaved, toggleItem, removeItem, clearAll }}
    >
      {children}
    </WatchlistContext.Provider>
  );
}

export function useWatchlist(): WatchlistContextValue {
  const ctx = useContext(WatchlistContext);
  if (!ctx) {
    throw new Error('useWatchlist must be used inside WatchlistProvider');
  }
  return ctx;
}
