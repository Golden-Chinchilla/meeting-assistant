import { LanguageSwitch } from "./ui/LanguageSwitch";
import { t, uiLocale } from "../i18n";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type SubmitEvent,
} from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { Meeting, MeetingStatus } from "../../shared/schemas";
import { api, ApiError, errorMessage } from "../api";
import { AudioPanel } from "./AudioPanel";
import { ProcessingPanel } from "./ProcessingPanel";
import { AudioPlayer, playbackTime } from "./AudioPlayer";
import { Dialog } from "./ui/Dialog";
import { Icon } from "./ui/Icon";
import { SidebarResizer } from "./ui/SidebarResizer";
const statuses: Record<MeetingStatus, string> = {
  draft: "草稿",
  uploading: "上传中",
  queued: "待转写",
  transcribing: "转写中",
  generating: "生成纪要中",
  completed: "已完成",
  failed: "处理失败",
};
const date = (value: string) =>
  new Intl.DateTimeFormat(uiLocale(), {
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
export function StatusLabel({ status, iconOnly = false, uploadProgress }: {
  status: MeetingStatus;
  iconOnly?: boolean;
  uploadProgress?: number | null;
}) {
  const progress = uploadProgress != null && Number.isFinite(uploadProgress)
    ? Math.max(0, Math.min(1, uploadProgress)) : null;
  const current = progress !== null ? "uploading" : status;
  const label = `${t(statuses[current])}${progress !== null ? ` ${Math.round(progress * 100)}%` : ""}`;
  const loading = ["transcribing", "generating"].includes(current);
  const name = current === "draft" ? "file" : current === "queued" ? "clock"
    : current === "completed" ? "checkCircle" : current === "failed" ? "alertCircle"
    : current === "uploading" ? "upload" : "loader";
  return (
    <span className={`status-label status-${current}${iconOnly ? " status-icon-only" : ""}`} title={label}>
      {progress !== null ? (
        <span className="status-progress" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
            <circle className="status-progress-track" cx="12" cy="12" r="10" strokeWidth="2" />
            <circle cx="12" cy="12" r="10" pathLength="100" stroke="currentColor" strokeWidth="2"
              strokeDasharray={`${progress * 100} 100`} transform="rotate(-90 12 12)" />
          </svg>
          <Icon name="upload" size={9} />
        </span>
      ) : <span className={loading ? "status-spinner" : "status-icon"}><Icon name={name} size={14} /></span>}
      <span className="status-text">{label}</span>
    </span>
  );
}
function groupDate(value: string) {
  const day = new Date(value);
  const today = new Date();
  day.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  if (day.getTime() === today.getTime()) return t("今天");
  today.setDate(today.getDate() - 1);
  return day.getTime() === today.getTime() ? t("昨天") : t("更早");
}
export function MeetingDashboard({
  userId,
  onLeave,
}: {
  userId: string;
  onLeave: () => void;
}) {
  const client = useQueryClient();
  const dashboardRef = useRef<HTMLElement>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [dialog, setDialog] = useState<"create" | "access" | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [uploadState, setUploadState] = useState<{ id: string; progress: number } | null>(null);
  const uploadChanged = useCallback((id: string, progress: number | null) => {
    setUploadState((previous) => progress === null
      ? previous?.id === id ? null : previous
      : { id, progress });
  }, []);
  const sidebarCloseRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 760px)");
    const update = () => {
      if (!media.matches) setSidebarOpen(false);
    };
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (!sidebarOpen) return;
    sidebarCloseRef.current?.focus();
    return () => menuRef.current?.focus();
  }, [sidebarOpen]);
  const queryKey = ["meetings", userId];
  const history = useInfiniteQuery({
    queryKey,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => api.list(pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: false,
  });
  useEffect(() => {
    if (history.error instanceof ApiError && history.error.status === 401)
      onLeave();
  }, [history.error, onLeave]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (!sidebarOpen) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]"))
        setSidebarOpen(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [sidebarOpen]);
  function failure(error: unknown) {
    if (error instanceof ApiError && error.status === 401) onLeave();
    else setActionError(errorMessage(error));
  }
  const create = useMutation({
    mutationFn: api.create,
    onSuccess: async ({ meeting }) => {
      setTitle("");
      setSelectedId(meeting.id);
      setDialog(null);
      setSidebarOpen(false);
      setNotice(t("会议已创建。"));
      await client.invalidateQueries({ queryKey });
    },
    onError: failure,
  });
  const leave = useMutation({
    mutationFn: api.leave,
    onSuccess: onLeave,
    onError: failure,
  });
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setActionError("");
    create.mutate(title.trim());
  }
  const meetings = history.data?.pages.flatMap((page) => page.meetings) ?? [];
  const activeId = selectedId ?? meetings[0]?.id;
  const groups = [t("今天"), t("昨天"), t("更早")]
    .map((label) => ({
      label,
      meetings: meetings.filter((m) => groupDate(m.createdAt) === label),
    }))
    .filter((group) => group.meetings.length);
  const changed = useCallback(
    async (message: string) => {
      setNotice(message);
      await client.invalidateQueries({ queryKey: ["meetings", userId] });
    },
    [client, userId],
  );
  return (
    <main className="dashboard" ref={dashboardRef}>
      <SidebarResizer container={dashboardRef} />
      {sidebarOpen && (
        <button
          className="sidebar-scrim"
          aria-label={t("关闭会议列表")}
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside
        className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}
        aria-label={t("会议导航")}
        id="meeting-sidebar"
        role={sidebarOpen ? "dialog" : undefined}
        aria-modal={sidebarOpen || undefined}
        onKeyDown={(event) => {
          if (!sidebarOpen || event.key !== "Tab") return;
          const buttons =
            event.currentTarget.querySelectorAll<HTMLButtonElement>(
              "button:not(:disabled)",
            );
          const first = buttons[0],
            last = buttons[buttons.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }}
      >
        <LanguageSwitch />
        <div className="sidebar-brand">
          <Icon name="wave" size={27} />
          <span>Meeting Assistant</span>
          <button
            className="icon-button mobile-only"
            ref={sidebarCloseRef}
            aria-label={t("收起会议列表")}
            onClick={() => setSidebarOpen(false)}
          >
            <Icon name="close" />
          </button>
        </div>
        <button
          className="primary new-meeting"
          onClick={() => {
            setActionError("");
            setDialog("create");
          }}
        >
          <Icon name="plus" />
          {t("新建会议")}
        </button>
        <div className="sidebar-section-title">
          <h2>{t("会议记录")}</h2>
          <button
            className="icon-button"
            aria-label={t("刷新会议历史")}
            disabled={history.isFetching}
            onClick={() => void history.refetch()}
          >
            <Icon name="refresh" size={15} />
          </button>
        </div>
        <nav className="history-scroll" aria-label={t("我的会议")}>
          {history.isPending && (
            <p className="sidebar-hint" role="status">
              {t("正在读取会议…")}
            </p>
          )}
          {history.error && (
            <p className="error" role="alert">
              {errorMessage(history.error)}{" "}
              <button
                className="text-button"
                onClick={() => void history.refetch()}
              >
                {t("重试")}
              </button>
            </p>
          )}
          {!history.isPending && !history.error && !meetings.length && (
            <p className="sidebar-hint">
              {t("还没有会议。新建一场会议，上传或录制音频。")}
            </p>
          )}
          {groups.map((group) => (
            <section className="history-group" key={group.label}>
              <h3>{group.label}</h3>
              <ul>
                {group.meetings.map((meeting) => (
                  <li key={meeting.id}>
                    <button
                      className={`meeting-row ${activeId === meeting.id ? "selected" : ""}`}
                      title={meeting.title}
                      aria-current={
                        activeId === meeting.id ? "page" : undefined
                      }
                      onClick={() => {
                        setSelectedId(meeting.id);
                        setSidebarOpen(false);
                      }}
                    >
                      <span className="row-title">{meeting.title}</span>
                      <span className="row-meta">
                        {meeting.audio?.durationMs ? (
                          <span>
                            {playbackTime(meeting.audio.durationMs / 1000)}
                          </span>
                        ) : (
                          <span>
                            {new Date(meeting.createdAt).toLocaleTimeString(
                              uiLocale(),
                              { hour: "2-digit", minute: "2-digit" },
                            )}
                          </span>
                        )}
                        <StatusLabel status={meeting.status} iconOnly
                          uploadProgress={uploadState?.id === meeting.id ? uploadState.progress : null} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {history.hasNextPage && (
            <button
              className="text-button load-history"
              disabled={history.isFetchingNextPage}
              onClick={() => void history.fetchNextPage()}
            >
              {history.isFetchingNextPage ? t("加载中…") : t("加载更早的会议")}
            </button>
          )}
        </nav>
        <div className="sidebar-footer">
          <button className="quiet" onClick={() => setDialog("access")}>
            <Icon name="key" />
            {t("访问码说明")}
          </button>
          <button
            className="quiet"
            disabled={leave.isPending}
            onClick={() => leave.mutate()}
          >
            <Icon name="exit" />
            {leave.isPending ? t("正在退出…") : t("退出空间")}
          </button>
        </div>
      </aside>
      <div className="meeting-workspace" inert={sidebarOpen || undefined}>
        <div className="mobile-toolbar">
          <button
            className="icon-button"
            ref={menuRef}
            aria-label={t("打开会议列表")}
            aria-expanded={sidebarOpen}
            aria-controls="meeting-sidebar"
            onClick={() => setSidebarOpen(true)}
          >
            <Icon name="menu" />
          </button>
          <span>Meeting Assistant</span>
          <button
            className="icon-button"
            aria-label={t("新建会议")}
            onClick={() => setDialog("create")}
          >
            <Icon name="plus" />
          </button>
        </div>
        {actionError && dialog !== "create" && (
          <p className="workspace-error error" role="alert">
            {t(actionError)}
          </p>
        )}
        {activeId ? (
          <MeetingDetail
            key={activeId}
            id={activeId}
            userId={userId}
            uploadProgress={uploadState?.id === activeId ? uploadState.progress : null}
            onUploadProgress={uploadChanged}
            onExpired={onLeave}
            onChanged={changed}
            onDeleted={() => setSelectedId(null)}
          />
        ) : (
          <div className="workspace-empty">
            <Icon name="file" size={40} />
            <h1>{t("从一场讨论开始")}</h1>
            <p>
              {t("上传会议录音，或直接录下你的下一场讨论。")}
              <br />
              {t("转写和双语纪要会保存在这里。")}
            </p>
            <button className="primary" onClick={() => setDialog("create")}>
              <Icon name="plus" />
              {t("新建会议")}
            </button>
          </div>
        )}
      </div>
      <div className={`toast ${notice ? "toast-visible" : ""}`} role="status">
        {notice && (
          <>
            <Icon name="check" />
            {t(notice)}
          </>
        )}
      </div>
      {dialog === "create" && (
        <Dialog
          title={t("新建会议")}
          busy={create.isPending}
          onClose={() => setDialog(null)}
        >
          <p className="muted">{t("为这次讨论起个名字，之后可以随时修改。")}</p>
          <form onSubmit={submit}>
            <label htmlFor="meeting-title">{t("会议名称")}</label>
            <input
              id="meeting-title"
              autoFocus
              required
              maxLength={120}
              placeholder={t("例如：产品方案讨论")}
              value={title}
              disabled={create.isPending}
              onChange={(e) => setTitle(e.target.value)}
            />
            {actionError && (
              <p className="error" role="alert">
                {t(actionError)}
              </p>
            )}
            <div className="dialog-actions">
              <button
                className="secondary"
                type="button"
                disabled={create.isPending}
                onClick={() => setDialog(null)}
              >
                {t("取消")}
              </button>
              <button
                className="primary"
                disabled={create.isPending || !title.trim()}
              >
                {create.isPending ? t("创建中…") : t("创建会议")}
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {dialog === "access" && (
        <Dialog title={t("你的访问码")} onClose={() => setDialog(null)}>
          <p>{t("在另一台设备输入相同的访问码，即可找回会议记录和录音。")}</p>
          <p className="muted">
            {t(
              "访问码只在空间创建时展示一次。请使用你之前保存的访问码；此处无法重新查看或找回。",
            )}
          </p>
          <button className="primary full" onClick={() => setDialog(null)}>
            {t("知道了")}
          </button>
        </Dialog>
      )}
    </main>
  );
}
function MeetingDetail({
  id,
  userId,
  onExpired,
  onChanged,
  onDeleted,
  uploadProgress,
  onUploadProgress,
}: {
  id: string;
  userId: string;
  onExpired: () => void;
  onChanged: (message: string) => Promise<void>;
  onDeleted: () => void;
  uploadProgress: number | null;
  onUploadProgress: (id: string, progress: number | null) => void;
}) {
  const client = useQueryClient();
  const queryKey = ["meeting", userId, id];
  const detail = useQuery({
    queryKey,
    queryFn: ({ signal }) => api.detail(id, signal),
    retry: false,
    refetchInterval: (q) =>
      ["transcribing", "generating"].includes(
        q.state.data?.meeting.status ?? "",
      )
        ? 5000
        : false,
  });
  useEffect(() => {
    if (detail.error instanceof ApiError && detail.error.status === 401)
      onExpired();
  }, [detail.error, onExpired]);
  const currentStatus = detail.data?.meeting.status;
  useEffect(() => {
    if (currentStatus)
      void client.invalidateQueries({ queryKey: ["meetings", userId] });
  }, [currentStatus, client, userId]);
  if (detail.isPending)
    return (
      <p className="workspace-loading" role="status">
        {t("正在读取会议…")}
      </p>
    );
  if (detail.error || !detail.data)
    return (
      <div className="workspace-empty">
        <p className="error" role="alert">
          {errorMessage(detail.error)}
        </p>
        <button className="secondary" onClick={() => void detail.refetch()}>
          {t("重试")}
        </button>
      </div>
    );
  return (
    <MeetingEditor
      key={id}
      userId={userId}
      meeting={detail.data.meeting}
      onExpired={onExpired}
      onDeleted={onDeleted}
      onChanged={onChanged}
      uploadProgress={uploadProgress}
      onUploadProgress={onUploadProgress}
      onUpdated={(meeting) => client.setQueryData(queryKey, { meeting })}
    />
  );
}
function MeetingEditor({
  meeting,
  userId,
  onExpired,
  onChanged,
  onDeleted,
  onUpdated,
  uploadProgress,
  onUploadProgress,
}: {
  meeting: Meeting;
  userId: string;
  onExpired: () => void;
  onChanged: (message: string) => Promise<void>;
  onDeleted: () => void;
  onUpdated: (meeting: Meeting) => void;
  uploadProgress: number | null;
  onUploadProgress: (id: string, progress: number | null) => void;
}) {
  const [title, setTitle] = useState(meeting.title);
  const [renameOpen, setRenameOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [audioBusy, setAudioBusy] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const seek = useCallback(async (ms: number, play = false) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = ms / 1000;
    if (play) await audio.play();
  }, []);
  function failure(error: unknown) {
    if (error instanceof ApiError && error.status === 401) onExpired();
  }
  const rename = useMutation({
    mutationFn: () => api.rename(meeting.id, title.trim()),
    onError: failure,
    onSuccess: async ({ meeting: updated }) => {
      onUpdated(updated);
      setRenameOpen(false);
      await onChanged(t("会议名称已更新。"));
    },
  });
  const remove = useMutation({
    mutationFn: () => api.remove(meeting.id),
    onError: failure,
    onSuccess: async () => {
      await onChanged(t("会议草稿已删除。"));
      onDeleted();
    },
  });
  const busy = rename.isPending || remove.isPending || audioBusy;
  const updated = useCallback(async () => {
    const result = await api.detail(meeting.id);
    onUpdated(result.meeting);
    await onChanged(t("会议状态已更新。"));
  }, [meeting.id, onUpdated, onChanged]);
  return (
    <article className={`meeting-document ${meeting.audio ? "has-audio" : ""}`}>
      <header className="document-header">
        <p className="breadcrumb">
          {t("会议记录")}
          <span>/</span> {meeting.title}
        </p>
        <div className="document-title-row">
          <h1>{meeting.title}</h1>
          <button
            className="icon-button rename-button"
            aria-label={t("修改会议名称")}
            disabled={busy}
            onClick={() => {
              setTitle(meeting.title);
              rename.reset();
              setRenameOpen(true);
            }}
          >
            <Icon name="edit" size={19} />
          </button>
        </div>
        <div className="meeting-meta">
          <span>
            <Icon name="calendar" size={15} />
            {date(meeting.createdAt)}
          </span>
          {meeting.audio?.durationMs ? (
            <span>
              <Icon name="clock" size={15} />
              {playbackTime(meeting.audio.durationMs / 1000)}
            </span>
          ) : null}
          <StatusLabel status={meeting.status} uploadProgress={uploadProgress} />
        </div>
      </header>
      <AudioPanel
        meeting={meeting}
        userId={userId}
        onExpired={onExpired}
        onBusy={setAudioBusy}
        onChanged={updated}
        onUploadProgress={onUploadProgress}
      />
      <ProcessingPanel
        meeting={meeting}
        userId={userId}
        onChanged={updated}
        onExpired={onExpired}
        onSeek={seek}
        audioRef={audioRef}
      />
      {meeting.status === "draft" && (
        <div className="draft-footer">
          <button
            className="text-button danger-text"
            disabled={busy}
            onClick={() => {
              remove.reset();
              setConfirmDelete(true);
            }}
          >
            {t("删除会议草稿")}
          </button>
        </div>
      )}
      {meeting.audio && (
        <AudioPlayer key={meeting.id} meeting={meeting} audioRef={audioRef} />
      )}
      {renameOpen && (
        <Dialog
          title={t("修改会议名称")}
          busy={rename.isPending}
          onClose={() => setRenameOpen(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              rename.mutate();
            }}
          >
            <label htmlFor="rename-title">{t("会议名称")}</label>
            <input
              id="rename-title"
              autoFocus
              required
              maxLength={120}
              value={title}
              disabled={rename.isPending}
              onChange={(e) => setTitle(e.target.value)}
            />
            {Boolean(rename.error) && (
              <p className="error" role="alert">
                {errorMessage(rename.error)}
              </p>
            )}
            <div className="dialog-actions">
              <button
                type="button"
                className="secondary"
                disabled={rename.isPending}
                onClick={() => setRenameOpen(false)}
              >
                {t("取消")}
              </button>
              <button
                className="primary"
                disabled={rename.isPending || !title.trim()}
              >
                {rename.isPending ? t("保存中…") : t("保存名称")}
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {confirmDelete && (
        <Dialog
          title={t("删除会议草稿")}
          busy={remove.isPending}
          onClose={() => setConfirmDelete(false)}
        >
          <p>
            {t("确定删除“")}
            {meeting.title}
            {t("”？删除后无法恢复。")}
          </p>
          {Boolean(remove.error) && (
            <p className="error" role="alert">
              {errorMessage(remove.error)}
            </p>
          )}
          <div className="dialog-actions">
            <button
              className="secondary"
              disabled={remove.isPending}
              onClick={() => setConfirmDelete(false)}
            >
              {t("取消")}
            </button>
            <button
              className="danger"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
            >
              {remove.isPending ? t("删除中…") : t("确认删除")}
            </button>
          </div>
        </Dialog>
      )}
    </article>
  );
}
