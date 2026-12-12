import type { TelegramAuthUser } from '../types/cinema';

interface TelegramWebAppInstance {
  initData?: string;
  initDataUnsafe?: {
    user?: {
      id: number;
      first_name?: string;
      username?: string;
    };
  };
  ready?: () => void;
  expand?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  HapticFeedback?: {
    impactOccurred?: (style: 'light' | 'medium' | 'heavy') => void;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppInstance;
    };
  }
}

export function initTelegramMiniApp(): void {
  const tg = window.Telegram?.WebApp;
  if (!tg) return;
  try {
    tg.ready?.();
    tg.expand?.();
    tg.setHeaderColor?.('#090C0B');
    tg.setBackgroundColor?.('#090C0B');
  } catch {
    // Safe fallback outside Telegram
  }
}

export function getTelegramInitData(): string {
  return window.Telegram?.WebApp?.initData || '';
}

export function getTelegramUser(): TelegramAuthUser | null {
  const user = window.Telegram?.WebApp?.initDataUnsafe?.user;
  if (!user?.id) return null;
  return {
    id: user.id,
    firstName: user.first_name || 'Читатель',
    username: user.username,
  };
}

export function triggerTelegramHaptic(): void {
  try {
    window.Telegram?.WebApp?.HapticFeedback?.impactOccurred?.('light');
  } catch {
    // Ignore outside Telegram
  }
}
