import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { liveAnswerSchema, liveStateSchema, wakeQuestion } from '../../shared/live';
import { ApiError, errorMessage, json, request } from '../api';
import { t } from '../i18n';
import { capturePcm } from './live-capture';

type Connection = { sessionId: string; socket: WebSocket; release: () => void; epoch: number; timeout?: ReturnType<typeof setTimeout> };
type Status = 'idle' | 'connecting' | 'listening' | 'disconnected';
export function useLiveAssistant(meetingId: string, stream: MediaStream | null, muteMicrophone: (muted: boolean) => void, onExpired: () => void) {
  const base = `/meetings/${meetingId}/live`;
  const saved = useQuery({ queryKey: ['live-assistant', meetingId], queryFn: ({ signal }) => json(base, liveStateSchema, { signal }), retry: false });
  const [status, setStatus] = useState<Status>('idle');
  const [turns, setTurns] = useState<{ id: string; text: string }[]>([]);
  const [partial, setPartial] = useState('');
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(false);
  const [collecting, setCollecting] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [loadingSpeechId, setLoadingSpeechId] = useState<string | null>(null);
  const [wakeEnabled, setWakeEnabled] = useState(true);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const preferences = useRef({ autoSpeak }); preferences.current = { autoSpeak };
  const [turnSessionId, setTurnSessionId] = useState<string | null>(null);
  const starting = useRef(false);
  const connection = useRef<Connection | null>(null);
  const epoch = useRef(0), mounted = useRef(true), busy = useRef(false);
  const abort = useRef<AbortController | null>(null);
  const speechAbort = useRef<AbortController | null>(null);
  const sound = useRef<HTMLAudioElement | null>(null);
  const objectUrl = useRef('');
  const muted = useRef(false);
  const unmuteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const questionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const collectingRef = useRef(false);
  const onTurn = useRef<(text: string) => void>(() => {});
  const streamRef = useRef(stream); streamRef.current = stream;
  const callbacks = useRef({ onExpired, muteMicrophone }); callbacks.current = { onExpired, muteMicrophone };
  const operation = useRef<{ sessionId: string; clientId: string } | null>(null);
  const seen = useRef(new Set<string>());
  const pendingQuestion = useRef<{ question: string; requestId: string; sessionId: string } | null>(null);

  function fail(failure: unknown) {
    if (!mounted.current) return;
    if (failure instanceof ApiError && failure.status === 401) callbacks.current.onExpired();
    else setError(errorMessage(failure));
  }
  function control(type: string) {
    const socket = connection.current?.socket;
    if (socket?.readyState === WebSocket.OPEN) {
      try { socket.send(JSON.stringify({ type })); } catch { /* The close handler handles lost sockets. */ }
    }
  }
  function setMuted(value: boolean) {
    muted.current = value;
    callbacks.current.muteMicrophone(value);
    control(value ? 'mute' : 'unmute');
  }
  function stopSpeaking(immediate = false) {
    speechAbort.current?.abort(); speechAbort.current = null;
    if (sound.current) { sound.current.pause(); sound.current.onended = null; sound.current.onerror = null; sound.current = null; }
    if (objectUrl.current) { URL.revokeObjectURL(objectUrl.current); objectUrl.current = ''; }
    if (unmuteTimer.current) clearTimeout(unmuteTimer.current);
    if (immediate) setMuted(false);
    else unmuteTimer.current = setTimeout(() => setMuted(false), 500);
    if (mounted.current) { setSpeakingId(null); setLoadingSpeechId(null); }
  }
  function cancelCollecting() {
    collectingRef.current = false;
    if (questionTimer.current) clearTimeout(questionTimer.current);
    if (mounted.current) setCollecting(false);
  }
  function listenQuestion() {
    if (!connection.current || busy.current) return;
    stopSpeaking(true);
    cancelCollecting();
    collectingRef.current = true; setCollecting(true); setError('');
    questionTimer.current = setTimeout(() => {
      cancelCollecting();
      if (mounted.current) setError(t('没有听到完整问题，请再试一次或输入文字。'));
    }, 15000);
  }
  function disconnect(end = false) {
    epoch.current++;
    starting.current = false;
    pendingQuestion.current = null;
    abort.current?.abort(); busy.current = false;
    if (mounted.current) setAsking(false);
    cancelCollecting(); stopSpeaking(true);
    const current = connection.current;
    connection.current = null;
    if (current) {
      clearTimeout(current.timeout);
      current.release();
      try {
        if (current.socket.readyState === WebSocket.OPEN) current.socket.send(JSON.stringify({ type: 'stop' }));
        current.socket.close();
      } catch { /* Closing a socket that is still connecting can throw. */ }
    }
    if (end && operation.current) {
      const { sessionId, clientId } = operation.current; operation.current = null;
      const stoppedEpoch = epoch.current;
      void request(`${base}/${sessionId}/end`, { method: 'POST', body: JSON.stringify({ clientId }) })
        .then(() => { if (mounted.current && epoch.current === stoppedEpoch) void saved.refetch(); })
        .catch(failure => { if (epoch.current === stoppedEpoch) fail(failure); });
    }
    if (mounted.current) { setStatus('idle'); setPartial(''); }
  }
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; disconnect(true); };
    // One instance per meeting; teardown must close sockets and release the mic gate.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meetingId]);
  useEffect(() => {
    if (!stream) disconnect(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream]);
  useEffect(() => {
    if (saved.error instanceof ApiError && saved.error.status === 401) callbacks.current.onExpired();
  }, [saved.error]);

  async function speak(id: string, sessionId = saved.data?.answers.find(answer => answer.id === id)?.sessionId ?? operation.current?.sessionId) {
    if (!sessionId) return;
    stopSpeaking(true);
    const controller = new AbortController(); speechAbort.current = controller;
    setLoadingSpeechId(id); setError('');
    try {
      const response = await request(`${base}/${sessionId}/answers/${id}/speech`, { method: 'POST', body: '{}', signal: controller.signal });
      const blob = await response.blob();
      if (!mounted.current || controller.signal.aborted) return;
      objectUrl.current = URL.createObjectURL(blob);
      const audio = new Audio(objectUrl.current); sound.current = audio;
      if (unmuteTimer.current) clearTimeout(unmuteTimer.current);
      // Half-duplex: both the archival recording and live PCM tap receive silence.
      setMuted(true);
      audio.onended = () => { if (sound.current === audio) stopSpeaking(); };
      audio.onerror = () => { if (sound.current === audio) { stopSpeaking(); setError(t('语音播放失败，文字回复已保留，可点击重播。')); } };
      await audio.play();
      if (controller.signal.aborted) return;
      setSpeakingId(id); setLoadingSpeechId(null);
    } catch (failure) {
      if (controller.signal.aborted || !mounted.current) return;
      stopSpeaking(true);
      if (failure instanceof DOMException && failure.name === 'NotAllowedError') setError(t('浏览器阻止了自动播放，请点击回复旁的播放按钮。'));
      else fail(failure);
    }
  }
  async function ask(question: string) {
    const current = connection.current;
    if (!current || busy.current || !question.trim() || question.length > 1200) return false;
    cancelCollecting(); stopSpeaking(true);
    busy.current = true; setAsking(true); setError('');
    const controller = new AbortController(); abort.current = controller;
    const trimmed = question.trim();
    const previous = pendingQuestion.current;
    const attempt = previous?.question === trimmed && previous.sessionId === current.sessionId
      ? previous : { question: trimmed, requestId: crypto.randomUUID(), sessionId: current.sessionId };
    pendingQuestion.current = attempt;
    try {
      const result = await json(`${base}/${current.sessionId}/questions`, z.object({ answer: liveAnswerSchema }), {
        method: 'POST', signal: controller.signal,
        body: JSON.stringify({ requestId: attempt.requestId, question: trimmed }),
      });
      if (!mounted.current || epoch.current !== current.epoch) return false;
      pendingQuestion.current = null;
      await saved.refetch();
      if (!mounted.current || epoch.current !== current.epoch) return false;
      if (result.answer.status === 'completed' && preferences.current.autoSpeak) void speak(result.answer.id, current.sessionId);
      return result.answer.status === 'completed';
    } catch (failure) {
      if (!controller.signal.aborted && mounted.current && epoch.current === current.epoch) {
        fail(failure); void saved.refetch();
        if (failure instanceof ApiError && ![0, 409].includes(failure.status)) pendingQuestion.current = null;
      }
      return false;
    } finally {
      if (epoch.current === current.epoch) { busy.current = false; if (mounted.current) setAsking(false); }
    }
  }
  onTurn.current = text => {
    if (muted.current || busy.current) return;
    if (collectingRef.current) { void ask(text); return; }
    if (!wakeEnabled) return;
    const question = wakeQuestion(text);
    if (question === '') listenQuestion();
    else if (question !== null) void ask(question);
  };
  async function start() {
    if (!streamRef.current || connection.current || starting.current || status === 'connecting' || status === 'listening') return;
    disconnect();
    starting.current = true;
    const generation = epoch.current;
    const microphone = streamRef.current;
    setStatus('connecting'); setError('');
    let release: (() => void) | undefined;
    let socket: WebSocket | undefined;
    const clientId = crypto.randomUUID();
    try {
      const created = await json(base, z.object({ session: z.object({ id: z.string() }) }), { method: 'POST', body: JSON.stringify({ clientId }) });
      if (!mounted.current || generation !== epoch.current) {
        void request(`${base}/${created.session.id}/end`, { method: 'POST', body: JSON.stringify({ clientId }) }).catch(() => {});
        return;
      }
      if (operation.current?.sessionId !== created.session.id) { setTurns([]); seen.current.clear(); }
      operation.current = { sessionId: created.session.id, clientId };
      setTurnSessionId(created.session.id);
      release = await capturePcm(microphone, frame => {
        if (connection.current?.epoch !== generation || socket?.readyState !== WebSocket.OPEN) return;
        if (socket.bufferedAmount > 64000) { disconnect(); setStatus('disconnected'); setError(t('网络跟不上实时收音，已断开助手；原始录音仍在暂存。')); return; }
        try { socket.send(frame); }
        catch { disconnect(); setStatus('disconnected'); setError(t('连接会中助手失败，请稍后重新连接。')); }
      }, () => {
        if (!mounted.current || generation !== epoch.current) return;
        disconnect(); setStatus('disconnected'); setError(t('实时收音已暂停，请保持页面在前台并重新连接。'));
      });
      if (!mounted.current || generation !== epoch.current) { release(); return; }
      const url = new URL(`/api${base}/${created.session.id}/socket`, location.origin);
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      url.searchParams.set('clientId', clientId);
      socket = new WebSocket(url);
      connection.current = { sessionId: created.session.id, socket, release, epoch: generation };
      let ready = false;
      const timeout = setTimeout(() => { if (!ready && generation === epoch.current) { disconnect(); setStatus('disconnected'); setError(t('连接会中助手失败，请稍后重新连接。')); } }, 20000);
      connection.current.timeout = timeout;
      socket.onmessage = event => {
        if (generation !== epoch.current) return;
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'ready') { ready = true; clearTimeout(timeout); setStatus('listening'); void saved.refetch(); }
          if (data.type === 'error') { setError(t('实时转写暂时不可用，原始录音仍在暂存。')); }
          if (data.type === 'turn' && typeof data.text === 'string') {
            if (data.final) {
              setPartial('');
              setTurns(list => [...list.filter(t => t.id !== data.id), { id: data.id, text: data.text }].slice(-40));
              if (!seen.current.has(data.id)) { seen.current.add(data.id); onTurn.current(data.text); }
            } else setPartial(data.text);
          }
        } catch { setError(t('实时转写暂时不可用，原始录音仍在暂存。')); }
      };
      socket.onclose = () => {
        clearTimeout(timeout);
        if (generation !== epoch.current) return;
        disconnect(); setStatus('disconnected');
        setError(t('助手连接已断开，原始录音继续暂存。重连期间的发言不会补入实时上下文。'));
        void saved.refetch();
      };
      socket.onerror = () => { if (generation === epoch.current) setError(t('连接会中助手失败，请稍后重新连接。')); };
    } catch (failure) {
      release?.(); socket?.close();
      if (mounted.current && generation === epoch.current) { disconnect(); setStatus('disconnected'); fail(failure); }
    } finally { if (epoch.current === generation) starting.current = false; }
  }
  const savedTurns = !turnSessionId || saved.data?.session?.id === turnSessionId ? saved.data?.turns ?? [] : [];
  return { saved, status, turns: turns.length ? turns : savedTurns, partial, error, asking,
    collecting, speakingId, loadingSpeechId, wakeEnabled, setWakeEnabled, autoSpeak, setAutoSpeak,
    start, stop: () => disconnect(true), ask, speak, stopSpeaking: () => stopSpeaking(), listenQuestion, cancelCollecting };
}
