import { z } from 'zod';

export const liveClientSchema = z.object({ clientId: z.string().uuid() });
export const liveQuestionSchema = z.object({
  requestId: z.string().uuid(),
  question: z.string().trim().min(1).max(1200),
});
export const liveAnswerSchema = z.object({
  id: z.string(), sessionId: z.string(), question: z.string(), answer: z.string().nullable(),
  language: z.enum(['zh', 'en']).nullable(),
  status: z.enum(['pending', 'completed', 'failed']),
});
export type LiveAnswer = z.infer<typeof liveAnswerSchema>;
export const liveStateSchema = z.object({
  enabled: z.boolean(),
  session: z.object({ id: z.string(), active: z.boolean() }).nullable(),
  turns: z.array(z.object({ id: z.string(), text: z.string() })),
  answers: z.array(liveAnswerSchema),
});

// Wake only at the start of a finalized turn. Never trigger on a partial.
export function wakeQuestion(text: string): string | null {
  const match = text.trim().match(/^(?:你好[，,\s]*(?:会议助手|小[会慧惠])|小[会慧惠][，,\s]*小[会慧惠]|hey[ ,]+meeting)(?:[，,。.!！:：\s]+|$)(.*)$/iu);
  return match ? match[1]!.trim() : null;
}
