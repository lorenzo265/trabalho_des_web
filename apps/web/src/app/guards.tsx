import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Spinner } from '../components/ui/bits';
import { useAuth } from './auth';

function Splash() {
  return (
    <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center' }} role="status" aria-label="Carregando">
      <Spinner size={28} />
    </div>
  );
}

export function RequireAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Splash />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

export function RequireAdmin() {
  const { user } = useAuth();
  if (user?.role !== 'admin') return <Navigate to="/" replace />;
  return <Outlet />;
}

/** Login e cadastro: quem já entrou vai para a tela que tinha pedido antes do login (ou para o Início). */
export function PublicOnly() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Splash />;
  if (user) return <Navigate to={safeFrom(location.state)} replace />;
  return <Outlet />;
}

/** Só caminhos do próprio app (o `from` vem do histórico de navegação). */
export function safeFrom(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from;
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') && !from.startsWith('/login') ? from : '/';
}
