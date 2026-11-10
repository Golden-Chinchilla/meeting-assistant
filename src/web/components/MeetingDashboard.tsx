import { useEffect, useState, type SubmitEvent } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Meeting, MeetingStatus } from '../../shared/schemas';
import { api, ApiError, errorMessage } from '../api';
import { AudioPanel } from './AudioPanel';
import { ProcessingPanel } from './ProcessingPanel';

const statuses: Record<MeetingStatus, string> = {
  draft: '草稿', uploading: '上传中', queued: '已保存 · 待转写', transcribing: '转写中',
  generating: '生成纪要中', completed: '已完成', failed: '处理失败',
};
const date = (value: string) => new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

export function MeetingDashboard({ userId, onLeave }: { userId: string; onLeave: () => void }) {
  const client = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const queryKey = ['meetings', userId];
  const history = useInfiniteQuery({
    queryKey, initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => api.list(pageParam, signal),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: false,
  });
  useEffect(() => {
    if (history.error instanceof ApiError && history.error.status === 401) onLeave();
  }, [history.error, onLeave]);
  function failure(error: unknown) {
    if (error instanceof ApiError && error.status === 401) onLeave();
    else setActionError(errorMessage(error));
  }
  const create = useMutation({
    mutationFn: api.create,
    onSuccess: async ({ meeting }) => {
      setTitle(''); setSelectedId(meeting.id); setNotice('会议草稿已保存。');
      await client.invalidateQueries({ queryKey });
    }, onError: failure,
  });
  const leave = useMutation({ mutationFn: api.leave, onSuccess: onLeave, onError: failure });
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault(); setActionError(''); setNotice(''); create.mutate(title.trim());
  }
  const meetings = history.data?.pages.flatMap((page) => page.meetings) ?? [];
  return (
    <main className="dashboard">
      <header className="topbar"><p className="brand">MEETING ASSISTANT <span>会议空间</span></p>
        <button className="quiet" onClick={() => { setActionError(''); leave.mutate(); }} disabled={leave.isPending}>
          {leave.isPending ? '正在退出…' : '退出空间'}
        </button>
      </header>
      <div className="page-heading"><div><p className="eyebrow">YOUR MEETINGS</p><h1>会议历史</h1><p className="muted">保存讨论的起点，随时回来继续。</p></div><span className="badge">访问码专属空间</span></div>
      {actionError && <p className="error" role="alert">{actionError}</p>}
      <p className="feedback" role="status">{notice}</p>
      <div className="workspace">
        <section className="panel history-panel" aria-labelledby="history-title">
          <h2 id="history-title">我的会议</h2>
          <form className="create-form" onSubmit={submit}>
            <label htmlFor="meeting-title">新会议名称</label>
            <div className="input-row"><input id="meeting-title" placeholder="例如：产品方案讨论" required maxLength={120}
              value={title} onChange={(event) => setTitle(event.target.value)} disabled={create.isPending} />
              <button className="primary" disabled={create.isPending || !title.trim()}>{create.isPending ? '保存中…' : '新建草稿'}</button></div>
          </form>
          {history.isPending && <p role="status" className="muted">正在读取会议历史…</p>}
          {history.error && <div className="error" role="alert">{errorMessage(history.error)} <button className="quiet" onClick={() => void history.refetch()}>重试</button></div>}
          {!history.isPending && !history.error && meetings.length === 0 && <div className="empty-state"><span className="empty-icon" aria-hidden="true">↗</span><h3>从第一场会议开始</h3><p>填写名称创建草稿，记录会保存在这里。</p></div>}
          <ul className="meeting-list">{meetings.map((meeting) => (
            <li key={meeting.id}><button className={`meeting-row ${selectedId === meeting.id ? 'selected' : ''}`} aria-pressed={selectedId === meeting.id}
              onClick={() => { setSelectedId(meeting.id); setNotice(''); }}>
              <span className="row-title">{meeting.title}</span><span className="badge">{statuses[meeting.status]}</span>
              <span className="row-date">{date(meeting.createdAt)}</span>
            </button></li>
          ))}</ul>
          {history.hasNextPage && <button className="secondary full" onClick={() => void history.fetchNextPage()} disabled={history.isFetchingNextPage}>{history.isFetchingNextPage ? '加载中…' : '加载更多会议'}</button>}
          <button className="quiet refresh" disabled={history.isFetching} onClick={() => void history.refetch()}>刷新历史</button>
        </section>
        <section className="panel detail-panel" aria-label="会议详情">
          {selectedId ? <MeetingDetail key={selectedId} id={selectedId} userId={userId} onExpired={onLeave}
            onChanged={async (message) => { setNotice(message); await client.invalidateQueries({ queryKey }); }}
            onDeleted={() => setSelectedId(null)} />
            : <div className="empty-state"><p className="eyebrow">MEETING DETAILS</p><h2>选择一场会议</h2><p>在左侧查看会议，或新建一份草稿。</p></div>}
        </section>
      </div>
      <p className="notice">支持访问码、会议历史、音频上传、浏览器录音与回放。支持后台转写、说话人区分和中英双语纪要。</p>
    </main>
  );
}

