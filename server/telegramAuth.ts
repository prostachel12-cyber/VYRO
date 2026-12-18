import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

const SESSION_SECRET = process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const INIT_DATA_MAX_AGE_SECONDS = 24 * 60 * 60; // 24 hours
const SESSION_TTL_SECONDS = 12 * 60 * 60; // 12 hours

export interface VerifiedTelegramUser {
  id: string;
  firstName: string;
  lastName: string;
  username: string;
  photoUrl: string;
  startParam: string | null;
  authDate: number;
}

export interface SessionClaims {
  userId: number;
  telegramId: string;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  auth?: SessionClaims;
}

export function getTelegramBotToken(): string {
  return process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
}

export function getTelegramBotUsername(): string {
  return (process.env.TELEGRAM_BOT_USERNAME?.trim() || '').replace(/^@/, '');
}

export function getOwnerTelegramId(): string {
  return process.env.OWNER_TELEGRAM_ID?.trim() || '';
}

/**
 * Cryptographically verifies Telegram WebApp initData per official Telegram docs:
 * secret_key = HMAC_SHA256("WebAppData", bot_token)
 * hash = HMAC_SHA256(secret_key, data_check_string)
 */
export function verifyTelegramInitData(rawInitData: string): {
  ok: true;
  user: VerifiedTelegramUser;
} | {
  ok: false;
  status: number;
  error: string;
} {
  const botToken = getTelegramBotToken();
  if (!botToken) {
    return {
      ok: false,
      status: 503,
      error: 'TELEGRAM_BOT_TOKEN is not configured on the server. Telegram authentication cannot be verified.',
    };
  }

  if (!rawInitData || typeof rawInitData !== 'string' || rawInitData.length > 8192) {
    return {
      ok: false,
      status: 401,
      error: 'Missing or malformed Telegram initData.',
    };
  }

  const params = new URLSearchParams(rawInitData);
  const hash = params.get('hash');
  if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid Telegram initData signature format.',
    };
  }

  const authDateRaw = params.get('auth_date');
  const authDate = authDateRaw ? Number(authDateRaw) : NaN;
  if (!Number.isFinite(authDate) || authDate <= 0) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid Telegram auth_date.',
    };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (nowSeconds - authDate > INIT_DATA_MAX_AGE_SECONDS || authDate - nowSeconds > 300) {
    return {
      ok: false,
      status: 401,
      error: 'Telegram session expired. Please reopen VYRO inside Telegram.',
    };
  }

  const pairs: string[] = [];
  params.forEach((value, key) => {
    if (key !== 'hash') {
      pairs.push(`${key}=${value}`);
    }
  });
  pairs.sort((a, b) => a.localeCompare(b));
  const dataCheckString = pairs.join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const computedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  const hashBuf = Buffer.from(hash.toLowerCase(), 'utf8');
  const computedBuf = Buffer.from(computedHash.toLowerCase(), 'utf8');
  if (hashBuf.length !== computedBuf.length || !crypto.timingSafeEqual(hashBuf, computedBuf)) {
    return {
      ok: false,
      status: 401,
      error: 'Telegram initData signature verification failed.',
    };
  }

  const userJson = params.get('user');
  if (!userJson) {
    return {
      ok: false,
      status: 401,
      error: 'Telegram user payload is missing from initData.',
    };
  }

  let parsedUser: Record<string, unknown>;
  try {
    parsedUser = JSON.parse(userJson) as Record<string, unknown>;
  } catch {
    return {
      ok: false,
      status: 401,
      error: 'Malformed Telegram user payload.',
    };
  }

  const tgId = parsedUser.id;
  if ((typeof tgId !== 'number' && typeof tgId !== 'string') || !/^\d+$/.test(String(tgId))) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid Telegram user ID.',
    };
  }

  const sanitizeStr = (val: unknown, maxLen: number): string => {
    if (typeof val !== 'string') return '';
    return val.trim().slice(0, maxLen);
  };

  const photoUrl = sanitizeStr(parsedUser.photo_url, 512);
  const safePhotoUrl = photoUrl.startsWith('https://') ? photoUrl : '';

  const startParamRaw = params.get('start_param');
  const startParam = startParamRaw && /^[A-Za-z0-9_-]{1,64}$/.test(startParamRaw) ? startParamRaw : null;

  return {
    ok: true,
    user: {
      id: String(tgId),
      firstName: sanitizeStr(parsedUser.first_name, 100),
      lastName: sanitizeStr(parsedUser.last_name, 100),
      username: sanitizeStr(parsedUser.username, 64),
      photoUrl: safePhotoUrl,
      startParam,
      authDate,
    },
  };
}

