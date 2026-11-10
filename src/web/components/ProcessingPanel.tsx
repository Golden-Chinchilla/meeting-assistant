import { useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Meeting } from '../../shared/schemas';
import { processingSchema, transcriptPageSchema } from '../../shared/processing';
import { json, request, errorMessage } from '../api';
const failures: Record<string, string> = {
  SUBMISSION_UNCERTAIN: '语音任务提交结果不确定，请联系管理员核对，避免重复计费。',
  NO_SPEECH: '录音中未检测到可转写的语音。',
  TRANSCRIPTION_FAILED: '语音服务处理失败，可继续处理重查原任务。',
  TRANSCRIPTION_TIMEOUT: '语音任务仍未完成，可继续处理原任务。',
  NOTES_REVIEW_FAILED: '纪要事实核查暂时失败，已保存转写和草稿，可继续核查。',
  NOTES_FAILED: '纪要生成失败，已保留转写，重试将重新调用纪要模型。',
  INVALID_EVIDENCE: '纪要依据校验未通过，已保留转写，可重试生成。',
  TRANSCRIPT_TOO_LONG: '转写文本超过当前纪要处理范围，请联系管理员。',
};
const time = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
export function ProcessingPanel({ meeting, userId, onChanged }: { meeting: Meeting; userId: string; onChanged: () => Promise<void> }) {
  const client = useQueryClient();
  const [language, setLanguage] = useState<'zh' | 'en'>('zh');
  const key = ['processing', userId, meeting.id];
  const state = useQuery({ queryKey: key, enabled: Boolean(meeting.audio), queryFn: ({ signal }) => json(`/meetings/${meeting.id}/processing`, processingSchema, { signal }),
    refetchInterval: query => ['transcribing','generating'].includes(query.state.data?.status ?? meeting.status) ? 5000 : false, retry: false,
  });
  const start = useMutation({ mutationFn: () => request(`/meetings/${meeting.id}/process`, { method: 'POST', body: '{}' }), onSuccess: async () => {
    await client.invalidateQueries({ queryKey: key }); await onChanged();
  } });
  const transcript = useInfiniteQuery({ queryKey: ['transcript', userId, meeting.id], initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => json(`/meetings/${meeting.id}/transcript?offset=${pageParam}`, transcriptPageSchema, { signal }),
    getNextPageParam: page => page.next ?? undefined, enabled: state.data?.hasTranscript === true, retry: false,
  });
  if (!meeting.audio) return null;
  const status = state.data?.status ?? meeting.status;
  const active = ['transcribing','generating'].includes(status);
  const segments = transcript.data?.pages.flatMap(p => p.segments) ?? [];
  function seek(ms: number) {
    const player = document.getElementById(`player-${meeting.id}`) as HTMLAudioElement | null;
    if (player) { player.currentTime = ms / 1000; player.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  }
  return <section className="processing-panel" aria-label="转写与双语纪要">
    <h3>转写与双语纪要</h3>
    {['queued','failed'].includes(status) && <><p className="muted">录音将发送至 AssemblyAI 转写，转写文本经 AI Gateway 发送至语言模型生成纪要。处理在后台继续，关闭页面后可回来查看。</p>
      <button className="primary" disabled={start.isPending || state.data?.errorCode === 'SUBMISSION_UNCERTAIN'} onClick={() => start.mutate()}>{start.isPending ? '正在启动…' : status === 'failed' ? '继续处理' : '转写并生成纪要'}</button></>}
    {active && <div role="status"><p>{status === 'transcribing' ? '正在转写和区分说话人…' : '转写已保存，正在生成中英双语纪要…'}</p><p className="small muted">长录音可能需要数分钟，页面会自动更新。</p><button className="quiet" disabled={start.isPending} onClick={() => start.mutate()}>检查并继续后台任务</button></div>}
    {state.data?.errorCode && <p className="error" role="alert">{failures[state.data.errorCode] ?? '处理暂时失败，已保存原始录音和已完成的结果，可继续处理。'}</p>}
    {(state.error || start.error) && <p className="error" role="alert">{errorMessage(state.error || start.error)}</p>}
    <button className="quiet" onClick={() => { void state.refetch(); void onChanged(); }}>刷新处理状态</button>
    {state.data?.notes && <div className="minutes"><div className="actions"><h3>会议纪要</h3><button className={language === 'zh' ? 'secondary' : 'quiet'} aria-pressed={language === 'zh'} onClick={() => setLanguage('zh')}>中文</button><button className={language === 'en' ? 'secondary' : 'quiet'} aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>English</button></div>
      <p className="small muted">AI 生成，请结合录音核对。依据编号对应下方发言段落。</p>
      <h4>{language === 'zh' ? '摘要' : 'Summary'}</h4><p>{state.data.notes.summary[language]}</p>
      {(['topics','decisions','actions','openQuestions'] as const).map(category => {
        const titles = { topics: ['主要议题','Topics'], decisions: ['确认决策','Confirmed decisions'], actions: ['行动项','Action items'], openQuestions: ['待解决问题','Open questions'] };
        const items = state.data!.notes![category];
        if (!items.length) return null;
        return <section key={category}><h4>{titles[category][language === 'zh' ? 0 : 1]}</h4><ul>{items.map((item, index) => <li key={index}><p>{item.text[language]}</p>
          {item.owner && <p className="small">{language === 'zh' ? '负责人：' : 'Owner: '}{item.owner[language]}</p>}
          {item.deadline && <p className="small">{language === 'zh' ? '期限：' : 'Deadline: '}{item.deadline[language]}</p>}
          <p className="small muted">{language === 'zh' ? '依据发言：' : 'Evidence: '}{item.evidence.map(id => `#${id + 1}`).join(', ')}</p></li>)}</ul></section>;
      })}
    </div>}
    {state.data?.hasTranscript && <div className="transcript"><h3>按说话人转写</h3><p className="small muted">编号用于区分声音，不代表真实姓名。点击时间可定位录音。</p>
      {transcript.data && <p className="small muted">共 {transcript.data.pages[0].total} 段 · {transcript.data.pages[0].language} · {transcript.data.pages[0].model}</p>}
      {transcript.error && <p role="alert" className="error">{errorMessage(transcript.error)} <button className="quiet" onClick={() => void transcript.refetch()}>重试</button></p>}
      <ol className="segments">{segments.map(s => <li key={s.id}><div><strong>Speaker {s.speaker}</strong> <button className="quiet" onClick={() => seek(s.start)} aria-label={`定位发言 ${s.id + 1}`}>{time(s.start)}–{time(s.end)}</button><span className="small muted"> #{s.id + 1}</span></div><p>{s.text}</p></li>)}</ol>
      {transcript.hasNextPage && <button className="secondary" disabled={transcript.isFetchingNextPage} onClick={() => void transcript.fetchNextPage()}>{transcript.isFetchingNextPage ? '加载中…' : '加载更多发言'}</button>}
    </div>}
  </section>;
}