function MeetingDetail({ id, userId, onExpired, onChanged, onDeleted }: {
  id: string; userId: string; onExpired: () => void;
  onChanged: (message: string) => Promise<void>; onDeleted: () => void;
}) {
  const client = useQueryClient();
  const queryKey = ['meeting', userId, id];
  const detail = useQuery({ queryKey, queryFn: ({ signal }) => api.detail(id, signal), retry: false, refetchInterval: query => ['transcribing','generating'].includes(query.state.data?.meeting.status ?? '') ? 5000 : false });
  useEffect(() => {
    if (detail.error instanceof ApiError && detail.error.status === 401) onExpired();
  }, [detail.error, onExpired]);
  const currentStatus = detail.data?.meeting.status;
  useEffect(() => { if (currentStatus) void client.invalidateQueries({ queryKey: ['meetings', userId] }); }, [currentStatus, client, userId]);
  if (detail.isPending) return <p role="status">正在读取会议…</p>;
  if (detail.error || !detail.data) return <div role="alert"><p className="error">{errorMessage(detail.error)}</p><button className="secondary" onClick={() => void detail.refetch()}>重试</button></div>;
  return <MeetingEditor key={id} userId={userId} meeting={detail.data.meeting}
    onExpired={onExpired} onDeleted={onDeleted} onChanged={onChanged}
    onUpdated={(meeting) => client.setQueryData(queryKey, { meeting })} />;
}

function MeetingEditor({ meeting, userId, onExpired, onChanged, onDeleted, onUpdated }: {
  meeting: Meeting; userId: string; onExpired: () => void; onChanged: (message: string) => Promise<void>;
  onDeleted: () => void; onUpdated: (meeting: Meeting) => void;
}) {
  const [title, setTitle] = useState(meeting.title);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [audioBusy, setAudioBusy] = useState(false);
  function failure(error: unknown) { if (error instanceof ApiError && error.status === 401) onExpired(); }
  const rename = useMutation({
    mutationFn: () => api.rename(meeting.id, title.trim()), onError: failure,
    onSuccess: async ({ meeting: updated }) => { await onChanged('会议名称已更新。'); onUpdated(updated); },
  });
  const remove = useMutation({
    mutationFn: () => api.remove(meeting.id), onError: failure,
    onSuccess: async () => { await onChanged('会议草稿已删除。'); onDeleted(); },
  });
  const busy = rename.isPending || remove.isPending || audioBusy;
  return <>
    <div className="detail-heading"><p className="eyebrow">会议详情</p><span className="badge">{statuses[meeting.status]}</span></div>
    <h2 className="detail-title">{meeting.title}</h2>
    <dl><div><dt>创建时间</dt><dd>{date(meeting.createdAt)}</dd></div><div><dt>最近修改</dt><dd>{date(meeting.updatedAt)}</dd></div></dl>
    <form onSubmit={(event) => { event.preventDefault(); remove.reset(); rename.mutate(); }}>
      <label htmlFor="rename-title">会议名称</label>
      <input id="rename-title" value={title} required maxLength={120} disabled={busy} onChange={(event) => setTitle(event.target.value)} />
      <button className="secondary" disabled={busy || !title.trim() || title.trim() === meeting.title}>{rename.isPending ? '保存中…' : '保存名称'}</button>
    </form>
    {(rename.error || remove.error) && <p className="error" role="alert">{errorMessage(rename.error || remove.error)}</p>}
    <AudioPanel meeting={meeting} userId={userId} onExpired={onExpired} onBusy={setAudioBusy}
      onChanged={async () => { const result = await api.detail(meeting.id); onUpdated(result.meeting); await onChanged('录音状态已更新。'); }} />
    <ProcessingPanel meeting={meeting} userId={userId} onChanged={async () => { const result = await api.detail(meeting.id); onUpdated(result.meeting); await onChanged('处理状态已更新。'); }} />
    {meeting.status === 'draft' && <div className="delete-area">
      {confirmDelete ? <div role="group" aria-label="确认删除会议"><p>确定删除“{meeting.title}”？删除后无法恢复。</p><div className="actions"><button className="danger" disabled={busy} onClick={() => { rename.reset(); remove.mutate(); }}>{remove.isPending ? '删除中…' : '确认删除'}</button><button className="quiet" disabled={busy} onClick={() => setConfirmDelete(false)}>取消</button></div></div>
        : <button className="quiet danger-text" disabled={busy} onClick={() => setConfirmDelete(true)}>删除会议草稿</button>}
    </div>}
  </>;
}