export function issueSessionToken(userId: number, telegramId: string): string {
  const payload: SessionClaims = {
    userId,
    telegramId,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionClaims | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const claims = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionClaims;
    if (
      typeof claims.userId !== 'number' ||
      typeof claims.telegramId !== 'string' ||
      typeof claims.exp !== 'number'
    ) {
      return null;
    }
    if (claims.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const claims = verifySessionToken(token);
  if (!claims) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }
  req.auth = claims;
  next();
}

export function requireOwner(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.auth) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const ownerId = getOwnerTelegramId();
  if (!ownerId || req.auth.telegramId !== ownerId) {
    res.status(403).json({ error: 'Forbidden: Owner access only.' });
    return;
  }
  next();
}

/**
 * Calls Telegram Bot API getChatMember to verify channel membership.
 * Bot MUST be an administrator in the target channel.
 */
export async function verifyTelegramChannelMembership(
  channelUsername: string,
  telegramUserId: string
): Promise<{ ok: true; isMember: boolean } | { ok: false; status: number; error: string }> {
  const botToken = getTelegramBotToken();
  if (!botToken) {
    return {
      ok: false,
      status: 503,
      error: 'TELEGRAM_BOT_TOKEN is not configured on the server.',
    };
  }

  const normalizedChatId = channelUsername.startsWith('@') || channelUsername.startsWith('-100')
    ? channelUsername
    : `@${channelUsername}`;

  const url = new URL(`https://api.telegram.org/bot${botToken}/getChatMember`);
  url.searchParams.set('chat_id', normalizedChatId);
  url.searchParams.set('user_id', telegramUserId);

  try {
    const resp = await fetch(url.toString(), { method: 'GET' });
    const data = (await resp.json()) as {
      ok: boolean;
      description?: string;
      result?: { status?: string; is_member?: boolean };
    };

    if (!data.ok || !data.result) {
      return {
        ok: false,
        status: 502,
        error: data.description || 'Telegram Bot API could not verify channel membership. Ensure the bot is an administrator of the channel.',
      };
    }

    const memberStatus = data.result.status;
    const isMember =
      memberStatus === 'creator' ||
      memberStatus === 'administrator' ||
      memberStatus === 'member' ||
      (memberStatus === 'restricted' && data.result.is_member === true);

    return { ok: true, isMember };
  } catch {
    return {
      ok: false,
      status: 502,
      error: 'Failed to reach Telegram Bot API for membership verification.',
    };
  }
}

export async function sendTelegramBotMessage(
  telegramUserId: string,
  text: string
): Promise<{ ok: boolean; error?: string }> {
  const botToken = getTelegramBotToken();
  if (!botToken) {
    return { ok: false, error: 'TELEGRAM_BOT_TOKEN is not configured.' };
  }

  try {
    const resp = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: telegramUserId,
        text,
        disable_web_page_preview: true,
      }),
    });
    const data = (await resp.json()) as { ok: boolean; description?: string };
    if (!data.ok) {
      return { ok: false, error: data.description || 'Telegram sendMessage failed.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error calling Telegram sendMessage.' };
  }
}
