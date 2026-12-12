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

export async function sendTelegramMessage(
  chatId: number | string,
  text: string,
  replyMarkup?: Record<string, unknown>
): Promise<boolean> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) return false;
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
    return res.ok;
  } catch {
    return false;
  }
}

export async function registerTelegramWebhook(appBaseUrl: string): Promise<{
  ok: boolean;
  description?: string;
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
      }),
    });
    const data = (await res.json()) as { ok: boolean; description?: string };
    return data;
  } catch (err) {
    return {
      ok: false,
      description: err instanceof Error ? err.message : 'Ошибка подключения к Telegram Bot API',
    };
  }
}
