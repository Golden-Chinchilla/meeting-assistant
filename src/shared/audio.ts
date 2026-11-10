import { z } from 'zod';

export const PART_SIZE = 8 * 1024 * 1024;
export const MAX_AUDIO_SIZE = 1024 * 1024 * 1024;
export const formats = {
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', mp4: 'audio/mp4', webm: 'audio/webm',
} as const;
export function audioType(name: string): string | undefined {
  return formats[name.split('.').at(-1)?.toLowerCase() as keyof typeof formats];
}
export const audioInputSchema = z.object({
  name: z.string().trim().min(1).max(180).refine((value) => !!audioType(value)),
  size: z.number().int().min(44).max(MAX_AUDIO_SIZE),
  durationMs: z.number().int().positive().max(24 * 60 * 60 * 1000).nullable(),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
export const receiptSchema = z.object({ etag: z.string().min(1).max(512).regex(/^[\x21-\x7e]+$/) }).strict();
export const uploadSchema = z.object({
  id: z.string().uuid(), name: z.string(), size: z.number(), mime: z.string(),
  durationMs: z.number().nullable(), fingerprint: z.string(),
  state: z.enum(['initializing','uploading','finalizing','ready','aborting','removing']),
  partSize: z.number(), parts: z.array(z.object({ partNumber: z.number(), etag: z.string() })),
});
export const uploadResponseSchema = z.object({ upload: uploadSchema.nullable() });
export const partTargetSchema = z.object({ url: z.string(), direct: z.boolean() });
export type Upload = z.infer<typeof uploadSchema>;
