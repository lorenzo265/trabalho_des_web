import { HINT_LEVELS, LIMITS, TRACK_POLICY_INFO, type MessageIntent, type Track } from '@edumind/contracts';
import { Bot, LifeBuoy, PenLine, Send, Square, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Markdown } from './Markdown';
import { SkeletonList } from './ui/bits';
import { useInvalidateDomains, useThread, useTrackMutations } from '../lib/queries';
import { streamChat } from '../lib/sse';

interface Streaming {
  userText: string;
  userId?: number;
  assistant: string;
  doneId?: number;
  error?: string;
  intent: MessageIntent;
}

/** Quanto o Tutor pode ajudar agora: o degrau da Escada de dicas, com os pontos dos cinco degraus. */
function LadderStatus({ level }: { level: number }) {
  const step = HINT_LEVELS[Math.min(level, HINT_LEVELS.length - 1)]!;
  return (
    <div className="ladder" role="status" aria-label={`Escada de dicas: degrau ${step.level + 1} de ${HINT_LEVELS.length}, ${step.name}`}>
      <div className="ladder-dots" aria-hidden>
        {HINT_LEVELS.map((h) => (
          <i key={h.level} className={h.level <= level ? 'on' : ''} />
        ))}
      </div>
      <div className="small">
        <strong>{step.name}</strong> <span className="muted">· {step.what}</span>
      </div>
    </div>
  );
}

/**
 * A conversa do Tutor em modo trabalho (ADR 0005). Três botões, três intenções: perguntar (`conversar`), mostrar o que fez
 * (`tentativa`) e pedir o degrau seguinte da Escada de dicas (`mais_ajuda`, que o servidor só concede depois de uma tentativa).
 * Aqui não há cartão de proposta nem criação de conversa: ela é aberta pela trilha, uma por trabalho.
 */
