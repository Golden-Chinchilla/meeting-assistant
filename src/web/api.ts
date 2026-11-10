import { t, uiLocale } from "./i18n";
import { z } from "zod";
import {
  errorSchema,
  meetingListSchema,
  meetingResponseSchema,
  newAccessSchema,
  sessionSchema,
} from "../shared/schemas";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}
export async function request(path: string, init?: RequestInit) {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...init,
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "Accept-Language": uiLocale(),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiError(0, t("网络连接失败，请检查网络后重试。"));
  }
  if (!response.ok) {
    const parsed = errorSchema.safeParse(
      await response.json().catch(() => null),
    );
    throw new ApiError(
      response.status,
      parsed.success ? parsed.data.error.message : t("请求失败，请稍后重试。"),
      parsed.success ? parsed.data.error.code : undefined,
    );
  }
  return response;
}
export async function json<T>(
  path: string,
  schema: z.ZodType<T>,
  init?: RequestInit,
) {
  const response = await request(path, init);
  return schema.parse(await response.json());
}
export const api = {
  async session(signal?: AbortSignal) {
    try {
      return await json("/access/session", sessionSchema, { signal });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  },
  createAccess: () =>
    json("/access/codes", newAccessSchema, { method: "POST", body: "{}" }),
  enter: (code: string) =>
    json("/access/session", sessionSchema, {
      method: "POST",
      body: JSON.stringify({ code }),
    }),
  leave: () => request("/access/session", { method: "DELETE" }),
  list: (cursor: string | null, signal?: AbortSignal) =>
    json(
      `/meetings${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
      meetingListSchema,
      { signal },
    ),
  detail: (id: string, signal?: AbortSignal) =>
    json(`/meetings/${encodeURIComponent(id)}`, meetingResponseSchema, {
      signal,
    }),
  create: (title: string) =>
    json("/meetings", meetingResponseSchema, {
      method: "POST",
      body: JSON.stringify({ title }),
    }),
  rename: (id: string, title: string) =>
    json(`/meetings/${encodeURIComponent(id)}`, meetingResponseSchema, {
      method: "PATCH",
      body: JSON.stringify({ title }),
    }),
  remove: (id: string) =>
    request(`/meetings/${encodeURIComponent(id)}`, { method: "DELETE" }),
};
export function errorMessage(error: unknown) {
  return error instanceof ApiError
    ? t(error.message)
    : t("暂时无法完成操作，请稍后重试。");
}
