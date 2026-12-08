import type { Domain, Proposal } from '@edumind/contracts';
import { Check, CircleCheck, Clock, Lightbulb, TriangleAlert, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useProposalDecision } from '../lib/queries';
import { useToast } from './ui/Toast';

/** "vale até sexta, 30/10, às 14:30": quando a proposta expira. */
export function expiryLabel(iso: string): string {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' }).format(d);
  const time = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(d);
  return `${day.replace('-feira', '')}, às ${time}`;
}

/** Onde o aluno vê o que mudou: um link por tela afetada (a proposta só altera tópicos, metas e ajustes do plano). */
export function placesToSee(changed: readonly Domain[], subjectId: number | null): { to: string; label: string }[] {
  const out: { to: string; label: string }[] = [];
  if (changed.includes('plan_adjustments')) out.push({ to: '/plano', label: 'Ver no Plano de estudos' });
  if (changed.includes('topics')) out.push(subjectId ? { to: `/disciplinas/${subjectId}`, label: 'Ver na disciplina' } : { to: '/disciplinas', label: 'Ver em Disciplinas' });
  if (changed.includes('goals')) out.push({ to: '/', label: 'Ver no Início' });
  return out;
}

const WHAT: Record<Proposal['kind'], string> = {
  study_actions: 'Proposta do Tutor',
  plan_adjustment: 'Proposta do Tutor para o seu plano',
};

/**
 * Cartão de confirmação de uma proposta do Tutor. Nada muda até o aluno tocar em "Confirmar". O servidor é quem
 * diz em que estado a proposta está (aplicada, recusada, expirada, falhou): o cartão só mostra e envia a decisão.
 */
export function ProposalCard({ proposal, subjectId }: { proposal: Proposal; subjectId: number | null }) {
  const toast = useToast();
  const { confirm, reject } = useProposalDecision();
  const statusRef = useRef<HTMLDivElement>(null);
  const acted = useRef(false);
  const busy = confirm.isPending || reject.isPending;
  const { status } = proposal;

  // Os botões somem quando a decisão chega: leva o foco para o resultado, para quem usa teclado ou leitor de tela.
  useEffect(() => {
    if (status !== 'pending' && acted.current) {
      acted.current = false;
      statusRef.current?.focus();
    }
  }, [status]);

  function decide(kind: 'confirm' | 'reject') {
    acted.current = true;
    const m = kind === 'confirm' ? confirm : reject;
    m.mutate(proposal.id, {
      onError: (e) => {
        acted.current = false;
        // 409 (já decidida), 410 (expirou), 422 (não pôde ser aplicada): a lista recarrega e mostra o estado certo
        toast.error(e, 'Não foi possível concluir. Tente de novo.');
      },
    });
  }

  const titleId = `proposal-${proposal.id}-title`;
  const places = status === 'applied' ? placesToSee(proposal.changed, subjectId) : [];

  return (
    <div className="bubble-row">
      <article className={`proposal proposal-${status}`} aria-labelledby={titleId}>
        <div className="proposal-who">
          <Lightbulb size={14} aria-hidden /> {WHAT[proposal.kind]}
        </div>
        <h3 className="proposal-title" id={titleId}>
          {proposal.summary}
        </h3>
        {proposal.details.length > 0 && (
          <ul className="proposal-details" aria-label="O que vai mudar">
            {proposal.details.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        )}

        {status === 'pending' && (
          <>
            <p className="proposal-note small muted">
              <Clock size={14} aria-hidden /> Nada muda até você confirmar. Vale até {expiryLabel(proposal.expiresAt)}.
            </p>
            <div className="row-wrap proposal-actions">
              <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => decide('confirm')}>
                <Check size={16} aria-hidden /> Confirmar
              </button>
              <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => decide('reject')}>
                Agora não
              </button>
            </div>
          </>
        )}

        {status !== 'pending' && (
          <div className={`proposal-result proposal-result-${status}`} ref={statusRef} tabIndex={-1} role="status">
            {status === 'applied' && (
              <>
                <strong>
                  <CircleCheck size={16} aria-hidden /> Feito
                </strong>
                <span>O que está acima já foi aplicado.</span>
              </>
            )}
            {status === 'rejected' && (
              <>
                <strong>
                  <X size={16} aria-hidden /> Sem mudanças
                </strong>
                <span>Você escolheu não fazer isso agora.</span>
              </>
            )}
            {status === 'expired' && (
              <>
                <strong>
                  <Clock size={16} aria-hidden /> Esta proposta expirou
                </strong>
                <span>Nada foi mudado. Peça de novo ao Tutor se ainda quiser.</span>
              </>
            )}
            {status === 'failed' && (
              <>
                <strong>
                  <TriangleAlert size={16} aria-hidden /> Não foi possível fazer
                </strong>
                <span>{proposal.error ?? 'Algo mudou desde a proposta.'} Nada foi alterado.</span>
              </>
            )}
          </div>
        )}

        {places.length > 0 && (
          <div className="row-wrap proposal-links">
            {places.map((p) => (
              <Link key={p.to} to={p.to} className="btn btn-outline btn-sm">
                {p.label}
              </Link>
            ))}
          </div>
        )}
      </article>
    </div>
  );
}
