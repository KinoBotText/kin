import crypto from 'crypto';
import type { TelegramAuthUser } from '../src/types/cinema.ts';

export function isTelegramBotConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim());
}

export function getTelegramWebhookSecret(): string {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim() || 'kinokod-default';
  return crypto.createHash('sha256').update(`webhook:${token}`).digest('hex').slice(0, 32);
}

export function verifyTelegramInitData(initData: string): TelegramAuthUser | null {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken || !initData || typeof initData !== 'string') {
    return null;
  }

  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash) return null;

    const authDate = Number(params.get('auth_date') || 0);
    if (!Number.isFinite(authDate) || Date.now() / 1000 - authDate > 86400) {
      return null;
    }

    const dataPairs: string[] = [];
    params.forEach((value, key) => {
      if (key !== 'hash') {
        dataPairs.push(`${key}=${value}`);
      }
    });
    dataPairs.sort();
    const dataCheckString = dataPairs.join('\n');

    const secretKey = crypto
      .createHmac('sha256', 'WebAppData')
      .update(botToken)
      .digest();
    const expectedHash = crypto
      .createHmac('sha256', secretKey)
      .update(dataCheckString)
      .digest('hex');

    const hashBuf = Buffer.from(hash, 'hex');
    const expectedBuf = Buffer.from(expectedHash, 'hex');
    if (hashBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(hashBuf, expectedBuf)) return null;

    const userRaw = params.get('user');
    if (!userRaw) return null;
    const userObj = JSON.parse(userRaw) as {
      id?: number;
      first_name?: string;
      username?: string;
    };
    if (!userObj.id) return null;

    return {
      id: userObj.id,
      firstName: userObj.first_name || 'Читатель',
      username: userObj.username,
    };
  } catch {
    return null;
  }
}

export interface TelegramSendResult {
  ok: boolean;
  description?: string;
}

export async function sendTelegramMessage(
  chatId: number | string,
  text: string,
  replyMarkup?: Record<string, unknown>
): Promise<TelegramSendResult> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) {
    return { ok: false, description: 'TELEGRAM_BOT_TOKEN не задан.' };
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      description?: string;
    };
    if (!res.ok || !data.ok) {
      console.error('[Telegram sendMessage error]', res.status, data.description);
      return { ok: false, description: data.description || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Network error';
    console.error('[Telegram sendMessage exception]', message);
    return { ok: false, description: message };
  }
}

export async function registerTelegramWebhook(appBaseUrl: string): Promise<{
  ok: boolean;
  description?: string;
  menuConfigured?: boolean;
}> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) {
    return { ok: false, description: 'Не задан TELEGRAM_BOT_TOKEN в переменных окружения.' };
  }
  const cleanBase = appBaseUrl.replace(/\/+$/, '');
  const webhookUrl = `${cleanBase}/api/telegram/webhook`;
  const secretToken = getTelegramWebhookSecret();

  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/setWebhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: webhookUrl,
        secret_token: secretToken,
        allowed_updates: ['message'],
        drop_pending_updates: false,
      }),
    });
    const data = (await res.json()) as { ok: boolean; description?: string };
    if (!data.ok) {
      return data;
    }

    // Automatically register bot slash commands & persistent Mini App menu button
    let menuConfigured = false;
    try {
      await fetch(`https://api.telegram.org/bot${botToken}/setMyCommands`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commands: [
            { command: 'start', description: 'Открыть КиноКод и поиск по кадру' },
            { command: 'myid', description: 'Показать ваш числовой Telegram ID' },
          ],
        }),
      });

      if (cleanBase.startsWith('https://')) {
        const menuRes = await fetch(`https://api.telegram.org/bot${botToken}/setChatMenuButton`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            menu_button: {
              type: 'web_app',
              text: 'КиноКод',
              web_app: { url: cleanBase },
            },
          }),
        });
        menuConfigured = menuRes.ok;
      }
    } catch {
      // Non-fatal if menu button setup fails
    }

    return { ok: true, description: data.description, menuConfigured };
  } catch (err) {
    return {
      ok: false,
      description: err instanceof Error ? err.message : 'Ошибка подключения к Telegram Bot API',
    };
  }
}

export interface TelegramBotDiagnostics {
  configured: boolean;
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

export async function getTelegramDiagnostics(): Promise<TelegramBotDiagnostics> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) {
    return { configured: false, error: 'TELEGRAM_BOT_TOKEN не задан.' };
  }

  try {
    const [meRes, whRes] = await Promise.all([
      fetch(`https://api.telegram.org/bot${botToken}/getMe`),
      fetch(`https://api.telegram.org/bot${botToken}/getWebhookInfo`),
    ]);

    const meData = (await meRes.json()) as {
      ok?: boolean;
      description?: string;
      result?: { id: number; username?: string; first_name?: string };
    };
    if (!meData.ok || !meData.result) {
      return {
        configured: true,
        error: meData.description || 'Неверный TELEGRAM_BOT_TOKEN (getMe не прошёл).',
      };
    }

    const whData = (await whRes.json()) as {
      ok?: boolean;
      result?: {
        url?: string;
        pending_update_count?: number;
        last_error_message?: string;
        last_error_date?: number;
      };
    };

    return {
      configured: true,
      bot: {
        id: meData.result.id,
        username: meData.result.username || '',
        firstName: meData.result.first_name || 'Bot',
      },
      webhook: whData.ok && whData.result
        ? {
            url: whData.result.url || '',
            pendingUpdateCount: whData.result.pending_update_count ?? 0,
            lastErrorMessage: whData.result.last_error_message || undefined,
            lastErrorDate: whData.result.last_error_date
              ? new Date(whData.result.last_error_date * 1000).toISOString()
              : undefined,
          }
        : undefined,
    };
  } catch (err) {
    return {
      configured: true,
      error: err instanceof Error ? err.message : 'Ошибка запроса к Telegram Bot API',
    };
  }
}

export async function downloadTelegramPhoto(
  fileId: string
): Promise<{ base64: string; mimeType: string } | null> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken || !fileId) return null;

  try {
    const fileInfoRes = await fetch(
      `https://api.telegram.org/bot${botToken}/getFile?file_id=${encodeURIComponent(fileId)}`
    );
    const fileInfo = (await fileInfoRes.json()) as {
      ok?: boolean;
      result?: { file_path?: string; file_size?: number };
    };
    const filePath = fileInfo.result?.file_path;
    if (!fileInfo.ok || !filePath) return null;
    if ((fileInfo.result?.file_size ?? 0) > 5 * 1024 * 1024) return null;

    const downloadRes = await fetch(
      `https://api.telegram.org/file/bot${botToken}/${filePath}`
    );
    if (!downloadRes.ok) return null;
    const arrayBuf = await downloadRes.arrayBuffer();
    if (arrayBuf.byteLength > 5 * 1024 * 1024) return null;

    const lower = filePath.toLowerCase();
    const mimeType = lower.endsWith('.png')
      ? 'image/png'
      : lower.endsWith('.webp')
        ? 'image/webp'
        : 'image/jpeg';

    return {
      base64: Buffer.from(arrayBuf).toString('base64'),
      mimeType,
    };
  } catch {
    return null;
  }
}
