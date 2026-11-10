import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { enterCodeSchema } from '../../shared/schemas';
import type { AppEnv } from '../env';
import {
  digest, limitAccessAttempts, randomToken, requireSession,
  revokeCurrentSession, sessionStatement, writeSessionCookie,
} from '../services/auth';

export const accessRoutes = new Hono<AppEnv>();
accessRoutes.post('/codes', limitAccessAttempts, async (c) => {
  const userId = crypto.randomUUID();
  const code = randomToken(16);
  const token = randomToken(32);
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO users (id, access_code_hash, created_at) VALUES (?, ?, ?)')
      .bind(userId, await digest(code), new Date().toISOString()),
    await sessionStatement(c, userId, token),
  ]);
  await revokeCurrentSession(c);
  writeSessionCookie(c, token);
  return c.json({ user: { id: userId }, accessCode: code.match(/.{8}/g)!.join('-') }, 201);
});
accessRoutes.post('/session', limitAccessAttempts, async (c) => {
  const body = enterCodeSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) throw new HTTPException(400);
  const user = await c.env.DB.prepare('SELECT id FROM users WHERE access_code_hash = ?')
    .bind(await digest(body.data.code)).first<{ id: string }>();
  if (!user) throw new HTTPException(401);
  const token = randomToken(32);
  await (await sessionStatement(c, user.id, token)).run();
  await revokeCurrentSession(c);
  writeSessionCookie(c, token);
  return c.json({ user });
});
accessRoutes.get('/session', requireSession, (c) => c.json({ user: { id: c.get('userId') } }));
accessRoutes.delete('/session', async (c) => {
  await revokeCurrentSession(c);
  writeSessionCookie(c, '', 0);
  return c.body(null, 204);
});
