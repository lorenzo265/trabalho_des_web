import { CheckCircle2, KeyRound, Link2Off, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { LexBookmarklet } from './LexBookmarklet';
import { useConfig, useConnectLex, useDisconnectLex, useLexSession } from '../lib/queries';
import { formatDateTime } from '../lib/dates';
import { Spinner } from './ui/bits';
import { useToast } from './ui/Toast';

/** O arquivo de sessão tem poucos KB; passar muito disso é arquivo errado. */
const MAX_BYTES = 90_000;

const readText = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });

/**
 * Conta do LEX, de dois jeitos:
 * 1. **Favorito "EduMind ← LEX" (recomendado):** o aluno entra no LEX normalmente e clica no favorito, que lê tudo no
 *    navegador dele e abre o EduMind para importar. Não instala nada e nenhuma sessão vem para o servidor.
 * 2. **Sincronização pelo servidor (avançado):** quem tem o projeto roda `npm run lex:login` e envia o arquivo de sessão;
 *    o servidor guarda a sessão cifrada e o botão Sincronizar lê o LEX enquanto ela valer.
 * Em nenhum dos dois a senha ou o MFA passam pelo EduMind.
 */
export function LexConnect() {
  const session = useLexSession();
  const connect = useConnectLex();
  const disconnect = useDisconnectLex();
  const toast = useToast();
  const config = useConfig();
  const lexUrl = config.data?.lexUrl ?? null;
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const s = session.data;

  async function onFile(file: File | undefined) {
    setError(null);
    if (!file) return;
    if (file.size > MAX_BYTES) return setError('Esse arquivo é grande demais para ser a sessão do LEX. Use o data/lex-session.json.');
    let state: unknown;
    try {
      state = JSON.parse(await readText(file));
    } catch {
      return setError('Não consegui ler o arquivo. Envie o data/lex-session.json gerado pelo `npm run lex:login`.');
    }
    connect.mutate(state, {
      onSuccess: () => toast.show('Conta do LEX conectada. Já pode sincronizar.'),
      onError: (e) => setError(e.message),
    });
    if (input.current) input.current.value = '';
  }

  const badge = !s ? null : !s.connected ? (
    <span className="badge">Não conectada</span>
  ) : s.status === 'expired' ? (
    <span className="badge badge-warning">Sessão vencida</span>
  ) : (
    <span className="badge badge-success">
      <CheckCircle2 size={14} aria-hidden /> Conectada
    </span>
  );

  return (
    <div className="lex-connect" style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
      <h3 style={{ fontSize: '1rem', margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
        <KeyRound size={16} aria-hidden /> Conta do LEX
      </h3>
      <p className="small" style={{ margin: '6px 0 8px' }}>
        <strong>Importar pelo favorito (recomendado):</strong> traz disciplinas, trabalhos, situação e notas direto do LEX, sem instalar nada.
      </p>
      <LexBookmarklet />
      {lexUrl && (
        <a className="btn btn-outline btn-sm" href={lexUrl} target="_blank" rel="noopener noreferrer" style={{ marginTop: 8 }}>
          Abrir o LEX
        </a>
      )}

      <details style={{ marginTop: 14 }} open={Boolean(s?.connected)}>
        <summary className="small" style={{ cursor: 'pointer' }}>
          Sincronização pelo servidor (avançado) {badge}
        </summary>
        {s?.connected && <p className="muted small" style={{ margin: '6px 0 0' }}>Sessão enviada em {formatDateTime(s.connectedAt!)}.</p>}
        {s?.status === 'expired' && (
          <p className="small" role="alert" style={{ marginTop: 6 }}>
            O LEX recusou a sua sessão (ela vence depois de um tempo). Entre no LEX de novo e envie o arquivo outra vez, ou use o favorito.
          </p>
        )}
        <ol className="small" style={{ margin: '6px 0 0', paddingLeft: 20, display: 'grid', gap: 4 }}>
          <li>
            No seu computador, com o projeto EduMind, rode <code>npm run lex:login</code>. Abre um navegador: entre no LEX com usuário, senha e MFA.
          </li>
          <li>
            Envie aqui o arquivo <code>data/lex-session.json</code> que ele gerou. Enquanto a sessão valer, o botão Sincronizar lê o LEX pelo servidor.
          </li>
        </ol>
        <p className="muted small" style={{ marginTop: 6 }}>
          Sua senha e o código do MFA nunca passam pelo EduMind. Guardamos só os cookies do LEX, cifrados, e o EduMind só lê (nada é alterado no LEX).
          Você pode desconectar quando quiser.
        </p>
        <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
          <input
            ref={input}
            type="file"
            accept="application/json,.json"
            hidden
            aria-label="Arquivo de sessão do LEX"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
          <button className="btn btn-outline btn-sm" disabled={connect.isPending} onClick={() => input.current?.click()}>
            {connect.isPending ? <Spinner /> : <Upload size={16} />} {s?.connected ? 'Enviar nova sessão' : 'Enviar arquivo de sessão'}
          </button>
          {s?.connected && (
            <button
              className="btn btn-outline btn-sm"
              disabled={disconnect.isPending}
              onClick={() => disconnect.mutate(undefined, { onSuccess: () => toast.show('Conta do LEX desconectada.'), onError: (e) => toast.error(e) })}
            >
              <Link2Off size={16} /> Desconectar
            </button>
          )}
        </div>
        {error && (
          <p className="field-error" role="alert" style={{ marginTop: 6 }}>
            {error}
          </p>
        )}
      </details>
    </div>
  );
}
