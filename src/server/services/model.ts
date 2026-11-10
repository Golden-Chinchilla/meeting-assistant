import { createGateway } from "ai";
import type { Env } from "../env";
export const modelName = (env: Env) =>
  env.AI_GATEWAY_MODEL ?? "openai/gpt-5.4-mini";
export function languageModel(env: Env) {
  if (!env.AI_GATEWAY_API_KEY) throw new Error("CONFIG");
  return createGateway({ apiKey: env.AI_GATEWAY_API_KEY })(modelName(env));
}
