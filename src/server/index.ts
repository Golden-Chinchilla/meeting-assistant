import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import type { AppEnv } from './env';
import { accessRoutes } from './routes/access';
import { PART_SIZE } from '../shared/audio';
import { meetingRoutes } from './routes/meetings';

const app = new Hono<AppEnv>();
const messages: Record<number, [string, string]> = {
  400: ['INVALID_INPUT', '输入格式不正确，请检查后重试。'],
  401: ['UNAUTHORIZED', '访问码无效或会话已过期，请重新输入访问码。'],
  403: ['FORBIDDEN', '请求来源不受信任，请从应用页面操作。'],
  404: ['NOT_FOUND', '会议或接口不存在。'],
  409: ['CONFLICT', '当前仅支持删除尚未上传录音的会议草稿。'],
  413: ['TOO_LARGE', '请求内容过大。'],
  415: ['INVALID_AUDIO', '音频内容或格式不受支持。'],
  503: ['TEMPORARILY_UNAVAILABLE', '服务暂时不可用，请稍后重试。'],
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
app.use('/api/*', async (c, next) => {
  const isPart = c.req.method === 'PUT' && /^\/api\/meetings\/[^/]+\/uploads\/[^/]+\/parts\/\d+$/.test(c.req.path);
  return bodyLimit({ maxSize: isPart ? PART_SIZE : c.req.method === 'PATCH' && /\/notes\//.test(c.req.path) ? 32 * 1024 : 16 * 1024, onError: () => { throw new HTTPException(413); } })(c, next);
});
app.get('/api/health', (c) => c.json({ status: 'ok', service: 'meeting-assistant', stage: 'audio-input' } as const));
app.route('/api/access', accessRoutes);
app.route('/api/meetings', meetingRoutes);
app.notFound(() => { throw new HTTPException(404); });
app.onError((error, c) => {
  const status = error instanceof HTTPException ? error.status : 500;
  const [code, message] = messages[status] ?? ['INTERNAL_ERROR', '服务暂时不可用，请稍后重试。'];
  const en = /^en\b/i.test(c.req.header('Accept-Language') ?? '');
  const english: Record<number, string> = {
    400: 'Invalid input. Check your entries and retry.', 401: 'Invalid access code or expired session. Enter your code again.',
    403: 'Untrusted request origin. Use the application page.', 404: 'Meeting or endpoint not found.',
    409: 'The data or operation has changed. Refresh and review before retrying.', 413: 'Request is too large.',
    415: 'Unsupported audio content or format.', 429: 'Too many requests. Please retry later.',
    503: 'Service temporarily unavailable. Please retry later.',
  };
  const details: Record<string, string> = {
    '这条纪要已有新版本。你的草稿已保留，请先核对最新内容。': 'This note has a newer version. Your draft is kept. Review the latest content.',
    '修改已保存，后台任务启动结果待确认。请重新提交相同内容以恢复任务。': 'Edit saved, but task startup is unconfirmed. Submit the same content again to recover.',
    '上一项翻译任务尚未结束，请稍后重试。': 'The previous translation is still running. Please retry later.',
  };
  const detail = error instanceof HTTPException && /[\u4e00-\u9fff]/.test(error.message) ? error.message : message;
  // Do not log exception bodies, which could contain credentials or meeting data.
  return c.json({ error: { code, message: en ? details[detail] ?? english[status] ?? 'Service temporarily unavailable. Please retry later.' : detail } }, status);
});
export default app;

export { MeetingProcessingWorkflow } from './workflows/processing';

export { NoteTranslationWorkflow } from './workflows/note-translation';
