import { z } from "zod";
import { editableNoteSchema } from "./notes";
export const bilingualSchema = z.object({
  zh: z.string().min(1),
  en: z.string().min(1),
});
const itemSchema = z.object({
  text: bilingualSchema,
  evidence: z.array(z.number().int().nonnegative()).min(1).max(12),
  owner: bilingualSchema.nullable(),
  deadline: bilingualSchema.nullable(),
});
export const notesSchema = z.object({
  summary: bilingualSchema,
  topics: z.array(itemSchema).max(20),
  decisions: z.array(itemSchema).max(20),
  actions: z.array(itemSchema).max(30),
  openQuestions: z.array(itemSchema).max(20),
});
export const segmentSchema = z.object({
  id: z.number().int(),
  speaker: z.string(),
  start: z.number(),
  end: z.number(),
  text: z.string(),
  rawText: z.string().optional(),
});
export const transcriptSchema = z.object({
  segments: z.array(segmentSchema),
  durationSeconds: z.number(),
  language: z.string(),
  model: z.string(),
});
export const processInputSchema = z.object({
  speakersExpected: z.number().int().min(1).max(30).nullable().optional(),
});
export const processingSchema = z.object({
  status: z.enum([
    "draft",
    "uploading",
    "queued",
    "transcribing",
    "generating",
    "completed",
    "failed",
  ]),
  errorCode: z.string().nullable(),
  startedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  speakersExpected: z.number().int().nullable().default(null),
  editableNotes: z.array(editableNoteSchema).default([]),
  hasTranscript: z.boolean(),
  notes: notesSchema.nullable(),
});
export const transcriptPageSchema = z.object({
  segments: z.array(segmentSchema),
  total: z.number(),
  next: z.number().nullable(),
  durationSeconds: z.number(),
  language: z.string(),
  model: z.string(),
});
export type Notes = z.infer<typeof notesSchema>;
export type Transcript = z.infer<typeof transcriptSchema>;
