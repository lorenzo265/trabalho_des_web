import { collectFromLex, fetchApi, friendlyError, importUrl, type LexReading } from './lex-collect';
import { attachmentDownloader, lexGetter, listCourseMaterials, packCourse } from './lex-materials';

/**
 * Código do favorito "EduMind ← LEX". O build do app web empacota este arquivo (esbuild, IIFE) e o transforma em um
 * link `javascript:` com o endereço do EduMind no lugar de `__EDUMIND_ORIGIN__`. Roda na página do LEX, com o aluno
 * logado: lê os dados pela API do próprio LEX e abre o EduMind com o resultado para o aluno conferir e importar.
 * Depois oferece "Baixar materiais": monta um .zip por disciplina no próprio navegador (os arquivos não passam pelo
 * EduMind). Só lê (GET). Não usa innerHTML: todo texto entra como `textContent`.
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
  const bar = document.createElement('div');
  Object.assign(bar.style, { display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '10px' });
  box.append(title, text, bar);
  document.body.appendChild(box);
  return {
    say(message: string) {
      text.textContent = message;
    },
    /** Botões no aviso (substitui os anteriores). */
    actions(buttons: { label: string; primary?: boolean; onClick: (b: HTMLButtonElement) => void }[]) {
      bar.replaceChildren(
        ...buttons.map(({ label, primary, onClick }) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = label;
          Object.assign(b.style, {
            font: 'inherit',
            padding: '7px 12px',
            borderRadius: '8px',
            border: primary ? '0' : '1px solid rgba(255,255,255,.5)',
            background: primary ? '#FBBF24' : 'transparent',
            color: primary ? '#14213D' : '#fff',
            fontWeight: '600',
            cursor: 'pointer',
          });
          b.onclick = () => onClick(b);
          return b;
        }),
      );
    },
    close(afterMs = 0) {
      setTimeout(() => box.remove(), afterMs);
    },
  };
}

type Notice = ReturnType<typeof notice>;

function saveZip(parts: Uint8Array[], fileName: string): void {
  const url = URL.createObjectURL(new Blob(parts as BlobPart[], { type: 'application/zip' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 120_000);
}

/** Lê os materiais de cada disciplina e salva um .zip por disciplina (na pasta Downloads). */
async function downloadMaterials(reading: LexReading, box: Notice): Promise<void> {
  const base = location.origin;
  const get = lexGetter(base);
  let zips = 0;
  let items = 0;
  let skipped = 0;
  box.actions([]);
  try {
    for (const [i, c] of reading.courses.entries()) {
      const where = `${c.name} (${i + 1} de ${reading.courses.length})`;
      box.say(`Lendo os materiais de ${where}…`);
      const m = await listCourseMaterials(get, c, (n) => box.say(`Lendo os materiais de ${where} · ${n} itens…`));
      const r = await packCourse(m, attachmentDownloader(base, c.externalId), saveZip, (msg) => box.say(msg));
      zips += r.zips.length;
      items += r.zips.reduce((n, z) => n + z.files, 0);
      skipped += r.skipped.length;
    }
    box.say(
      `Pronto: ${zips} pacote(s) .zip com ${items} itens, na pasta Downloads.` +
        (skipped ? ` ${skipped} ficaram de fora (vídeos ou arquivos grandes): veja o LEIA-ME de cada pacote.` : '') +
        ' Se o navegador perguntou se pode baixar vários arquivos, clique em Permitir.',
    );
  } catch (err) {
    box.say(friendlyError(err));
  }
  box.actions([{ label: 'Fechar', onClick: () => box.close() }]);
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
    if (tab && !tab.closed) {
      tab.location.href = url;
      box.say(`Pronto: ${reading.courses.length} disciplina(s). O EduMind abriu em outra aba para você conferir e importar.`);
      box.actions([
        { label: 'Baixar materiais (.zip)', primary: true, onClick: () => void downloadMaterials(reading, box) },
        { label: 'Fechar', onClick: () => box.close() },
      ]);
    } else {
      // Sem aba nova (bloqueador de pop-up): segue para o EduMind nesta aba.
      box.say(`Pronto: ${reading.courses.length} disciplina(s). Abrindo o EduMind para você conferir e importar.`);
      location.href = url;
    }
  } catch (err) {
    tab?.close();
    box.say(friendlyError(err));
    box.close(12_000);
  } finally {
    w[FLAG] = false;
  }
}

void main(__EDUMIND_ORIGIN__);
