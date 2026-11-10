import { t, uiLocale } from "../i18n";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useInfiniteQuery, useMutation } from "@tanstack/react-query";
import { z } from "zod";
import {
  type EditableNote,
  type NoteLanguage,
  type NoteContent,
  noteContentSchema,
  noteWriteSchema,
  noteResponseSchema,
  historySchema,
} from "../../shared/notes";
import { ApiError, errorMessage, json } from "../api";
import { Dialog } from "./ui/Dialog";
import { Icon } from "./ui/Icon";

export function NoteControls({
  item,
  language,
  meetingId,
  userId,
  onChanged,
  onExpired,
}: {
  item: EditableNote;
  language: NoteLanguage;
  meetingId: string;
  userId: string;
  onChanged: () => Promise<unknown>;
  onExpired: () => void;
}) {
  const [view, setView] = useState<"edit" | "history" | null>(null);
  const [retryId, setRetryId] = useState(() => crypto.randomUUID());
  const retry = useMutation({
    mutationFn: () =>
      json(
        `/meetings/${meetingId}/notes/${item.id}/retry`,
        noteResponseSchema,
        {
          method: "POST",
          body: JSON.stringify({
            requestId: retryId,
            expectedVersion: item.version,
          }),
        },
      ),
    onSuccess: async () => {
      setRetryId(crypto.randomUUID());
      await onChanged();
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) onExpired();
    },
  });
  useEffect(() => {
    setRetryId(crypto.randomUUID());
    retry.reset();
  }, [item.version]);
  return (
    <div className="note-controls">
      <button className="text-button" onClick={() => setView("edit")}>
        <Icon name="edit" size={13} />
        {t("编辑")}
      </button>
      <button className="text-button" onClick={() => setView("history")}>
        {t("历史")}
      </button>
      {item.origin === "human" && (
        <span className="note-edited">
          {t("人工编辑 · v")}
          {item.version}
        </span>
      )}
      {item.syncStatus === "pending" && (
        <span className="note-sync" role="status">
          {t("已保存 · 正在同步另一语言…")}
        </span>
      )}
      {item.syncStatus === "failed" && (
        <>
          <span className="note-sync failed" role="status">
            {t("修改已保存 · 翻译失败")}
          </span>
          <button
            className="text-button"
            disabled={retry.isPending}
            onClick={() => retry.mutate()}
          >
            {retry.isPending ? t("正在启动…") : t("重试翻译")}
          </button>
        </>
      )}
      {item.syncStatus !== "synced" && language !== item.sourceLanguage && (
        <span className="note-stale">{t("当前译文尚未更新")}</span>
      )}
      {item.errorCode === "LOCAL_AI_DISABLED" && (
        <span>{t("本地付费翻译尚未开启，修改已保存。")}</span>
      )}
      {retry.error && (
        <span className="error" role="alert">
          {errorMessage(retry.error)}
        </span>
      )}
      {view === "edit" && (
        <NoteEditor
          key={language}
          item={item}
          language={language}
          meetingId={meetingId}
          userId={userId}
          onChanged={onChanged}
          onClose={() => setView(null)}
          onExpired={onExpired}
        />
      )}
      {view === "history" && (
        <NoteHistory
          item={item}
          language={language}
          meetingId={meetingId}
          userId={userId}
          onClose={() => setView(null)}
        />
      )}
    </div>
  );
}
const draftSchema = noteWriteSchema.extend({ savedAt: z.string() });
function NoteEditor({
  item,
  language,
  meetingId,
  userId,
  onChanged,
  onClose,
  onExpired,
}: {
  item: EditableNote;
  language: NoteLanguage;
  meetingId: string;
  userId: string;
  onChanged: () => Promise<unknown>;
  onClose: () => void;
  onExpired: () => void;
}) {
  const storageKey = `meeting-note-draft:${userId}:${meetingId}:${item.id}:${language}`;
  const [draft, setDraft] = useState(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      const saved = draftSchema.safeParse(raw ? JSON.parse(raw) : null);
      if (saved.success && saved.data.language === language) return saved.data;
    } catch {
      /* Editing remains available when browser storage is unavailable. */
    }
    return {
      requestId: crypto.randomUUID(),
      expectedVersion: item.version,
      language,
      content: item.content[language],
      savedAt: new Date().toISOString(),
    };
  });
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const field = bodyRef.current;
    if (!field) return;
    const fit = () => {
      field.style.height = "auto";
      field.style.height = `${field.scrollHeight + 2}px`;
    };
    fit();
    let width = field.clientWidth;
    const observer = new ResizeObserver(() => {
      if (width !== field.clientWidth) { width = field.clientWidth; fit(); }
    });
    observer.observe(field);
    return () => observer.disconnect();
  }, [draft.content.text]);
  const [storageError, setStorageError] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [validation, setValidation] = useState("");
  const save = useMutation({
    mutationFn: () =>
      json(`/meetings/${meetingId}/notes/${item.id}`, noteResponseSchema, {
        method: "PATCH",
        body: JSON.stringify(draft),
      }),
    onSuccess: async () => {
      try {
        localStorage.removeItem(storageKey);
      } catch {
        /* Current state already persisted remotely. */
      }
      await onChanged();
      onClose();
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 401) onExpired();
      if (error instanceof ApiError && error.status === 409) {
        setConflict(true);
        await onChanged();
      }
    },
  });
  useEffect(() => {
    if (!dirty) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(draft));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [draft, dirty, storageKey]);
  function update(field: "text" | "owner" | "deadline", value: string) {
    setDirty(true);
    setValidation("");
    save.reset();
    setDraft((d) => ({
      ...d,
      requestId: crypto.randomUUID(),
      content: {
        ...d.content,
        [field]: field === "text" ? value : value || null,
      },
      savedAt: new Date().toISOString(),
    }));
  }
  return (
    <Dialog
      title={language === "zh" ? t("编辑中文纪要") : t("编辑英文纪要")}
      onClose={onClose}
      busy={save.isPending}
    >
      <p className="muted">
        {t(
          "先保存你的修改，再自动同步另一语言。引用仍指向原始发言，人工补充请自行核对。",
        )}
      </p>
      <form
        className="note-edit-form"
        onSubmit={(event) => {
          event.preventDefault();
          const parsed = noteContentSchema.safeParse(draft.content);
          if (!parsed.success) {
            setValidation(t("请填写正文，负责人和期限不能超过 200 字。"));
            return;
          }
          // Normalize before the first submission; keep request IDs stable across ambiguous network retries.
          if (JSON.stringify(parsed.data) !== JSON.stringify(draft.content)) {
            setDraft((d) => ({ ...d, content: parsed.data }));
            setValidation(t("已去除首尾空格，请再次保存。"));
            return;
          }
          setConflict(false);
          try {
            localStorage.setItem(storageKey, JSON.stringify(draft));
          } catch {
            setStorageError(true);
          }
          save.mutate();
        }}
      >
        <label htmlFor="note-body">{t("正文")}</label>
        <textarea
          autoFocus
          id="note-body"
          ref={bodyRef}
          rows={2}
          maxLength={6000}
          required
          value={draft.content.text}
          disabled={save.isPending}
          onChange={(event) => update("text", event.target.value)}
        />
        {item.category !== "summary" && (
          <div className="note-field-pair">
            <label>
              {t("负责人（可留空）")}
              <input
                maxLength={200}
                value={draft.content.owner ?? ""}
                disabled={save.isPending}
                onChange={(event) => update("owner", event.target.value)}
              />
            </label>
            <label>
              {t("期限（可留空）")}
              <input
                maxLength={200}
                value={draft.content.deadline ?? ""}
                disabled={save.isPending}
                onChange={(event) => update("deadline", event.target.value)}
              />
            </label>
          </div>
        )}
        {draft.expectedVersion !== item.version && (
          <p className="note-conflict">
            {t("这条纪要已有新版本。保存前请核对下方最新内容。")}
          </p>
        )}
        {(conflict || draft.expectedVersion !== item.version) && (
          <div className="note-conflict-details">
            <strong>{t("最新内容")}</strong>
            <p>{item.content[language].text}</p>
            {item.content[language].owner && (
              <p>{item.content[language].owner}</p>
            )}
            {item.content[language].deadline && (
              <p>{item.content[language].deadline}</p>
            )}
            <div className="dialog-actions">
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setDirty(true);
                  setDraft((d) => ({
                    ...d,
                    content: item.content[language],
                    expectedVersion: item.version,
                    requestId: crypto.randomUUID(),
                  }));
                  setConflict(false);
                  save.reset();
                }}
              >
                {t("使用最新内容")}
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setDirty(true);
                  setDraft((d) => ({
                    ...d,
                    expectedVersion: item.version,
                    requestId: crypto.randomUUID(),
                  }));
                  setConflict(false);
                  save.reset();
                }}
              >
                {t("保留草稿，基于新版本保存")}
              </button>
            </div>
          </div>
        )}
        {storageError && (
          <p className="error" role="alert">
            {t("浏览器无法暂存草稿。关闭前请复制你的修改。")}
          </p>
        )}
        {validation && (
          <p className="error" role="alert">
            {t(validation)}
          </p>
        )}
        {save.error && (
          <p className="error" role="alert">
            {errorMessage(save.error)}
          </p>
        )}
        <p className="small muted">
          {t("未提交的修改仅暂存于当前浏览器。关闭窗口后可重新打开继续。")}
        </p>
        <div className="dialog-actions">
          <button
            type="button"
            className="secondary"
            disabled={save.isPending}
            onClick={onClose}
          >
            {t("关闭并保留草稿")}
          </button>
          <button
            className="primary"
            disabled={
              save.isPending ||
              (draft.expectedVersion !== item.version &&
                !(
                  save.error instanceof ApiError &&
                  [0, 503].includes(save.error.status)
                ))
            }
          >
            {save.isPending ? t("保存中…") : t("保存并同步")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
function NoteHistory({
  item,
  language,
  meetingId,
  userId,
  onClose,
}: {
  item: EditableNote;
  language: NoteLanguage;
  meetingId: string;
  userId: string;
  onClose: () => void;
}) {
  const history = useInfiniteQuery({
    queryKey: ["note-history", userId, meetingId, item.id, item.version],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      json(
        `/meetings/${meetingId}/notes/${item.id}/history${pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : ""}`,
        historySchema,
        { signal },
      ),
    getNextPageParam: (page) => page.next ?? undefined,
    retry: false,
  });
  return (
    <Dialog title={t("编辑历史")} onClose={onClose}>
      <p className="muted">
        {t(
          "保留原始纪要、人工保存和翻译记录，按当次操作语言展示；可展开另一语言快照。",
        )}
      </p>
      {history.isPending && <p role="status">{t("加载中…")}</p>}
      {history.error && (
        <p className="error" role="alert">
          {errorMessage(history.error)}
          <button
            className="text-button"
            onClick={() => void history.refetch()}
          >
            {t("重试")}
          </button>
        </p>
      )}
      <ol className="note-history">
        {history.data?.pages
          .flatMap((p) => p.revisions)
          .map((revision) => {
            const shown = revision.language ?? language;
            const other = shown === "zh" ? "en" : "zh";
            return (
              <li key={revision.id}>
                <div className="revision-meta">
                  <strong>
                    {revision.event === "generated"
                      ? t("AI 原始结果")
                      : revision.event === "edit"
                        ? t("人工保存")
                        : revision.event === "retry"
                          ? t("重试翻译")
                          : t("翻译同步")}{" "}
                    · {shown === "zh" ? "中文" : "English"} · v
                    {revision.version}
                  </strong>
                  <time dateTime={revision.createdAt}>
                    {new Date(revision.createdAt).toLocaleString(uiLocale())}
                  </time>
                </div>
                <RevisionContent
                  content={revision.content[shown]}
                  language={shown}
                />
                <details className="revision-other-language">
                  <summary>
                    {t("另一语言快照")} · {other === "zh" ? "中文" : "English"}
                  </summary>
                  <RevisionContent
                    content={revision.content[other]}
                    language={other}
                  />
                </details>
              </li>
            );
          })}
      </ol>
      {history.hasNextPage && (
        <button
          className="secondary"
          disabled={history.isFetchingNextPage}
          onClick={() => void history.fetchNextPage()}
        >
          {t("加载更早版本")}
        </button>
      )}
    </Dialog>
  );
}

function RevisionContent({
  content,
  language,
}: {
  content: NoteContent;
  language: NoteLanguage;
}) {
  return (
    <div lang={language === "zh" ? "zh-CN" : "en"}>
      <p>{content.text}</p>
      {content.owner && (
        <p>
          {t("负责人")}: {content.owner}
        </p>
      )}
      {content.deadline && (
        <p>
          {t("期限")}: {content.deadline}
        </p>
      )}
    </div>
  );
}
