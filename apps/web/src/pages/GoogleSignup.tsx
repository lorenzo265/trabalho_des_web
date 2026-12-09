import { googleSignupPendingSchema, type GoogleSignupPending } from '@edumind/contracts';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/auth';
import { PrivacyConsent } from '../components/PrivacyConsent';
import { Spinner } from '../components/ui/bits';
import { api, ApiError } from '../lib/api';
import { AuthFrame } from './Login';

/**
 * Última etapa do primeiro acesso com Google: a conta ainda NÃO existe. O servidor guarda o retorno do Google por 10
 * minutos e só cria a conta depois do aceite do aviso de privacidade (`POST /api/auth/google/cadastro`).
 */
export function GoogleSignupPage() {
  const { completeGoogleSignup } = useAuth();
  const navigate = useNavigate();
  // Não é uma consulta do app (não lê dados de estudo): a espera é de um uso só e vive só nesta tela.
  const [pending, setPending] = useState<{ loading: boolean; data?: GoogleSignupPending; error?: unknown }>({ loading: true });
  useEffect(() => {
    let alive = true;
    api
      .get('/auth/google/cadastro', googleSignupPendingSchema)
      .then((data) => alive && setPending({ loading: false, data }))
      .catch((error: unknown) => alive && setPending({ loading: false, error }));
    return () => {
      alive = false;
    };
  }, []);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!accepted) return setError('Para criar a conta, marque que leu o aviso de privacidade.');
    setError(null);
    setBusy(true);
    try {
      navigate(await completeGoogleSignup(), { replace: true });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Não foi possível criar a conta.');
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    try {
      await api.del('/auth/google/cadastro');
    } catch {
      /* a tentativa vence sozinha em 10 minutos */
    }
    navigate('/login', { replace: true });
  }

  if (pending.loading) {
    return (
      <AuthFrame title="Criar conta" subtitle="Conferindo o seu retorno do Google…">
        <div style={{ display: 'grid', placeItems: 'center', padding: 12 }}>
          <Spinner size={24} />
        </div>
      </AuthFrame>
    );
  }
  if (!pending.data) {
    const expired = pending.error instanceof ApiError && pending.error.status === 410;
    return (
      <AuthFrame title="Criar conta" subtitle={expired ? 'A tentativa expirou.' : 'Não foi possível continuar.'}>
        <p className="muted">
          {expired ? 'Passaram mais de 10 minutos, ou você já criou a conta. ' : ''}Entre com o Google de novo para recomeçar.
        </p>
        <p className="auth-switch">
          <Link to="/login">Voltar ao login</Link>
        </p>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title="Criar conta" subtitle="Falta só confirmar o aviso de privacidade.">
      <form className="form-grid" onSubmit={submit} noValidate>
        {formError && (
          <div className="form-error" role="alert">
            {formError}
          </div>
        )}
        <p>
          Vamos criar a sua conta com a conta Google <strong>{pending.data.email}</strong>, em nome de <strong>{pending.data.name}</strong>.
          Nada foi criado ainda.
        </p>
        <PrivacyConsent checked={accepted} onChange={setAccepted} error={error} />
        <button className="btn btn-navy btn-block" type="submit" disabled={busy}>
          {busy ? <Spinner /> : null} Criar conta
        </button>
        <button className="btn btn-outline btn-block" type="button" onClick={() => void cancel()} disabled={busy}>
          Cancelar
        </button>
      </form>
    </AuthFrame>
  );
}
