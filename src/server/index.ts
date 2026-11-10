import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import type { AppEnv } from './env';
import { accessRoutes } from './routes/access';
import { meetingRoutes } from './routes/meetings';

const app = new Hono<AppEnv>();
const messages: Record<number, [string, string]> = {
  400: ['INVALID_INPUT', '输入格式不正确，请检查后重试。'],
  401: ['UNAUTHORIZED', '访问码无效或会话已过期，请重新输入访问码。'],
  403: ['FORBIDDEN', '请求来源不受信任，请从应用页面操作。'],
  404: ['NOT_FOUND', '会议或接口不存在。'],
  409: ['CONFLICT', '当前仅支持删除尚未上传录音的会议草稿。'],
  413: ['TOO_LARGE', '请求内容过大。'],
  429: ['RATE_LIMITED', '操作过于频繁，请稍后重试。'],
};
app.use('/api/*', async (c, next) => {
  c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'no-referrer');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
    if (c.req.header('Origin') !== new URL(c.req.url).origin) throw new HTTPException(403);
  }
  await next();
});
app.use('/api/*', bodyLimit({ maxSize: 16 * 1024, onError: () => { throw new HTTPException(413); } }));
app.get('/api/health', (c) => c.json({ status: 'ok', service: 'meeting-assistant', stage: 'identity-and-history' } as const));
app.route('/api/access', accessRoutes);
app.route('/api/meetings', meetingRoutes);
app.notFound(() => { throw new HTTPException(404); });
app.onError((error, c) => {
  const status = error instanceof HTTPException ? error.status : 500;
  const [code, message] = messages[status] ?? ['INTERNAL_ERROR', '服务暂时不可用，请稍后重试。'];
  // Do not log exception bodies, which could contain credentials or meeting data.
  return c.json({ error: { code, message } }, status);
});
export default app;
