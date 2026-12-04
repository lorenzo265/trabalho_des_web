import { collectFromLex, fetchApi, friendlyError, importUrl } from './lex-collect';

/**
 * Código do favorito "EduMind ← LEX". O build do app web empacota este arquivo (esbuild, IIFE) e o transforma em um
 * link `javascript:` com o endereço do EduMind no lugar de `__EDUMIND_ORIGIN__`. Roda na página do LEX, com o aluno
 * logado: lê os dados pela API do próprio LEX e abre o EduMind com o resultado para o aluno conferir e importar.
 * Só lê (GET). Não usa innerHTML: todo texto entra como `textContent`.
 */
declare const __EDUMIND_ORIGIN__: string;

const FLAG = '__edumindLexImport';

function notice() {
  const box = document.createElement('div');
  box.setAttribute('role', 'status');
  Object.assign(box.style, {
    position: 'fixed',
    zIndex: '2147483647',
    right: '16px',
    bottom: '16px',
    maxWidth: '360px',
    padding: '14px 16px',
    background: '#1B3A5F',
    color: '#fff',
    font: '14px/1.45 system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
    borderRadius: '12px',
    boxShadow: '0 10px 30px rgba(0,0,0,.35)',
  });
  const title = document.createElement('strong');
  title.textContent = 'EduMind';
  const text = document.createElement('div');
  box.append(title, text);
  document.body.appendChild(box);
  return {
    say(message: string) {
      text.textContent = message;
    },
    close(afterMs = 0) {
      setTimeout(() => box.remove(), afterMs);
    },
  };
}

async function main(edumind: string): Promise<void> {
  const w = window as unknown as Record<string, unknown>;
  if (w[FLAG]) return;
  w[FLAG] = true;
  const box = notice();
  // Abre a aba do EduMind já no clique (depois da leitura o navegador bloquearia a janela nova).
  const tab = window.open('', '_blank');
  if (tab) {
    tab.document.title = 'EduMind · lendo o LEX…';
    tab.document.body.textContent = 'Lendo suas disciplinas no LEX… esta aba abre o EduMind em seguida.';
  }
  try {
    box.say('Lendo suas disciplinas no LEX…');
    const reading = await collectFromLex(location.origin, fetchApi(), (done, total, course) => {
      box.say(total ? `Lendo ${Math.min(done + 1, total)} de ${total}: ${course ?? 'finalizando'}…` : 'Nenhuma disciplina em andamento.');
    });
    const url = importUrl(edumind, reading);
    box.say(`Pronto: ${reading.courses.length} disciplina(s). Abrindo o EduMind para você conferir e importar.`);
    box.close(6000);
    if (tab && !tab.closed) tab.location.href = url;
    else location.href = url;
  } catch (err) {
    tab?.close();
    box.say(friendlyError(err));
    box.close(12_000);
  } finally {
    w[FLAG] = false;
  }
}

void main(__EDUMIND_ORIGIN__);
