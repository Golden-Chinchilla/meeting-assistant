import { useState } from 'react';
import { useLiveAssistant } from '../audio/useLiveAssistant';
import { t } from '../i18n';
import { Icon } from './ui/Icon';

type Activity = 'idle' | 'connecting' | 'listening' | 'collecting' | 'thinking' | 'speech' | 'speaking' | 'disconnected';
function ActivityIndicator({ activity }: { activity: Activity }) {
  const wave = ['listening', 'collecting', 'speaking'].includes(activity);
  const loading = ['connecting', 'thinking', 'speech'].includes(activity);
  return <span className={`live-activity-indicator live-activity-${activity}`} aria-hidden="true">
    {wave ? <span className="live-activity-wave"><i /><i /><i /><i /></span>
      : loading ? <span className="live-activity-spinner"><Icon name="loader" size={16} /></span>
      : activity === 'disconnected' ? <Icon name="alertCircle" size={16} /> : <span className="live-activity-dot" />}
  </span>;
}

export function LiveAssistant({ meetingId, stream, muteMicrophone, onExpired }: {
  meetingId: string; stream: MediaStream | null; muteMicrophone: (muted: boolean) => void; onExpired: () => void;
}) {
  const assistant = useLiveAssistant(meetingId, stream, muteMicrophone, onExpired);
  const [question, setQuestion] = useState('');
  const connected = assistant.status === 'listening';
  const activity: Activity = assistant.speakingId ? 'speaking' : assistant.loadingSpeechId ? 'speech'
    : assistant.asking ? 'thinking' : assistant.collecting ? 'collecting'
    : assistant.saved.isPending && assistant.status === 'idle' ? 'connecting' : assistant.status;
  const statuses: Record<Activity, string> = {
    idle: '未连接', connecting: '正在连接…', listening: '正在听取讨论', disconnected: '连接已断开',
    collecting: '正在听取问题', thinking: '正在思考…', speech: '正在生成语音…', speaking: '正在播报',
  };
  return <details className="live-assistant">
    <summary><Icon name="wave" size={17} /><span>{t('会中助手')}</span><span className={`live-activity live-activity-${activity}`} role="status"><ActivityIndicator activity={activity} />{t(statuses[activity])}</span></summary>
    <div className="live-assistant-body">
      <p className="small muted">{t('同一会议室，一台设备收音。先开始麦克风录音，再开启助手；已上传文件使用会后转写。')}</p>
      {assistant.saved.error ? <p className="error" role="alert">{t('无法读取会中助手，请重试。')} <button className="quiet" onClick={() => void assistant.saved.refetch()}>{t('重试')}</button></p> : null}
      {assistant.saved.data && !assistant.saved.data.enabled ? <p className="small muted">{t('会中助手尚未启用，请按项目文档配置本地开关与服务密钥。')}</p> : null}
      <div className="live-toolbar">
        {connected || assistant.status === 'connecting' ? <button className="secondary" onClick={assistant.stop}>{t('关闭助手')}</button> :
          <button className="primary live-start-button" disabled={!stream || !assistant.saved.data?.enabled} onClick={() => void assistant.start()}><Icon name="wave" size={18} />{t(assistant.status === 'disconnected' ? '重新连接助手' : '开启会中助手')}</button>}
        <label><input type="checkbox" checked={assistant.wakeEnabled} onChange={e => assistant.setWakeEnabled(e.target.checked)} />{t('语音唤醒')}</label>
        <label><input type="checkbox" checked={assistant.autoSpeak} onChange={e => assistant.setAutoSpeak(e.target.checked)} />{t('自动播报')}</label>
      </div>
      <p className="small muted">{t('唤醒词：“你好会议助手”或“Hey Meeting”，稍作停顿再提问。回复是 AI 建议，不代表会议已确认的决策。')}</p>
      {connected ? <>
        <div className="live-heard">
          <h4>{t('最近听到的讨论')}</h4>
          <div className="live-turns" tabIndex={0} aria-label={t('最近听到的讨论')}>
            {assistant.turns.slice(-5).map(turn => <p key={turn.id}>{turn.text}</p>)}
            {assistant.partial ? <p className="muted">{assistant.partial}</p> : null}
            {!assistant.turns.length && !assistant.partial ? <p className="muted">{t('等待现场发言…')}</p> : null}
          </div>
        </div>
        <form className="live-question" onSubmit={e => {
          e.preventDefault();
          if (question.trim()) {
            const submitted = question;
            void assistant.ask(submitted).then(sent => { if (sent) setQuestion(value => value === submitted ? '' : value); });
          }
        }}>
          <label htmlFor={`live-question-${meetingId}`}>{t('向会中助手提问')}</label>
          <div className="live-question-controls">
            <input id={`live-question-${meetingId}`} value={question} maxLength={1200} placeholder={t('例如：刚才还有哪些问题没有解决？')} onChange={e => setQuestion(e.target.value)} disabled={assistant.asking} />
            <button disabled={assistant.asking || !question.trim()}>{t(assistant.asking ? '正在思考…' : '提问')}</button>
            <button type="button" className="secondary" disabled={assistant.asking} onClick={assistant.collecting ? assistant.cancelCollecting : assistant.listenQuestion}><Icon name="mic" size={16} />{t(assistant.collecting ? '取消提问' : '语音提问')}</button>
          </div>
        </form>
      </> : null}
      {assistant.collecting ? <p className="live-notice" role="status">{t('请说出问题，停顿后自动提交；也可取消后输入文字。')}</p> : null}
      {assistant.speakingId ? <p className="live-notice" role="status">{t('AI 正在播报，麦克风暂不收音；停止后继续。')} <button className="quiet" onClick={assistant.stopSpeaking}>{t('停止播报')}</button></p> : null}
      {assistant.loadingSpeechId ? <p className="small muted" role="status">{t('正在生成语音…')} <button className="quiet" onClick={assistant.stopSpeaking}>{t('取消播报')}</button></p> : null}
      {assistant.asking ? <p className="small muted" role="status">{t('正在根据已听到的讨论生成建议…')}</p> : null}
      {assistant.error ? <p className="error" role="alert">{t(assistant.error)}</p> : null}
      {!!assistant.saved.data?.answers.length && <div className="live-answers">
        <h4>{t('AI 建议记录')}</h4>
        {assistant.saved.data.answers.map(answer => <article key={answer.id}>
          <p className="live-answer-question">{answer.question}</p>
          {answer.status === 'completed' ? <>
            <p className="live-answer-text" lang={answer.language === 'zh' ? 'zh-CN' : 'en'}>{answer.answer}</p>
            <button className="quiet" disabled={!!assistant.loadingSpeechId} onClick={() => assistant.speakingId === answer.id ? assistant.stopSpeaking() : void assistant.speak(answer.id)}><Icon name={assistant.speakingId === answer.id ? 'pause' : 'volume'} size={16} />{t(assistant.speakingId === answer.id ? '停止播报' : '播放回复')}</button>
          </> : <p className="small muted">{t(answer.status === 'failed' ? '这次提问未成功，可重新提问。' : '回复尚未完成，可稍后刷新查看。')}</p>}
        </article>)}
      </div>}
      <p className="small muted">{t('仅使用连接期间已听到的讨论；断网不补录上下文，刷新需重新开启。现场录音仍需停止后上传保存。')}</p>
    </div>
  </details>;
}
