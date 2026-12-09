/**
 * Caixa obrigatória "Li o aviso de privacidade", usada no cadastro e na criação de conta pelo Google. O aviso abre em
 * outra aba para o aluno não perder o que já digitou.
 */
export function PrivacyConsent({
  checked,
  onChange,
  error,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  error?: string | null;
}) {
  return (
    <div className="field">
      <label className="checkrow" htmlFor="accept-privacy">
        <input
          id="accept-privacy"
          type="checkbox"
          className="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-invalid={!!error || undefined}
          aria-describedby={error ? 'accept-privacy-error' : undefined}
        />
        <span className="checkrow-text">
          Li o{' '}
          <a href="/privacidade" target="_blank" rel="noopener noreferrer">
            aviso de privacidade
          </a>
        </span>
      </label>
      {error && (
        <span className="field-error" id="accept-privacy-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