export function WorkChat({ assignmentId, track }: { assignmentId: number; track: Track }) {
  const changed = useInvalidateDomains();
  const { openThread } = useTrackMutations(assignmentId);
  const [threadId, setThreadId] = useState<number | null>(track.threadId);
  const thread = useThread(threadId);
  const [text, setText] = useState('');
  const [streaming, setStreaming] = useState<Streaming | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const busy = streaming !== null && !streaming.error;
  const persisted = thread.data?.items ?? [];
  const sem = track.policy === 'sem_ia';

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
  }, [persisted.length, streaming?.assistant, streaming?.userText, streaming?.error]);
  useEffect(() => () => abortRef.current?.abort(), []);

  async function send(content: string, intent: MessageIntent) {
    const clean = content.trim();
    if (!clean || busy) return;
    setText('');
    setStreaming({ userText: clean, assistant: '', intent });
    try {
      let tid = threadId;
      if (tid === null) {
        tid = (await openThread.mutateAsync()).id;
        setThreadId(tid);
      }
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      let failed = false;
      let finished = false;
      await streamChat(
        tid,
        clean,
        {
          onUserMessage: (m) => setStreaming((s) => s && { ...s, userId: m.id }),
          onToken: (t) => setStreaming((s) => s && { ...s, assistant: s.assistant + t }),
          onDone: (m) => {
            finished = true;
            setStreaming((s) => s && { ...s, doneId: m.id });
          },
          onError: (e) => {
            failed = true;
            setStreaming((s) => s && { ...s, assistant: '', error: e.message });
          },
        },
        ctrl.signal,
        intent,
      );
      // O turno mexe na Escada de dicas e no registro: a trilha, o resumo e a conversa recarregam.
      await changed(['chat', 'tracks']);
      if (!failed && !finished && !ctrl.signal.aborted) {
        setStreaming((s) => s && { ...s, assistant: '', error: 'A resposta foi interrompida antes do fim. Tente de novo.' });
      } else if (!failed) {
        setStreaming(null);
      }
    } catch (e) {
      setStreaming((s) => s && { ...s, assistant: '', error: e instanceof Error ? e.message : 'Não foi possível enviar.' });
      void changed(['chat', 'tracks']);
    }
  }

  function stop() {
    abortRef.current?.abort();
    void changed(['chat', 'tracks']);
    setTimeout(() => setStreaming(null), 300);
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void send(text, 'conversar');
  };

  const shown = persisted.filter((m) => m.id !== streaming?.userId && m.id !== streaming?.doneId);
  const empty = shown.length === 0 && !streaming;

  return (
    <section id="tutor-do-trabalho" className="card chat work-chat" aria-label="Conversa com o Tutor sobre este trabalho">
      <div className="chat-context">
        <Bot size={18} aria-hidden />
        <span className="truncate small">Tutor em modo trabalho · {TRACK_POLICY_INFO[track.policy].label}</span>
      </div>
      {sem ? (
        <p className="muted" style={{ padding: 16 }}>
          {TRACK_POLICY_INFO.sem_ia.what} Para mudar, altere a política da atividade acima.
        </p>
      ) : (
        <>
          <LadderStatus level={track.hintLevel} />
          <div className="chat-scroll" aria-live="polite">
            {thread.isLoading && threadId !== null && <SkeletonList n={2} h={56} />}
            {empty && !thread.isLoading && (
              <p className="muted small" style={{ padding: '8px 4px' }}>
                Pergunte sobre a matéria do trabalho, ou mostre o que você já fez. O Tutor explica e comenta, mas não escreve nem resolve o que você vai entregar.
              </p>
            )}
            {shown.map((m) => (
              <div key={m.id} className={`bubble-row ${m.role}`}>
                <div className={`bubble ${m.role}`}>
                  {m.role === 'assistant' && <div className="bubble-who">Prof. Tutor IA</div>}
                  {m.role === 'assistant' ? <Markdown>{m.content}</Markdown> : <p style={{ whiteSpace: 'pre-wrap' }}>{m.content}</p>}
                </div>
              </div>
            ))}
            {streaming && (
              <>
                {!persisted.some((m) => m.id === streaming.userId) && (
                  <div className="bubble-row user">
                    <div className="bubble user">
                      <p style={{ whiteSpace: 'pre-wrap' }}>{streaming.userText}</p>
                    </div>
                  </div>
                )}
                {!streaming.error && !persisted.some((m) => m.id === streaming.doneId) && (
                  <div className="bubble-row assistant">
                    <div className="bubble assistant">
                      <div className="bubble-who">Prof. Tutor IA</div>
                      {streaming.assistant ? <Markdown>{streaming.assistant}</Markdown> : <span className="typing" role="status" aria-label="O Tutor está escrevendo"><i /> <i /> <i /></span>}
                    </div>
                  </div>
                )}
                {streaming.error && (
                  <div className="bubble-row assistant">
                    <div className="bubble assistant">
                      <div className="row" style={{ gap: 8, alignItems: 'flex-start', color: 'var(--danger)' }} role="alert">
                        <TriangleAlert size={18} style={{ flex: 'none', marginTop: 2 }} />
                        <span>{streaming.error}</span>
                      </div>
                      <div className="row-wrap" style={{ marginTop: 8 }}>
                        <button className="btn btn-outline btn-sm" onClick={() => { const { userText, intent } = streaming; setStreaming(null); void send(userText, intent); }}>
                          Tentar de novo
                        </button>
                        <button className="btn btn-ghost btn-sm" onClick={() => setStreaming(null)}>
                          Dispensar
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
            <div ref={endRef} />
          </div>

          <form className="composer work-composer" onSubmit={submit}>
            <label htmlFor="work-msg" className="sr-only">
              Sua mensagem sobre o trabalho
            </label>
            <textarea id="work-msg" className="textarea composer-input" rows={2} placeholder="Pergunte, ou cole o que você já fez…" value={text} onChange={(e) => setText(e.target.value)} maxLength={LIMITS.chatMessageMax} />
            <div className="work-actions">
              <button type="submit" className="btn btn-primary btn-sm" disabled={!text.trim() || busy}>
                <Send size={16} /> Perguntar
              </button>
              <button type="button" className="btn btn-outline btn-sm" disabled={!text.trim() || busy} onClick={() => void send(text, 'tentativa')} title="Conta como tentativa e libera o próximo degrau">
                <PenLine size={16} /> Mostrar minha tentativa
              </button>
              <button type="button" className="btn btn-outline btn-sm" disabled={busy || track.hintLevel >= 4} onClick={() => void send(text.trim() || 'Preciso de mais ajuda.', 'mais_ajuda')}>
                <LifeBuoy size={16} /> Preciso de mais ajuda
              </button>
              {busy && (
                <button type="button" className="btn btn-icon btn-sm stop" onClick={stop} aria-label="Parar resposta" title="Parar">
                  <Square size={16} fill="currentColor" />
                </button>
              )}
            </div>
          </form>
        </>
      )}
    </section>
  );
}
