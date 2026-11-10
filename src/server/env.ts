export interface Env {
  APP_ENV?: string;
  ALLOW_LOCAL_TRANSLATION?: string;
  ALLOW_LOCAL_PROCESSING?: string;
  NOTE_TRANSLATION: Workflow<{ jobId: string }>;
  R2_ACCOUNT_ID?: string;
  R2_BUCKET_NAME?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  AI_GATEWAY_API_KEY?: string;
  AI_GATEWAY_MODEL?: string;
  ASSEMBLYAI_API_KEY?: string;
  ASSEMBLYAI_SPEECH_MODEL?: string;
  MEETING_PROCESSING: Workflow<{ meetingId: string }>;
  DB: D1Database;
  RECORDINGS: R2Bucket;
}
export type AppEnv = {
  Bindings: Env;
  Variables: { userId: string };
};
