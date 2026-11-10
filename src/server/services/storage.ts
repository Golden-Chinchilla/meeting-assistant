import { AwsClient } from 'aws4fetch';
import type { Env } from '../env';

export async function presignPart(env: Env, key: string, uploadId: string, part: number, size: number) {
  if (!env.R2_ACCOUNT_ID || !env.R2_BUCKET_NAME || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY) {
    throw new Error('R2 signing configuration unavailable');
  }
  const client = new AwsClient({
    service: 's3', region: 'auto',
    accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY,
  });
  const path = [env.R2_BUCKET_NAME, ...key.split('/')].map(encodeURIComponent).join('/');
  const url = new URL(`https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${path}`);
  url.searchParams.set('uploadId', uploadId);
  url.searchParams.set('partNumber', String(part));
  url.searchParams.set('X-Amz-Expires', '900');
  const signed = await client.sign(url.toString(), {
    method: 'PUT', headers: { 'Content-Length': String(size) },
    aws: { signQuery: true, allHeaders: true },
  });
  return signed.url;
}
