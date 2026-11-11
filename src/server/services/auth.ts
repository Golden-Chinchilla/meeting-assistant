import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { getCookie, setCookie } from 'hono/cookie';
import { HTTPException } from 'hono/http-exception';
import type { AppEnv } from '../env';

const SESSION_SECONDS = 30 * 24 * 60 * 60;
const COOKIE = 'ma_session';

export function randomToken(bytes: number) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)),
    (byte) => byte.toString(16).padStart(2, '0')).join('');
}
export async function digest(value: string) {
  const buffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
export function writeSessionCookie(c: Context<AppEnv>, token: string, maxAge = SESSION_SECONDS) {
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === 'https:',
    sameSite: 'Strict',
    path: '/',
    maxAge,
  });
}
export async function sessionStatement(c: Context<AppEnv>, userId: string, token: string) {
  return c.env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(await digest(token), userId, Date.now() + SESSION_SECONDS * 1000);
}
export async function revokeCurrentSession(c: Context<AppEnv>) {
  const token = getCookie(c, COOKIE);
  if (token) await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await digest(token)).run();
}
export const requireSession = createMiddleware<AppEnv>(async (c, next) => {
  const token = getCookie(c, COOKIE);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) throw new HTTPException(401);
  const sessionHash = await digest(token);
  const session = await c.env.DB.prepare('SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?')
    .bind(sessionHash, Date.now()).first<{ user_id: string }>();
  if (!session) {
    writeSessionCookie(c, '', 0);
    throw new HTTPException(401);
  }
  c.set('userId', session.user_id);
  c.set('sessionHash', sessionHash);
  await next();
});

// A shared D1 counter works across isolates; only Cloudflare's trusted IP header is used.
export const limitAccessAttempts = createMiddleware<AppEnv>(async (c, next) => {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const window = Math.floor(now / windowMs);
  const bucket = await digest(`${c.req.header('CF-Connecting-IP') ?? 'local'}:${window}`);
  const expiresAt = (window + 1) * windowMs;
  const result = await c.env.DB.prepare(`INSERT INTO auth_rate_limits (bucket_hash, attempts, expires_at)
    VALUES (?, 1, ?) ON CONFLICT(bucket_hash) DO UPDATE SET attempts = attempts + 1
    RETURNING attempts`).bind(bucket, expiresAt).first<{ attempts: number }>();
  // Opportunistic bounded-lifetime cleanup; expires_at is indexed.
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM auth_rate_limits WHERE expires_at <= ?').bind(now),
    c.env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
  ]);
  if (!result || result.attempts > 20) {
    c.header('Retry-After', String(Math.ceil((expiresAt - now) / 1000)));
    throw new HTTPException(429);
  }
  await next();
});
