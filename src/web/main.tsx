import { StrictMode, useCallback, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Session } from '../shared/schemas';
import { api, errorMessage } from './api';
import { AccessScreen, SaveAccessCode } from './components/AccessScreen';
import { MeetingDashboard } from './components/MeetingDashboard';
import './styles.css';

const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
function App() {
  const client = useQueryClient();
  const [newCode, setNewCode] = useState<string | null>(null);
  const session = useQuery({ queryKey: ['session'], queryFn: ({ signal }) => api.session(signal), retry: false });
  const leave = useCallback(() => {
    setNewCode(null);
    client.setQueryData(['session'], null);
    client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'session' });
  }, [client]);
  function enter(value: Session, code?: string) {
    client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'session' });
    client.setQueryData(['session'], value);
    setNewCode(code ?? null);
  }
  if (session.isPending) return <main className="save-layout" role="status">正在打开会议空间…</main>;
  if (session.error) return <main className="save-layout"><div className="panel"><p role="alert" className="error">{errorMessage(session.error)}</p><button className="primary" onClick={() => void session.refetch()}>重新连接</button></div></main>;
  if (!session.data) return <AccessScreen onEnter={enter} />;
  if (newCode) return <SaveAccessCode code={newCode} onContinue={() => setNewCode(null)} />;
  return <MeetingDashboard key={session.data.user.id} userId={session.data.user.id} onLeave={leave} />;
}
const container = document.getElementById('root');
if (!container) throw new Error('Root element is missing');
createRoot(container).render(<StrictMode><QueryClientProvider client={queryClient}><App /></QueryClientProvider></StrictMode>);
