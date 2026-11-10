import { t } from "../i18n";
import { useEffect, useRef, useState, type RefObject } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { Meeting } from "../../shared/schemas";
import {
  processingSchema,
  transcriptPageSchema,
  type Notes,
  type Transcript,
} from "../../shared/processing";
import { json, request, errorMessage, ApiError } from "../api";
import { playbackTime } from "./AudioPlayer";
import { Icon } from "./ui/Icon";
import { NoteControls } from "./NoteEditor";
import { speakerNamesSchema } from "../../shared/speakers";
import { SpeakerNameEditor } from "./SpeakerNameEditor";
import { BackToTop } from "./ui/BackToTop";
import { EvidenceResizer } from "./ui/EvidenceResizer";
import { EvidenceSurface } from "./ui/EvidenceSurface";
const failures: Record<string, string> = {
  LOCAL_UPLOAD_FAILED: "本地测试音频发送失败，原录音已保留，可以继续处理。",
  LOCAL_PROCESSING_DISABLED: "本地付费验收未开启，原录音已保留。",
  SUBMISSION_UNCERTAIN:
    "语音任务的提交结果不确定。请联系管理员核对，避免重复计费。",
  NO_SPEECH: "录音中未检测到可转写的语音。",
  TRANSCRIPTION_FAILED:
    "语音服务处理失败。请联系管理员核对原任务，或新建会议重新上传。",
  TRANSCRIPTION_TIMEOUT: "语音任务暂未完成，可以继续查询原任务。",
  NOTES_FAILED: "纪要生成失败，已保留转写。继续处理会重新生成纪要。",
  NOTES_REVIEW_FAILED: "纪要核查暂时失败，已保存转写和草稿，可以继续处理。",
  INVALID_EVIDENCE: "纪要依据核查未通过，已保存转写，可以重新生成。",
  TRANSCRIPT_TOO_LONG: "转写文本超过当前处理范围，请联系管理员。",
};
const categories = ["actions", "decisions", "topics", "openQuestions"] as const;
type Category = (typeof categories)[number];
const titles: Record<Category, [string, string]> = {
  topics: ["主要议题", "Topics"],
  decisions: ["确认决策", "Confirmed decisions"],
  actions: ["行动项", "Action items"],
  openQuestions: ["待解决问题", "Open questions"],
};
interface Selection {
  key: string;
  category: Category;
  index: number;
  ids: number[];
}
const selectionFor = (
  category: Category,
  index: number,
  item: Notes[Category][number],
): Selection => ({
  key: `${category}-${index}`,
  category,
  index,
  ids: item.evidence,
});
const stamp = (ms: number) => playbackTime(ms / 1000);
export function ProcessingPanel({
  meeting,
  userId,
  onChanged,
  onExpired,
  onSeek,
  audioRef,
}: {
  meeting: Meeting;
  userId: string;
  onChanged: () => Promise<void>;
  onExpired: () => void;
  audioRef: RefObject<HTMLAudioElement | null>;
  onSeek: (ms: number, play?: boolean) => Promise<void>;
}) {
  const client = useQueryClient();
  const [language, setLanguage] = useState<"zh" | "en">("zh");
  const [speakersExpected, setSpeakersExpected] = useState("");
  const [tab, setTab] = useState<"notes" | "transcript">("notes");
  const [selectionOverride, setSelection] = useState<
    Selection | null | undefined
  >(undefined);
  const [pickedSource, setPickedSource] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");
  const [playError, setPlayError] = useState("");
  const [wide, setWide] = useState(
    () => window.matchMedia("(min-width: 1200px)").matches,
  );
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1200px)");
    const update = () => setWide(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const key = ["processing", userId, meeting.id];
  const state = useQuery({
    queryKey: key,
    enabled: Boolean(meeting.audio),
    queryFn: ({ signal }) =>
      json(`/meetings/${meeting.id}/processing`, processingSchema, { signal }),
    refetchInterval: (q) =>
      ["transcribing", "generating"].includes(
        q.state.data?.status ?? meeting.status,
      )
        ? 5000
        : q.state.data?.editableNotes.some(
              (item) => item.syncStatus === "pending",
            )
          ? 2000
          : false,
    retry: false,
  });
  const start = useMutation({
    mutationFn: () =>
      request(`/meetings/${meeting.id}/process`, {
        method: "POST",
        body: JSON.stringify({
          speakersExpected:
            state.data?.status === "failed"
              ? state.data.speakersExpected
              : speakersExpected
                ? Number(speakersExpected)
                : null,
        }),
      }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: key });
      await onChanged();
    },
  });
  const transcript = useInfiniteQuery({
    queryKey: ["transcript", userId, meeting.id],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      json(
        `/meetings/${meeting.id}/transcript?offset=${pageParam}`,
        transcriptPageSchema,
        { signal },
      ),
    getNextPageParam: (page) => page.next ?? undefined,
    enabled: state.data?.hasTranscript === true,
    retry: false,
  });
  const speakerKey = ["speaker-names", userId, meeting.id];
  const speakerNames = useQuery({
    queryKey: speakerKey,
    enabled: state.data?.hasTranscript === true,
    queryFn: ({ signal }) => json(`/meetings/${meeting.id}/speakers`, speakerNamesSchema, { signal }),
    retry: false,
  });
  const [renamingSpeaker, setRenamingSpeaker] = useState<string | null>(null);
  const names = new Map((speakerNames.data?.speakers ?? []).map(item => [item.speaker, item]));
  const speakerLabel = (speaker: string) => names.get(speaker)?.name || `${t("说话人")} ${speaker}`;
  const ownerLabel = (owner: string | null | undefined) => {
    if (!owner) return owner;
    for (const item of names.values()) {
      if (item.name && [item.speaker, `Speaker ${item.speaker}`, `说话人 ${item.speaker}`, `说话人${item.speaker}`].includes(owner)) return item.name;
    }
    return owner;
  };
  const notes = state.data?.notes;
  const hasTranscript = state.data?.hasTranscript === true;
  const hasResults = Boolean(notes || hasTranscript);
  const showTabs = Boolean(notes && hasTranscript);
  const displayedTab = showTabs ? tab : notes ? "notes" : "transcript";
  const editable = new Map(
    state.data?.editableNotes.map((item) => [item.id, item]) ?? [],
  );
  const controls = (id: string) => {
    const item = editable.get(id);
    return item ? (
      <NoteControls
        item={item}
        language={language}
        meetingId={meeting.id}
        userId={userId}
        onChanged={() => client.invalidateQueries({ queryKey: key })}
        onExpired={onExpired}
      />
    ) : null;
  };
  const defaultCategory: Category | null = notes?.actions.length
    ? "actions"
    : notes?.decisions.length
      ? "decisions"
      : null;
  const defaultSelection =
    wide && notes && defaultCategory
      ? selectionFor(defaultCategory, 0, notes[defaultCategory][0])
      : null;
  const selection =
    selectionOverride === undefined ? defaultSelection : selectionOverride;
  const showEvidence = Boolean(selection && displayedTab === "notes");
  const offsets = [
    ...new Set(
      (showEvidence ? selection?.ids ?? [] : [])
        .flatMap((id) => [id - 1, id, id + 1])
        .filter((id) => id >= 0)
        .map((id) => Math.floor(id / 100) * 100),
    ),
  ];
  const evidenceQueries = useQueries({
    queries: offsets.map((offset) => ({
      queryKey: ["transcript-page", userId, meeting.id, offset],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        json(
          `/meetings/${meeting.id}/transcript?offset=${offset}`,
          transcriptPageSchema,
          { signal },
        ),
      staleTime: Infinity,
      retry: false,
    })),
  });
  const evidenceError = evidenceQueries.find((q) => q.error)?.error;
  const firstError =
    state.error || start.error || transcript.error || evidenceError || speakerNames.error;
  useEffect(() => {
    if (firstError instanceof ApiError && firstError.status === 401)
      onExpired();
  }, [firstError, onExpired]);

  const sourceMap = new Map<number, Transcript["segments"][number]>();
  for (const query of evidenceQueries)
    for (const segment of query.data?.segments ?? [])
      sourceMap.set(segment.id, segment);
  const sourceId =
    pickedSource !== null && selection?.ids.includes(pickedSource)
      ? pickedSource
      : selection?.category === "actions"
        ? selection.ids.at(-1)
        : selection?.ids[0];
  const source = sourceId === undefined ? undefined : sourceMap.get(sourceId);
  const context =
    sourceId === undefined
      ? []
      : [sourceMap.get(sourceId - 1), sourceMap.get(sourceId + 1)].filter(
          (s): s is Transcript["segments"][number] => Boolean(s),
        );
  const segments =
    transcript.data?.pages.flatMap((page) => page.segments) ?? [];
  const status = state.data?.status ?? meeting.status;
  const active = ["transcribing", "generating"].includes(status);
  function closeEvidence() {
    setSelection(null);
    triggerRef.current?.focus();
  }
  async function seek(ms: number, play = false) {
    setPlayError("");
    try {
      await onSeek(ms, play);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setPlayError(t("暂时无法播放，请使用底部播放器重试。"));
    }
  }
  async function copyNotes() {
    if (!notes) return;
    const lang = language === "zh" ? 0 : 1;
    const text = [
      meeting.title,
      language === "zh" ? "摘要" : "Summary",
      notes.summary[language],
      ...categories.flatMap((category) =>
        notes[category].length
          ? [
              titles[category][lang],
              ...notes[category].map((item, index) => {
                const current = editable.get(`${category}-${index}`)?.content[
                  language
                ];
                const owner = ownerLabel(current ? current.owner : item.owner?.[language]);
                const deadline = current
                  ? current.deadline
                  : item.deadline?.[language];
                return [
                  item.text[language],
                  owner
                    ? `${language === "zh" ? "负责人" : "Owner"}: ${owner}`
                    : null,
                  deadline
                    ? `${language === "zh" ? "期限" : "Due"}: ${deadline}`
                    : null,
                ]
                  .filter(Boolean)
                  .join("\n");
              }),
            ]
          : [],
      ),
    ].join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setCopyError("");
    } catch {
      setCopyError(t("无法自动复制，请选择纪要文本后手动复制。"));
    }
  }
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);
  if (!meeting.audio) return null;
  if (state.isPending)
    return (
      <section className="workspace-loading" role="status">
        {t("正在读取转写与纪要…")}
      </section>
    );
  return (
    <section
      className={`processing-workspace ${showEvidence ? "with-evidence" : ""}`}
      aria-label={t("转写与双语纪要")}
    >
      <div className="document-flow">
        {(showTabs || notes) && <div className="document-tabs">
          {showTabs && <div
            className="content-tabs"
            role="tablist"
            aria-label={t("会议内容")}
            onKeyDown={(event) => {
              if (
                !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
              )
                return;
              event.preventDefault();
              const next =
                event.key === "Home"
                  ? "notes"
                  : event.key === "End"
                    ? "transcript"
                    : tab === "notes"
                      ? "transcript"
                      : "notes";
              setTab(next);
              event.currentTarget
                .querySelector<HTMLButtonElement>(`#${next}-tab`)
                ?.focus();
            }}
          >
            <button
              id="notes-tab"
              tabIndex={tab === "notes" ? 0 : -1}
              role="tab"
              aria-selected={tab === "notes"}
              aria-controls="notes-panel"
              onClick={() => setTab("notes")}
            >
              {t("纪要")}
            </button>
            <button
              id="transcript-tab"
              tabIndex={tab === "transcript" ? 0 : -1}
              role="tab"
              aria-selected={tab === "transcript"}
              aria-controls="transcript-panel"
              onClick={() => setTab("transcript")}
            >
              {t("转写")}
            </button>
          </div>}
          {notes && displayedTab === "notes" && (
            <div className="note-tools">
              <div
                className="language-switch"
                role="group"
                aria-label={t("纪要语言")}
              >
                <button
                  aria-pressed={language === "zh"}
                  onClick={() => setLanguage("zh")}
                >
                  {t("中文")}
                </button>
                <button
                  aria-pressed={language === "en"}
                  onClick={() => setLanguage("en")}
                >
                  English
                </button>
              </div>
              <button
                className="icon-button copy-button"
                aria-label={copied ? t("纪要已复制") : t("复制当前语言纪要")}
                onClick={() => void copyNotes()}
              >
                <Icon name={copied ? "check" : "copy"} />
              </button>
            </div>
          )}
        </div>}
        <div className="processing-state">
          {["queued", "failed"].includes(status) && (
            <div className="processing-callout">
              <div>
                <h2>
                  {status === "queued" ? t("录音已就绪") : t("处理尚未完成")}
                </h2>
                <p>
                  {t(
                    "转写录音、区分说话人，并整理成中英文纪要。关闭页面后，处理仍会继续。",
                  )}
                </p>
              </div>
              {status === "queued" && (
                <div className="processing-speakers">
                  <label htmlFor="speakers-expected">
                    {t("说话人数（可选）")}
                  </label>
                  <div className="processing-select">
                  <select
                    id="speakers-expected"
                    value={speakersExpected}
                    disabled={start.isPending}
                    onChange={(event) =>
                      setSpeakersExpected(event.target.value)
                    }
                  >
                    <option value="">{t("自动识别")}</option>
                    {Array.from({ length: 30 }, (_, index) => index + 1).map(
                      (count) => (
                        <option key={count} value={count}>
                          {count}
                        </option>
                      ),
                    )}
                  </select>
                  <Icon name="down" size={15} />
                  </div>
                  <small>{t("仅在确定人数时设置；不确定请保留自动。")}</small>
                </div>
              )}
              <button
                className="primary"
                disabled={
                  start.isPending ||
                  state.data?.errorCode === "SUBMISSION_UNCERTAIN"
                }
                onClick={() => start.mutate()}
              >
                {start.isPending
                  ? t("正在启动…")
                  : status === "failed"
                    ? t("继续处理")
                    : t("转写并生成纪要")}
              </button>
              <details className="data-details">
                <summary>{t("音频与文本如何处理")}</summary>
                <p>
                  {t(
                    "录音发送至 AssemblyAI 转写，转写文本通过 AI Gateway 发送给语言模型生成纪要。",
                  )}
                </p>
              </details>
            </div>
          )}
          {active && (
            <div className="processing-callout" role="status">
              <div>
                <h2>
                  {status === "transcribing"
                    ? t("正在听取这场讨论")
                    : t("正在整理双语纪要")}
                </h2>
                <p>
                  {status === "transcribing"
                    ? t("正在转写和区分说话人。")
                    : t("转写已保存，正在生成并核查纪要。")}
                  {t("你可以离开页面，稍后回来查看。")}
                </p>
              </div>
              <div className="processing-steps">
                <span className="step-done">
                  <Icon name="check" size={14} />
                  {t("录音已保存")}
                </span>
                <span
                  className={
                    status === "generating" ? "step-done" : "step-current"
                  }
                >
                  {t("转写")}
                </span>
                <span className={status === "generating" ? "step-current" : ""}>
                  {t("双语纪要")}
                </span>
              </div>
            </div>
          )}
          {state.data?.errorCode && (
            <p className="error" role="alert">
              {t(
                failures[state.data.errorCode] ??
                  t("处理暂时失败，已保留录音和已完成的结果，可以继续处理。"),
              )}
            </p>
          )}
          {(state.error || start.error) && (
            <p className="error" role="alert">
              {errorMessage(state.error || start.error)}
              {state.error && (
                <button
                  className="text-button"
                  onClick={() => void state.refetch()}
                >
                  {t("重新读取纪要")}
                </button>
              )}
            </p>
          )}
          {status !== "completed" && (
            <button
              className="text-button refresh-processing"
              onClick={() => {
                void state.refetch();
                void onChanged();
              }}
            >
              <Icon name="refresh" size={14} />
              {t("刷新处理状态")}
            </button>
          )}
        </div>
        {hasResults && (displayedTab === "notes" ? (
          <div
            id="notes-panel"
            role={showTabs ? "tabpanel" : undefined}
            aria-labelledby={showTabs ? "notes-tab" : undefined}
            className="notes-content"
          >
            {notes ? (
              <>
                <p className="generation-disclosure">
                  <Icon name="info" size={15} />
                  {t("AI 生成，请结合录音核对")}
                </p>
                {copyError && (
                  <p className="error" role="alert">
                    {t(copyError)}
                  </p>
                )}
                <section className="summary-section">
                  <h2>{t("摘要")}</h2>
                  <p>{notes.summary[language]}</p>
                  {controls("summary-0")}
                </section>
                {categories.map((category) =>
                  notes[category].length ? (
                    <section
                      className={`note-section category-${category}`}
                      key={category}
                    >
                      <h2>
                        {t(titles[category][0])}
                        {category === "actions" && (
                          <span className="item-count">
                            {notes[category].length}
                          </span>
                        )}
                      </h2>
                      <ul className="note-items">
                        {notes[category].map((item, index) => {
                          const current = editable.get(`${category}-${index}`)
                            ?.content[language];
                          const selected =
                            selection?.key === `${category}-${index}`;
                          return (
                            <li
                              key={index}
                              className={`note-item ${selected ? "note-selected" : ""}`}
                            >
                              <p className="note-text">{item.text[language]}</p>
                              <div className="note-item-footer">
                                {(current
                                  ? current.owner
                                  : item.owner?.[language]) && (
                                  <span className="note-owner">
                                    {t("负责人")}{" "}
                                    {ownerLabel(current ? current.owner : item.owner?.[language])}
                                  </span>
                                )}
                                {(current
                                  ? current.deadline
                                  : item.deadline?.[language]) && (
                                  <span>
                                    {t("期限")}{" "}
                                    {current
                                      ? current.deadline
                                      : item.deadline?.[language]}
                                  </span>
                                )}
                                <button
                                  className="evidence-button"
                                  aria-expanded={selected}
                                  onClick={(event) => {
                                    triggerRef.current = event.currentTarget;
                                    setPickedSource(null);
                                    setPlayError("");
                                    setSelection(
                                      selectionFor(category, index, item),
                                    );
                                  }}
                                >
                                  <Icon name="clock" size={13} />
                                  {t("查看依据 {v0}处", {
                                    v0: item.evidence.length,
                                  })}
                                </button>
                              </div>
                              {controls(`${category}-${index}`)}
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ) : null,
                )}
              </>
            ) : (
              !active &&
              !["queued", "failed"].includes(status) && (
                <p className="muted">{t("双语纪要将在处理完成后显示。")}</p>
              )
            )}
          </div>
        ) : (
          <div
            id="transcript-panel"
            role={showTabs ? "tabpanel" : undefined}
            aria-labelledby={showTabs ? "transcript-tab" : undefined}
            className="transcript-content"
          >
            <div className="transcript-heading">
              <h2>{t("按说话人转写")}</h2>
              {transcript.data && (
                <span>
                  {transcript.data.pages[0].total}
                  {t("段发言")}
                </span>
              )}
            </div>
            <p className="generation-disclosure">
              {t("自动标记可能错分。点击说话人可改名，点击段落可播放录音。")}
            </p>
            {!state.data?.hasTranscript && (
              <p className="muted">
                {t("转写完成后，所有发言会按时间顺序显示在这里。")}
              </p>
            )}
            {transcript.isPending && state.data?.hasTranscript && (
              <p role="status">{t("正在读取发言…")}</p>
            )}
            {transcript.error && (
              <p className="error" role="alert">
                {errorMessage(transcript.error)}{" "}
                <button
                  className="text-button"
                  onClick={() => void transcript.refetch()}
                >
                  {t("重试")}
                </button>
              </p>
            )}
            {speakerNames.error && <p role="alert" className="error">{errorMessage(speakerNames.error)}
              <button className="text-button" onClick={() => void speakerNames.refetch()}>{t("重试")}</button></p>}
            <ol className="segments">
              {segments.map((segment) => (
                <li key={segment.id}>
                  <div className="speaker-name">
                    <span className="speaker-dot" style={{ "--speaker-color": speakerColor(segment.speaker) } as import("react").CSSProperties} />
                    <button className="speaker-rename" disabled={!names.has(segment.speaker)}
                      title={t("修改说话人名称")} onClick={() => setRenamingSpeaker(segment.speaker)}>
                      {speakerLabel(segment.speaker)} <Icon name="edit" size={12} />
                    </button>
                    <span className="segment-number">#{segment.id + 1}</span>
                  </div>
                  <button className="transcript-segment" onClick={() => void seek(segment.start, true)}
                    aria-label={t("播放发言 {v0}", { v0: segment.id + 1 })} aria-describedby={`utterance-${segment.id}`}>
                    <span className="transcript-time"><Icon name="play" size={12} />{stamp(segment.start)}</span>
                    <span className="segment-text" id={`utterance-${segment.id}`}>{segment.text}</span>
                  </button>
                </li>
              ))}
            </ol>
            {transcript.hasNextPage && (
              <button
                className="secondary load-transcript"
                disabled={transcript.isFetchingNextPage}
                onClick={() => void transcript.fetchNextPage()}
              >
                {transcript.isFetchingNextPage
                  ? t("加载中…")
                  : t("加载更多发言")}
              </button>
            )}
          </div>
        ))}
        {playError && (
          <p className="error" role="alert">
            {t(playError)}
          </p>
        )}
      </div>
      {showTabs && (displayedTab === "notes" ? (
        <div
          id="transcript-panel"
          role="tabpanel"
          aria-labelledby="transcript-tab"
          hidden
        />
      ) : (
        <div
          id="notes-panel"
          role="tabpanel"
          aria-labelledby="notes-tab"
          hidden
        />
      ))}
      {showEvidence && selection && (
        <>
          {wide && <EvidenceResizer />}
          <EvidenceSurface
            wide={wide}
            onClose={closeEvidence}
            restoreFocusRef={triggerRef}
          >
            <header className="evidence-heading">
              <div>
                <h2 id="evidence-title">{t("原话依据")}</h2>
                <p>
                  {t("对应")}
                  {t(titles[selection.category][0])} {selection.index + 1}
                </p>
              </div>
              <button
                className="icon-button"
                aria-label={t("关闭原话面板")}
                onClick={closeEvidence}
              >
                <Icon name="close" />
              </button>
            </header>
            <div className="evidence-body">
              {evidenceQueries.some((q) => q.isPending) && (
                <p className="muted" role="status">
                  {t("正在查找相关发言…")}
                </p>
              )}
              {evidenceError && (
                <p className="error" role="alert">
                  {errorMessage(evidenceError)}{" "}
                  <button
                    className="text-button"
                    onClick={() =>
                      evidenceQueries.forEach((q) => void q.refetch())
                    }
                  >
                    {t("重试")}
                  </button>
                </p>
              )}
              {selection.ids.length > 1 && (
                <div
                  className="source-picker"
                  role="group"
                  aria-label={t("选择引用发言")}
                >
                  {selection.ids.map((id) => (
                    <button
                      key={id}
                      className={sourceId === id ? "source-active" : ""}
                      aria-pressed={sourceId === id}
                      onClick={() => {
                        setPickedSource(id);
                        setPlayError("");
                      }}
                    >
                      {sourceMap.has(id)
                        ? stamp(sourceMap.get(id)!.start)
                        : `#${id + 1}`}
                    </button>
                  ))}
                </div>
              )}
              {source && (
                <>
                  <div className="source-meta">
                    <strong>
                      <span
                        className="speaker-dot"
                        style={
                          {
                            "--speaker-color": "var(--amber)",
                          } as import("react").CSSProperties
                        }
                      />
                      <button className="speaker-rename" disabled={!names.has(source.speaker)}
                        title={t("修改说话人名称")} onClick={() => setRenamingSpeaker(source.speaker)}>
                        {speakerLabel(source.speaker)} <Icon name="edit" size={12} />
                      </button>
                    </strong>
                    <button
                      className="time-chip"
                      onClick={() => void seek(source.start)}
                    >
                      {stamp(source.start)}
                    </button>
                  </div>
                  <SegmentPlayback key={source.id} source={source} audioRef={audioRef} onSeek={seek} />
                  {context.length > 0 && (
                    <section className="source-context">
                      <h3>{t("相关上下文")}</h3>
                      {context.map((segment) => (
                        <div className="context-segment" key={segment.id}>
                          <button
                            className="context-time"
                            onClick={() => void seek(segment.start)}
                          >
                            {stamp(segment.start)}
                            <span>
                              {speakerLabel(segment.speaker)}
                            </span>
                          </button>
                          <p>{segment.text}</p>
                        </div>
                      ))}
                    </section>
                  )}
                </>
              )}
              {!source &&
                !evidenceError &&
                evidenceQueries.every((q) => !q.isPending) && (
                  <p className="muted">
                    {t("暂时找不到这段发言，请关闭后重新打开依据。")}
                  </p>
                )}
              {playError && (
                <p className="error" role="alert">
                  {t(playError)}
                </p>
              )}
            </div>
          </EvidenceSurface>
        </>
      )}
      <BackToTop />
      {renamingSpeaker && names.has(renamingSpeaker) && <SpeakerNameEditor
        meetingId={meeting.id} item={names.get(renamingSpeaker)!}
        onClose={() => setRenamingSpeaker(null)} onExpired={onExpired}
        onSaved={() => client.invalidateQueries({ queryKey: speakerKey })} />}
    </section>
  );
}
const speakerColors = [
  "#59888d",
  "#9c7759",
  "#7f73a6",
  "#8a9562",
  "#a96e81",
  "#597ba0",
  "#a18b4f",
];
function speakerColor(speaker: string) {
  return speakerColors[
    Array.from(speaker).reduce((sum, char) => sum + char.charCodeAt(0), 0) %
      speakerColors.length
  ];
}

function SegmentPlayback({ source, audioRef, onSeek }: {
  source: Transcript["segments"][number];
  audioRef: RefObject<HTMLAudioElement | null>;
  onSeek: (ms: number, play?: boolean) => Promise<void>;
}) {
  const [position, setPosition] = useState({ time: 0, playing: false });
  const ownPlayback = useRef(false);
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    let frame = 0, last = 0;
    const update = () => {
      const time = audio.currentTime * 1000;
      if (ownPlayback.current && time >= source.end) {
        ownPlayback.current = false;
        audio.pause();
      }
      setPosition({ time, playing: !audio.paused && !audio.ended });
    };
    const tick = (now: number) => {
      if (now - last >= 50) { update(); last = now; }
      if (!audio.paused) frame = requestAnimationFrame(tick);
    };
    const play = () => { cancelAnimationFrame(frame); update(); frame = requestAnimationFrame(tick); };
    const pause = () => { cancelAnimationFrame(frame); update(); };
    const seek = () => {
      const time = audio.currentTime * 1000;
      if (time < source.start || time >= source.end) ownPlayback.current = false;
      update();
    };
    audio.addEventListener("play", play);
    audio.addEventListener("pause", pause);
    audio.addEventListener("timeupdate", update);
    audio.addEventListener("seeking", seek);
    audio.addEventListener("seeked", seek);
    update();
    if (!audio.paused) play();
    return () => {
      cancelAnimationFrame(frame);
      audio.removeEventListener("play", play); audio.removeEventListener("pause", pause);
      audio.removeEventListener("timeupdate", update); audio.removeEventListener("seeking", seek); audio.removeEventListener("seeked", seek);
    };
  }, [audioRef, source.start, source.end]);
  const inside = position.time >= source.start && position.time < source.end;
  const playing = position.playing && inside;
  const progress = Math.max(0, Math.min(1, (position.time - source.start) / Math.max(1, source.end - source.start)));
  return <>
    <SourceQuote text={source.text} progress={progress} />
    <button className="secondary source-play" aria-pressed={playing}
      onClick={() => {
        const audio = audioRef.current;
        if (!audio) return;
        if (!audio.paused && inside) { audio.pause(); return; }
        ownPlayback.current = true;
        void onSeek(inside ? audio.currentTime * 1000 : source.start, true);
      }}>
      <Icon name={playing ? "pause" : "play"} size={15} />
      {playing ? t("暂停此段") : t("播放此段")}
    </button>
  </>;
}

function SourceQuote({ text, progress }: { text: string; progress: number }) {
  const [expanded, setExpanded] = useState(false);
  const [canExpand, setCanExpand] = useState(false);
  const quoteRef = useRef<HTMLQuoteElement>(null);
  useEffect(() => {
    if (expanded || !quoteRef.current) return;
    const element = quoteRef.current;
    const measure = () =>
      setCanExpand(element.scrollHeight > element.clientHeight + 2);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, [text, expanded]);
  return (
    <>
      <blockquote
        ref={quoteRef}
        title={t("文字进度按发言时长估算，非逐词对齐")}
        className={`source-quote ${!expanded ? "source-quote-collapsed" : ""}`}
      >
        <span className="quote-read">{Array.from(text).slice(0, Math.floor(Array.from(text).length * progress)).join("")}</span>
        <span>{Array.from(text).slice(Math.floor(Array.from(text).length * progress)).join("")}</span>
      </blockquote>
      {(canExpand || expanded) && (
        <button
          className="text-button source-expand"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? t("收起原话") : t("展开完整原话")}
        </button>
      )}
    </>
  );
}
