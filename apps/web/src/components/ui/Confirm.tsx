import { createContext, useCallback, useContext, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Modal } from './Modal';

/** Campo de texto pedido junto com a confirmação (ex.: a senha para apagar a conta). */
interface InputSpec {
  label: string;
  type?: 'text' | 'password' | 'email';
  autoComplete?: string;
  placeholder?: string;
}

interface Options {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}

/**
 * Sem `input`: devolve `true` ao confirmar e `false` ao cancelar.
 * Com `input`: devolve o texto digitado ao confirmar (o botão só habilita com algo digitado) e `null` ao cancelar.
 */
type ConfirmFn = {
  (o: Options & { input: InputSpec }): Promise<string | null>;
  (o: Options): Promise<boolean>;
};

const ConfirmContext = createContext<ConfirmFn | null>(null);

type Answer = boolean | string | null;

function ConfirmDialog({ opts, finish }: { opts: Options & { input?: InputSpec }; finish: (a: Answer) => void }) {
  // O valor digitado mora aqui (e não no provedor), para digitar não refazer o efeito de foco do Modal.
  const [value, setValue] = useState('');
  const cancel = useCallback(() => finish(opts.input ? null : false), [finish, opts.input]);
  const ready = !opts.input || value.trim() !== '';

  function submit(e: FormEvent) {
    e.preventDefault();
    if (ready) finish(opts.input ? value : true);
  }

  return (
    <Modal
      title={opts.title}
      onClose={cancel}
      actions={
        <>
          <button className="btn btn-outline" type="button" onClick={cancel}>
            Cancelar
          </button>
          <button className={`btn ${opts.danger ? 'btn-danger' : 'btn-primary'}`} type="submit" form="confirm-form" disabled={!ready}>
            {opts.confirmLabel ?? 'Confirmar'}
          </button>
        </>
      }
    >
      <form id="confirm-form" className="form-grid" onSubmit={submit}>
        <p className="muted">{opts.message}</p>
        {opts.input && (
          <div className="field">
            <label htmlFor="confirm-input">{opts.input.label}</label>
            <input
              id="confirm-input"
              className="input"
              type={opts.input.type ?? 'text'}
              autoComplete={opts.input.autoComplete ?? 'off'}
              placeholder={opts.input.placeholder}
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </div>
        )}
      </form>
    </Modal>
  );
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [opts, setOpts] = useState<(Options & { input?: InputSpec }) | null>(null);
  const resolver = useRef<((a: Answer) => void) | null>(null);

  const confirm = useCallback((o: Options & { input?: InputSpec }) => {
    setOpts(o);
    return new Promise<Answer>((resolve) => {
      resolver.current = resolve;
    });
  }, []) as ConfirmFn;

  const finish = useCallback((a: Answer) => {
    resolver.current?.(a);
    resolver.current = null;
    setOpts(null);
  }, []);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {opts && <ConfirmDialog opts={opts} finish={finish} />}
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm fora do ConfirmProvider');
  return ctx;
}
