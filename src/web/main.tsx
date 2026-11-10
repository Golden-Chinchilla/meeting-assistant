import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import './styles.css';

const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
const container = document.getElementById('root');
if (!container) throw new Error('Root element is missing');
createRoot(container).render(<StrictMode><QueryClientProvider client={queryClient}><App /></QueryClientProvider></StrictMode>);
