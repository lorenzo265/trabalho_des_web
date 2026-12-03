import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { ConfirmProvider } from '../components/ui/Confirm';
import { ToastProvider } from '../components/ui/Toast';
import { AuthProvider } from './auth';

export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      // offlineFirst: sem conexão a consulta ainda tenta uma vez (o service worker responde com os dados guardados);
      // no modo padrão ("online") ela ficaria parada esperando a rede e a tela, carregando para sempre.
      queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 15_000, networkMode: 'offlineFirst' },
      // Alterações não ficam em fila esperando a rede: falham na hora com a mensagem de "sem conexão".
      mutations: { networkMode: 'always' },
    },
  });
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(makeQueryClient);
  return (
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <ToastProvider>
          <ConfirmProvider>
            <AuthProvider>{children}</AuthProvider>
          </ConfirmProvider>
        </ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
