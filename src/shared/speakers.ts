import { z } from "zod";
export const speakerNamesSchema = z.object({
  overrides: z.array(z.object({
    segmentId: z.number().int().nonnegative(), name: z.string().nullable(), version: z.number().int().nonnegative(),
  })).default([]),
  speakers: z.array(z.object({
    speaker: z.string(), name: z.string().nullable(), version: z.number().int().nonnegative(),
  })),
});
export const speakerNameInputSchema = z.object({
  name: z.string().trim().max(80).transform(value => value || null),
  expectedVersion: z.number().int().nonnegative(),
}).strict();
export type SpeakerName = z.infer<typeof speakerNamesSchema>["speakers"][number];

export type SegmentSpeakerName = z.infer<typeof speakerNamesSchema>["overrides"][number];
