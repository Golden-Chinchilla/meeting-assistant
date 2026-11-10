import { z } from "zod";
export const speakerNamesSchema = z.object({
  speakers: z.array(z.object({
    speaker: z.string(), name: z.string().nullable(), version: z.number().int().nonnegative(),
  })),
});
export const speakerNameInputSchema = z.object({
  name: z.string().trim().max(80).transform(value => value || null),
  expectedVersion: z.number().int().nonnegative(),
}).strict();
export type SpeakerName = z.infer<typeof speakerNamesSchema>["speakers"][number];
