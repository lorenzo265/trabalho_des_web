import { Copy, Star } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { bookmarkletHref } from '../lib/lexImport';
import { useToast } from './ui/Toast';

/**
 * Botão para ARRASTAR até a barra de favoritos: vira o favorito "EduMind ← LEX". O React bloqueia `href` com
 * `javascript:` nas props, então o endereço é posto direto no elemento. Clicar aqui no EduMind não faz nada
 * (o favorito só funciona na página do LEX).
 */
export function LexBookmarklet() {
  const link = useRef<HTMLAnchorElement>(null);
  const toast = useToast();
  const href = useMemo(() => bookmarkletHref(), []);

  useEffect(() => {
    link.current?.setAttribute('href', href);
  }, [href]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(href);
      toast.show('Código copiado. Crie um favorito e cole o código no lugar do endereço.');
    } catch {
      toast.error(null, 'Não deu para copiar aqui. Arraste o botão para a barra de favoritos.');
    }
  }

  return (
    <div className="bookmarklet">
      <div className="row-wrap" style={{ gap: 8, alignItems: 'center' }}>
        <a
          ref={link}
          className="btn btn-primary btn-sm bookmarklet-link"
          draggable
          title="Arraste para a barra de favoritos"
          onClick={(e) => {
            e.preventDefault();
            toast.show('Arraste este botão para a barra de favoritos. Ele funciona na página do LEX, não aqui.');
          }}
        >
          <Star size={16} aria-hidden /> EduMind ← LEX
        </a>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void copy()}>
          <Copy size={16} aria-hidden /> Copiar código
        </button>
      </div>
      <ol className="small" style={{ margin: '8px 0 0', paddingLeft: 20, display: 'grid', gap: 4 }}>
        <li>
          Mostre a barra de favoritos (<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>B</kbd>; no Mac, <kbd>⌘</kbd>+<kbd>Shift</kbd>+<kbd>B</kbd>) e{' '}
          <strong>arraste</strong> o botão <strong>EduMind ← LEX</strong> para ela. Só uma vez.
        </li>
        <li>Abra o LEX e entre normalmente, com sua senha e o código do MFA.</li>
        <li>
          Com o LEX aberto, clique no favorito. Ele lê suas disciplinas, trabalhos e notas e abre o EduMind para você conferir e importar.
          Para atualizar, é só clicar de novo.
        </li>
        <li>
          Quer os arquivos das disciplinas? No aviso do favorito, no LEX, clique em <strong>Baixar materiais (.zip)</strong>: sai um .zip por
          disciplina, com as pastas iguais às do LEX, direto para a sua pasta Downloads.
        </li>
      </ol>
      <p className="muted small" style={{ marginTop: 6 }}>
        Sua senha e sua sessão do LEX não saem do seu navegador: o favorito só lê o LEX e você confere tudo antes de importar. No celular, use{' '}
        <em>Copiar código</em>, crie um favorito, troque o endereço dele pelo código e, no LEX, digite o nome do favorito na barra de endereço.
      </p>
    </div>
  );
}
