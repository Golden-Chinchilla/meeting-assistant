export interface Env {
  DB: D1Database;
  RECORDINGS: R2Bucket;
}
export type AppEnv = {
  Bindings: Env;
  Variables: { userId: string };
};
