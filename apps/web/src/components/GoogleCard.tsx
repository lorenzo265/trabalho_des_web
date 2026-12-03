import { CheckCircle2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useUser } from '../app/auth';
import { GOOGLE_CONNECT_URL, googleMessage } from '../lib/google';
import { useConfig } from '../lib/queries';
import { useToast } from './ui/Toast';

/**
 * Cartão do Perfil: conectar a conta Google para entrar pelo botão do Google. Quem já tem conta com senha conecta aqui,
 * logado (o login pelo Google nunca se liga sozinho a uma conta com o mesmo e-mail). Mostra o resultado de
 * `/perfil?google=<conectado|motivo>`, que é para onde a API volta depois do Google.
 */
export function GoogleCard() {
  const user = useUser();
  const config = useConfig();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const result = params.get('google');
  const shown = useRef<string | null>(null);

  useEffect(() => {
    if (!result || shown.current === result) return;
    shown.current = result;
    if (result === 'conectado') toast.show('Conta Google conectada. Agora você também entra pelo Google.');
    else toast.error(null, googleMessage(result) ?? 'Não foi possível conectar o Google.');
    setParams((p) => {
      p.delete('google');
      return p;
    }, { replace: true });
  }, [result, setParams, toast]);

  if (!user.google && !config.data?.googleEnabled) return null;

  return (
    <section className="card install-card" aria-labelledby="h-google">
      <span className="install-icon" aria-hidden>
        <span className="g-mark">G</span>
      </span>
      <div style={{ flex: 1, minWidth: '14rem' }}>
        <h2 id="h-google">Conta Google</h2>
        {user.google ? (
          <p className="muted small row-wrap" style={{ gap: 6 }}>
            <CheckCircle2 size={16} aria-hidden />
            {user.hasPassword
              ? 'Conectada: você entra com e-mail e senha ou pelo botão do Google.'
              : 'Conectada: sua conta foi criada pelo Google e entra pelo botão do Google.'}
          </p>
        ) : (
          <p className="muted small">Conecte para entrar com um toque, sem digitar a senha.</p>
        )}
      </div>
      {!user.google && (
        <a className="btn btn-outline btn-sm" href={GOOGLE_CONNECT_URL}>
          Conectar Google
        </a>
      )}
    </section>
  );
}
