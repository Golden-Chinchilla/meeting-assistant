import { z } from "zod";
import type { Env } from "../env";
import { readableSegment } from "./transcript-text";
import { transcriptSchema } from "../../shared/processing";
const responseSchema = z.object({
  id: z.string(),
  status: z.enum(["queued", "processing", "completed", "error"]),
  audio_duration: z.number().nullish(),
  language_code: z.string().nullish(),
  speech_model_used: z.string().nullish(),
  utterances: z
    .array(
      z.object({
        speaker: z.string().nullable(),
        start: z.number(),
        end: z.number(),
        text: z.string(),
      }),
    )
    .nullish(),
});
export async function assembly(
  env: Env,
  jobId?: string,
  audioUrl?: string,
  speakersExpected?: number | null,
) {
  if (!env.ASSEMBLYAI_API_KEY) throw new Error("CONFIG");
  const response = await fetch(
    `https://api.assemblyai.com/v2/transcript${jobId ? `/${encodeURIComponent(jobId)}` : ""}`,
    {
      method: jobId ? "GET" : "POST",
      headers: {
        authorization: env.ASSEMBLYAI_API_KEY,
        "Content-Type": "application/json",
      },
      body: jobId
        ? undefined
        : JSON.stringify({
            audio_url: audioUrl,
            speech_models: [
              env.ASSEMBLYAI_SPEECH_MODEL ?? "universal-3-5-pro",
              "universal-2",
            ],
            language_detection: true,
            speaker_labels: true,
            ...(speakersExpected
              ? { speakers_expected: speakersExpected }
              : {}),
          }),
      signal: AbortSignal.timeout(60_000),
    },
  );
  if (!response.ok)
    throw new Error(
      jobId ? "TRANSCRIPTION_UNAVAILABLE" : "SUBMISSION_UNCERTAIN",
    );
  return responseSchema.parse(await response.json());
}
export function normalize(result: z.infer<typeof responseSchema>) {
  return transcriptSchema.parse({
    segments: (result.utterances ?? [])
      .filter((u) => u.text.trim())
      .map((u, id) =>
        readableSegment({
          id,
          speaker: u.speaker ?? "?",
          start: u.start,
          end: u.end,
          text: u.text,
        }),
      ),
    durationSeconds: result.audio_duration ?? 0,
    language: result.language_code ?? "unknown",
    model: result.speech_model_used ?? "unknown",
  });
}

// Explicit local paid acceptance: stream private local R2 audio to the provider.
// Provider upload URLs are not public playback URLs and never go to the browser.
export async function uploadLocalAudio(
  env: Env,
  body: ReadableStream,
  size: number,
) {
  if (env.APP_ENV === "production" || env.ALLOW_LOCAL_PROCESSING !== "true")
    throw new Error("LOCAL_PROCESSING_DISABLED");
  if (!env.ASSEMBLYAI_API_KEY || size > 64 * 1024 * 1024)
    throw new Error("LOCAL_UPLOAD_FAILED");
  const response = await fetch("https://api.assemblyai.com/v2/upload", {
    method: "POST",
    headers: {
      authorization: env.ASSEMBLYAI_API_KEY,
      "Content-Type": "application/octet-stream",
      "Content-Length": String(size),
    },
    body,
    signal: AbortSignal.timeout(90_000),
  });
  if (!response.ok) throw new Error("LOCAL_UPLOAD_FAILED");
  return z
    .object({
      upload_url: z
        .string()
        .url()
        .refine((value) => new URL(value).protocol === "https:"),
    })
    .parse(await response.json()).upload_url;
}
