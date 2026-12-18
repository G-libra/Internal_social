'use client';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { ApiError, errorMessage } from '@/lib/api';
import { Toaster } from '@/components/ui';
import { toast } from '@/stores/ui';

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 20_000, refetchOnWindowFocus: false,
        retry: (n, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && n < 2,
      },
    },
    // Global error toasts: mutations always, queries only when refreshing data that is already on screen.
    mutationCache: new MutationCache({ onError: (e, _v, _c, m) => { if (!m.options.onError) toast.error(errorMessage(e)); } }),
    queryCache: new QueryCache({ onError: (e, q) => { if (q.state.data !== undefined) toast.error(errorMessage(e)); } }),
  }));
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const on = () => setOffline(false); const off = () => setOffline(true);
    setOffline(!navigator.onLine);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return (
    <QueryClientProvider client={client}>
      {offline && <div role="alert" className="bg-warn px-3 py-1 text-center text-sm font-medium text-black">Bạn đang offline. Một số chức năng sẽ không hoạt động cho đến khi có mạng.</div>}
      {children}
      <Toaster />
    </QueryClientProvider>
  );
}
