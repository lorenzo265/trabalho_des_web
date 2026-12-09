import {
  authResponseSchema,
  googleSignupResponseSchema,
  type LoginInput,
  type RegisterInput,
  type User,
} from '@edumind/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { api, ApiError, setUnauthorizedHandler } from '../lib/api';
import { clearOfflineData } from '../lib/pwa';

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  /** Conta nova do Google, depois do aviso de privacidade aceito. Devolve a tela para onde voltar. */
  completeGoogleSignup: () => Promise<string>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();

  const me = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        return (await api.get('/me', authResponseSchema)).user;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    retry: false,
    staleTime: Infinity,
  });

  /**
   * Remove dados de outro usuário (login/logout/sessão expirada): do cache das consultas e do que o service worker
   * guardou no aparelho para uso sem conexão.
   */
  const resetCache = useCallback(async () => {
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'config' && q.queryKey[0] !== 'me' });
    await clearOfflineData();
  }, [qc]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      void resetCache();
      qc.setQueryData(['me'], null);
    });
    return () => setUnauthorizedHandler(null);
  }, [qc, resetCache]);

  /**
   * Entrou: usa o usuário da resposta na hora e confirma com um GET /api/me em segundo plano. Esse GET é o que o
   * service worker guarda para o app abrir sem conexão já com a conta (o POST do login não é guardado).
   */
  const signedIn = useCallback(
    (user: User) => {
      qc.setQueryData(['me'], user);
      void qc.refetchQueries({ queryKey: ['me'], exact: true });
    },
    [qc],
  );

  const value = useMemo<AuthState>(
    () => ({
      user: me.data ?? null,
      loading: me.isLoading,
      async login(input) {
        const res = await api.post('/auth/login', input, authResponseSchema);
        await resetCache();
        signedIn(res.user);
      },
      async register(input) {
        const res = await api.post('/auth/register', input, authResponseSchema);
        await resetCache();
        signedIn(res.user);
      },
      async completeGoogleSignup() {
        const res = await api.post('/auth/google/cadastro', { acceptPrivacy: true }, googleSignupResponseSchema);
        await resetCache();
        signedIn(res.user);
        return res.next;
      },
      async logout() {
        try {
          await api.post('/auth/logout');
        } finally {
          await resetCache();
          qc.setQueryData(['me'], null);
        }
      },
    }),
    [me.data, me.isLoading, qc, resetCache, signedIn],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth fora do AuthProvider');
  return ctx;
}

/** Usuário autenticado (só dentro de rotas protegidas). */
export function useUser(): User {
  const { user } = useAuth();
  if (!user) throw new Error('useUser sem sessão');
  return user;
}
