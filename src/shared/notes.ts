import { z } from "zod";
export const noteLanguageSchema = z.enum(["zh", "en"]);
export const noteContentSchema = z.object({
  text: z.string().trim().min(1).max(6000),
  owner: z.string().trim().min(1).max(200).nullable(),
  deadline: z.string().trim().min(1).max(200).nullable(),
});
// Generated summaries may be longer than the human editor limit; reads preserve them.
export const storedContentSchema = z.object({
  text: z.string(),
  owner: z.string().nullable(),
  deadline: z.string().nullable(),
});
export const pairedContentSchema = z.object({
  zh: storedContentSchema,
  en: storedContentSchema,
});
export const editableNoteSchema = z.object({
  id: z.string(),
  category: z.enum([
    "summary",
    "topics",
    "decisions",
    "actions",
    "openQuestions",
  ]),
  position: z.number().int(),
  content: pairedContentSchema,
  evidence: z.array(z.number().int()),
  version: z.number().int(),
  origin: z.enum(["ai", "human"]),
  sourceLanguage: noteLanguageSchema.nullable(),
  syncStatus: z.enum(["synced", "pending", "failed"]),
  errorCode: z.string().nullable(),
  updatedAt: z.string(),
});
export const noteWriteSchema = z.object({
  requestId: z.string().uuid(),
  expectedVersion: z.number().int().nonnegative(),
  language: noteLanguageSchema,
  content: noteContentSchema,
});
export const noteRetrySchema = z.object({
  requestId: z.string().uuid(),
  expectedVersion: z.number().int().nonnegative(),
});
export const noteResponseSchema = z.object({ item: editableNoteSchema });
export const revisionSchema = z.object({
  id: z.string(),
  version: z.number(),
  event: z.string(),
  language: noteLanguageSchema.nullable(),
  content: pairedContentSchema,
  createdAt: z.string(),
});
export const historySchema = z.object({
  revisions: z.array(revisionSchema),
  next: z.string().nullable(),
});
export type NoteContent = z.infer<typeof noteContentSchema>;
export type EditableNote = z.infer<typeof editableNoteSchema>;
export type NoteWrite = z.infer<typeof noteWriteSchema>;
export type NoteLanguage = z.infer<typeof noteLanguageSchema>;
