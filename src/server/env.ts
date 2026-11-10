export interface Env {
  APP_ENV?: string;
  R2_ACCOUNT_ID?: string;
  R2_BUCKET_NAME?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  DB: D1Database;
  RECORDINGS: R2Bucket;
}
export type AppEnv = {
  Bindings: Env;
  Variables: { userId: string };
};
