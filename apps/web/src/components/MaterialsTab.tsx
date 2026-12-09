import type { Material, MaterialStatus } from '@edumind/contracts';
import { File, FileText, FolderOpen, Image, Presentation, Trash2, Upload } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { useDeleteAllMaterials, useDeleteMaterial, useMaterials, useUploadMaterials } from '../lib/materials';
import { Empty, ErrorState, SkeletonList, Spinner } from './ui/bits';
import { useConfirm } from './ui/Confirm';
import { useToast } from './ui/Toast';

const STATUS: Record<MaterialStatus, { label: string; badge: string }> = {
  pending: { label: 'Lendo para o Tutor…', badge: 'badge-warning' },
  ok: { label: 'Tutor usa', badge: 'badge-success' },
  skipped: { label: 'Sem texto', badge: '' },
  failed: { label: 'Não foi lido', badge: 'badge-danger' },
};

/** Tamanho em KB/MB com vírgula decimal. */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const f = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 0 });
  if (n < 1024 * 1024) return `${f(n / 1024)} KB`;
  return `${f(n / (1024 * 1024))} MB`;
}

function iconFor(m: Material) {
  const name = m.fileName.toLowerCase();
  if (m.mimeType.startsWith('image/')) return Image;
  if (/\.(pptx?|odp)$/.test(name) || m.mimeType.includes('presentation')) return Presentation;
  if (/\.(pdf|docx?|txt|html?|md|odt|rtf)$/.test(name) || m.mimeType === 'application/pdf' || m.mimeType.startsWith('text/')) return FileText;
  return File;
}

function group(items: Material[]): [string, Material[]][] {
  const map = new Map<string, Material[]>();
  for (const m of items) {
    const k = m.folders.length ? m.folders.join(' / ') : 'Arquivos soltos';
    map.set(k, [...(map.get(k) ?? []), m]);
  }
  return [...map.entries()];
}

/** Aba "Materiais": envio do .zip baixado pelo favorito, lista por pasta e remoção. */
export function MaterialsTab({ subjectId }: { subjectId: number }) {
  const materials = useMaterials(subjectId);
  const upload = useUploadMaterials(subjectId);
  const del = useDeleteMaterial(subjectId);
  const delAll = useDeleteAllMaterials(subjectId);
  const confirm = useConfirm();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    upload.mutate(file, {
      onSuccess: (r) => {
        const parts = [`${r.added} arquivo(s) adicionado(s)`];
        if (r.replaced > 0) parts.push(`${r.replaced} atualizado(s)`);
        if (r.skipped.length > 0) parts.push(`${r.skipped.length} ficaram de fora`);
        toast.show(parts.join(', ') + '.');
      },
      onError: (err) => setError(err instanceof Error && err.message ? err.message : 'Não foi possível enviar o arquivo.'),
    });
  }

  async function onDelete(m: Material) {
    const ok = await confirm({ title: 'Apagar arquivo?', message: `"${m.fileName}" será removido da sua conta e o Tutor deixa de usá-lo.`, confirmLabel: 'Apagar', danger: true });
    if (!ok) return;
    del.mutate(m.id, { onError: (e) => toast.error(e) });
  }

  async function onDeleteAll() {
    const ok = await confirm({ title: 'Apagar todos os materiais?', message: 'Todos os arquivos desta disciplina serão removidos da sua conta. Isso não pode ser desfeito.', confirmLabel: 'Apagar todos', danger: true });
    if (!ok) return;
    delAll.mutate(undefined, { onSuccess: () => toast.show('Materiais apagados.'), onError: (e) => toast.error(e) });
  }

  if (materials.isLoading) return <SkeletonList n={3} h={64} />;
  if (materials.isError) return <ErrorState error={materials.error} onRetry={() => void materials.refetch()} />;
  const { items, usedBytes, quotaBytes } = materials.data!;

  const sendButton = (label: string, outline = false) => (
    <button type="button" className={`btn ${outline ? 'btn-outline' : 'btn-primary'}`} disabled={upload.isPending} onClick={() => input.current?.click()}>
      {upload.isPending ? <Spinner /> : <Upload size={18} />} {upload.isPending ? 'Enviando…' : label}
    </button>
  );

  return (
    <section className="card stack materials" aria-labelledby="h-materials">
      <div className="card-title card-title-wrap">
        <h2 id="h-materials" className="row" style={{ gap: 8 }}>
          <FolderOpen size={18} aria-hidden /> Materiais
        </h2>
        <span className="small muted">
          {formatBytes(usedBytes)} de {formatBytes(quotaBytes)}
        </span>
      </div>
      <input ref={input} type="file" hidden accept=".zip,application/zip" aria-label="Arquivo .zip dos materiais" onChange={onPick} />
      {error && (
        <div className="materials-error" role="alert">
          {error}
        </div>
      )}
      {items.length === 0 ? (
        <Empty icon={<FolderOpen size={26} />} title="Nenhum material enviado" action={sendButton('Enviar .zip')}>
          Envie o .zip desta disciplina que o favorito "EduMind ← LEX" baixou (Baixar materiais). Os arquivos ficam guardados na sua conta. Quando o Tutor usa uma IA real, trechos deles que combinam com a sua pergunta vão ao serviço de IA para ele responder; você pode desligar isso no Tutor ou no Perfil.
        </Empty>
      ) : (
        <>
          {group(items).map(([folder, list], i) => (
            <div key={folder}>
              <h3 id={`mat-folder-${i}`} className="materials-folder">
                {folder}
              </h3>
              <ul className="materials-list" aria-labelledby={`mat-folder-${i}`}>
                {list.map((m) => {
                  const Icon = iconFor(m);
                  const st = STATUS[m.status];
                  return (
                    <li key={m.id} className="materials-item">
                      <Icon size={20} aria-hidden className="materials-icon" />
                      <div className="materials-body">
                        <div className="materials-name">{m.fileName}</div>
                        <div className="row-wrap small muted">
                          <span>{formatBytes(m.size)}</span>
                          <span className={`badge ${st.badge}`}>{st.label}</span>
                          <a href={`/api/materials/${m.id}/file`} target="_blank" rel="noopener">
                            Abrir
                          </a>
                        </div>
                      </div>
                      <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Apagar arquivo: ${m.fileName}`} onClick={() => void onDelete(m)}>
                        <Trash2 size={16} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          <div className="row-wrap">
            {sendButton('Enviar outro .zip', true)}
            <button type="button" className="btn btn-ghost" onClick={() => void onDeleteAll()} disabled={delAll.isPending}>
              <Trash2 size={18} /> Apagar todos
            </button>
          </div>
        </>
      )}
    </section>
  );
}
