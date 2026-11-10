import { memo, useEffect, useRef, useState, type RefObject } from "react";
import type { Transcript } from "../../shared/processing";
import { playingSegment } from "../audio/playback";
import { t } from "../i18n";
import { playbackTime } from "./AudioPlayer";
import { Icon } from "./ui/Icon";
type Segment = Transcript["segments"][number];
export function TranscriptPlayback({ segments, audioRef, onSeek, onRename, speakerLabel, canRename,
  hasNextPage, fetchingNextPage, pageError, loadNextPage }: {
  segments: Segment[]; audioRef: RefObject<HTMLAudioElement | null>;
  onSeek: (ms: number, play?: boolean) => Promise<void>; onRename: (selection: { speaker: string; segmentId: number }) => void;
  speakerLabel: (speaker: string, segmentId: number) => string; canRename: (speaker: string) => boolean;
  hasNextPage: boolean; fetchingNextPage: boolean; pageError: boolean; loadNextPage: () => Promise<unknown>;
}) {
  const [playback, setPlayback] = useState({ time: 0, playing: false });
  const [following, setFollowing] = useState(true);
  const list = useRef<HTMLOListElement>(null);
  const current = playingSegment(segments, playback.time);
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const update = () => setPlayback({ time: audio.currentTime * 1000, playing: !audio.paused && !audio.ended });
    const events = ["timeupdate", "play", "pause", "seeked", "seeking", "ended", "loadedmetadata"];
    events.forEach(event => audio.addEventListener(event, update));
    update();
    return () => events.forEach(event => audio.removeEventListener(event, update));
  }, [audioRef]);
  useEffect(() => {
    // Continue loading at the page boundary, including seeks into pages not yet loaded.
    const last = segments.at(-1);
    if (last && playback.time >= last.start && hasNextPage && !fetchingNextPage && !pageError)
      void loadNextPage();
  }, [segments, playback.time, hasNextPage, fetchingNextPage, pageError, loadNextPage]);
  useEffect(() => {
    if (!following || current === undefined) return;
    const row = list.current?.querySelector<HTMLElement>(`[data-utterance="${current.id}"]`);
    if (!row) return;
    const rect = row.getBoundingClientRect();
    const dock = document.querySelector(".audio-dock")?.getBoundingClientRect().height ?? 86;
    if (rect.top < 80 || rect.bottom > window.innerHeight - dock - 24)
      window.scrollTo({ top: window.scrollY + rect.top - 90,
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [current?.id, following]);
  useEffect(() => {
    const browse = () => { if (audioRef.current && !audioRef.current.paused) setFollowing(false); };
    window.addEventListener("wheel", browse, { passive: true });
    window.addEventListener("touchmove", browse, { passive: true });
    return () => { window.removeEventListener("wheel", browse); window.removeEventListener("touchmove", browse); };
  }, [audioRef]);
  return <>
    <div className="transcript-follow-tools">
      <button className="text-button follow-toggle" aria-pressed={following} onClick={() => setFollowing(!following)}>
        <Icon name="wave" size={14} />{t("跟随播放")}
      </button>
      <span role="status">{current && playback.playing ? t("正在播放发言 {v0}", { v0: current.id + 1 })
        : current ? t("已暂停在发言 {v0}", { v0: current.id + 1 }) : t("点击段落开始播放")}</span>
      {!following && <span>{t("浏览列表时已暂停跟随，点击可恢复")}</span>}
    </div>
    <ol className="segments" ref={list}>
      {segments.map(segment => <TranscriptRow key={segment.id} segment={segment}
        name={speakerLabel(segment.speaker, segment.id)} canRename={canRename(segment.speaker)}
        active={segment.id === current?.id} playing={segment.id === current?.id && playback.playing}
        progress={segment.id === current?.id ? Math.max(0, Math.min(1, (playback.time - segment.start) / Math.max(1, segment.end - segment.start))) : 0}
        onRename={onRename} onSeek={onSeek} audioRef={audioRef} />)}
    </ol>
  </>;
}
const colors = ["#59888d", "#9c7759", "#7f73a6", "#8a9562", "#a96e81", "#597ba0", "#a18b4f"];
const TranscriptRow = memo(function TranscriptRow({ segment, name, canRename, active, playing, progress, onRename, onSeek, audioRef }: {
  segment: Segment; name: string; canRename: boolean; active: boolean; playing: boolean; progress: number;
  onRename: (selection: { speaker: string; segmentId: number }) => void; onSeek: (ms: number, play?: boolean) => Promise<void>;
  audioRef: RefObject<HTMLAudioElement | null>;
}) {
  const characters = Array.from(segment.text);
  const cut = active ? Math.floor(characters.length * progress) : 0;
  const color = colors[Array.from(segment.speaker).reduce((sum, char) => sum + char.charCodeAt(0), 0) % colors.length];
  return <li data-utterance={segment.id} className={active ? "utterance-active" : undefined} aria-current={active ? "true" : undefined}>
    <div className="speaker-name">
      <span className="speaker-dot" style={{ "--speaker-color": color } as import("react").CSSProperties} />
      <button className="speaker-rename" disabled={!canRename} title={t("修改说话人名称")}
        onClick={() => onRename({ speaker: segment.speaker, segmentId: segment.id })}>{name}<Icon name="edit" size={12} /></button>
      <span className="segment-number">#{segment.id + 1}</span>
    </div>
    <button className="transcript-segment" aria-pressed={playing}
      aria-label={playing ? t("暂停发言 {v0}", { v0: segment.id + 1 }) : t("播放发言 {v0}", { v0: segment.id + 1 })}
      aria-describedby={`utterance-${segment.id}`} onClick={() => {
        if (playing) audioRef.current?.pause();
        else void onSeek(active && audioRef.current ? audioRef.current.currentTime * 1000 : segment.start, true);
      }}>
      <span className="transcript-time"><Icon name={playing ? "pause" : "play"} size={20} style={{ strokeWidth: 2 }} />{playbackTime(segment.start / 1000)}</span>
      <span className="segment-text" id={`utterance-${segment.id}`}>
        {active ? <><span className="quote-read">{characters.slice(0, cut).join("")}</span><span>{characters.slice(cut).join("")}</span></> : segment.text}
      </span>
    </button>
  </li>;
});
