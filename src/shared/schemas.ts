import { z } from 'zod';

export const meetingStatusSchema = z.enum([
  'draft', 'uploading', 'queued', 'transcribing', 'generating', 'completed', 'failed',
]);
export const languageSchema = z.enum(['zh', 'en']);
export const healthSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('meeting-assistant'),
  stage: z.literal('audio-input'),
});
export const accessCodeSchema = z.string().max(80)
  .transform((value) => value.replace(/[\s-]/g, '').toLowerCase())
  .pipe(z.string().regex(/^[a-f0-9]{32}$/));
export const enterCodeSchema = z.object({ code: accessCodeSchema }).strict();
export const meetingInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
}).strict();
export const meetingSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  status: meetingStatusSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
  audio: z.object({ name: z.string(), mime: z.string(), size: z.number(), durationMs: z.number().nullable() }).nullable(),
});
export const sessionSchema = z.object({ user: z.object({ id: z.string().uuid() }) });
export const newAccessSchema = sessionSchema.extend({ accessCode: z.string() });
export const meetingResponseSchema = z.object({ meeting: meetingSchema });
export const meetingListSchema = z.object({
  meetings: z.array(meetingSchema),
  nextCursor: z.string().nullable(),
});
export const errorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});
export type MeetingStatus = z.infer<typeof meetingStatusSchema>;
export type Language = z.infer<typeof languageSchema>;
export type Meeting = z.infer<typeof meetingSchema>;
export type Session = z.infer<typeof sessionSchema>;
