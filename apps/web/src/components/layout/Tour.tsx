import { Bot, BookOpen, GraduationCap, ListChecks } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Modal } from '../ui/Modal';

const STEPS: { icon: ReactNode; title: string; text: string }[] = [
  {
    icon: <GraduationCap size={32} />,
    title: 'Bem-vindo ao EduMind',
    text: 'O Hoje mostra o que você precisa entregar, por prazo, e as provas que você informou. Nada de procurar no LEX.',
  },
  {
    icon: <BookOpen size={32} />,
    title: 'Traga os dados do LEX',
    text: 'Em Trabalhos, use o favorito "EduMind ← LEX" para trazer matérias, trabalhos e notas. O app só lê: nada muda na faculdade.',
  },
  {
    icon: <ListChecks size={32} />,
    title: 'A trilha de cada trabalho',
    text: 'Cada trabalho tem uma trilha em sete etapas, do enunciado à entrega. Você pula o que quiser, e o app guarda o caminho para você.',
  },
  {
    icon: <Bot size={32} />,
    title: 'Um Tutor que ensina',
    text: 'O Tutor explica a matéria e comenta o que você fez, mas não escreve nem resolve o trabalho por você. Se travar, ele sobe a ajuda em degraus.',
  },
];

/** Apresentação de 4 passos exibida uma vez por usuário (e sob demanda no Perfil). */
export function Tour({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(0);
  const step = STEPS[i]!;
  const last = i === STEPS.length - 1;
  return (
    <Modal
      title="Primeiros passos"
      onClose={onClose}
      actions={
        <>
          <button className="btn btn-ghost" onClick={onClose}>
            Pular
          </button>
          <button className="btn btn-primary" onClick={() => (last ? onClose() : setI(i + 1))}>
            {last ? 'Começar' : 'Próximo'}
          </button>
        </>
      }
    >
      <div className="empty" style={{ padding: '8px 0 0' }}>
        <div className="empty-icon" style={{ width: 72, height: 72, borderRadius: 22 }}>
          {step.icon}
        </div>
        <h3 style={{ fontSize: '1.125rem' }}>{step.title}</h3>
        <p>{step.text}</p>
        <div className="row" style={{ justifyContent: 'center', gap: 6 }} aria-label={`Passo ${i + 1} de ${STEPS.length}`}>
          {STEPS.map((_, n) => (
            <span key={n} className="dot" style={{ width: n === i ? 22 : 8, height: 8, borderRadius: 8, background: n === i ? 'var(--primary)' : 'var(--border-strong)' }} />
          ))}
        </div>
      </div>
    </Modal>
  );
}
