import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { jsonError, renderWithProviders, stubApi } from '../test/utils';
import { MaterialsTab } from './MaterialsTab';

const mat = (over: Record<string, unknown> = {}) => ({
  id: 1, subjectId: 1, folders: [], fileName: 'ementa.pdf', mimeType: 'application/pdf', size: 2048, status: 'ok', chunks: 3, createdAt: '2026-11-06T12:00:00.000Z', ...over,
});
const list = (items: unknown[] = [], over: Record<string, unknown> = {}) => ({ items, usedBytes: 1572864, quotaBytes: 104857600, ...over });
const zip = () => new File(['PK'], 'materiais.zip', { type: 'application/zip' });

describe('MaterialsTab', () => {
  it('mostra o estado vazio, o uso e o botão de enviar', async () => {
    stubApi({ 'GET /api/subjects/1/materials': list() });
    renderWithProviders(<MaterialsTab subjectId={1} />);
    expect(await screen.findByText('Nenhum material enviado')).toBeInTheDocument();
    expect(screen.getByText('1,5 MB de 100 MB')).toBeInTheDocument();
    // o texto não promete que os arquivos "ficam só" na conta: trechos vão ao serviço de IA quando o Tutor usa uma IA real
    expect(screen.getByText(/trechos deles que combinam com a sua pergunta vão ao serviço de IA/)).toBeInTheDocument();
    expect(screen.queryByText(/ficam só na sua conta/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar .zip' })).toBeEnabled();
    expect(screen.getByLabelText('Arquivo .zip dos materiais')).toHaveAttribute('accept', '.zip,application/zip');
  });

  it('envia o .zip, avisa e recarrega a lista', async () => {
    let loaded = false;
    const api = stubApi({
      'GET /api/subjects/1/materials': () => list(loaded ? [mat()] : []),
      'POST /api/subjects/1/materials': () => {
        loaded = true;
        return new Response(JSON.stringify({ added: 2, replaced: 1, skipped: ['a.exe'] }), { status: 201 });
      },
    });
    renderWithProviders(<MaterialsTab subjectId={1} />);
    await screen.findByText('Nenhum material enviado');
    const file = zip();
    await userEvent.upload(screen.getByLabelText('Arquivo .zip dos materiais'), file);
    expect(await screen.findByText('2 arquivo(s) adicionado(s), 1 atualizado(s), 1 ficaram de fora.')).toBeInTheDocument();
    const post = api.fn.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(String(post[0])).toBe('/api/subjects/1/materials');
    expect(post[1]!.body).toBe(file);
    expect(post[1]!.headers).toMatchObject({ 'Content-Type': 'application/zip' });
    expect(await screen.findByText('ementa.pdf')).toBeInTheDocument();
  });

  it('mostra o erro 413 em um alerta', async () => {
    stubApi({
      'GET /api/subjects/1/materials': list(),
      'POST /api/subjects/1/materials': () => jsonError(413, 'payload_too_large', 'Arquivo maior que a cota.'),
    });
    renderWithProviders(<MaterialsTab subjectId={1} />);
    await screen.findByText('Nenhum material enviado');
    await userEvent.upload(screen.getByLabelText('Arquivo .zip dos materiais'), zip());
    expect(await screen.findByRole('alert')).toHaveTextContent('Arquivo maior que a cota.');
  });

  it('agrupa por pasta, mostra status e o link Abrir', async () => {
    stubApi({
      'GET /api/subjects/1/materials': list([
        mat({ id: 1, fileName: 'ementa.pdf' }),
        mat({ id: 2, folders: ['Semana 1', 'Slides'], fileName: 'aula.pptx', status: 'skipped' }),
        mat({ id: 3, folders: ['Semana 1', 'Slides'], fileName: 'quebrado.docx', status: 'failed' }),
      ]),
    });
    renderWithProviders(<MaterialsTab subjectId={1} />);
    await screen.findByText('ementa.pdf');
    expect(screen.getByRole('heading', { name: 'Arquivos soltos' })).toBeInTheDocument();
    const slides = within(screen.getByRole('list', { name: 'Semana 1 / Slides' }));
    expect(slides.getAllByRole('listitem')).toHaveLength(2);
    expect(slides.getByText('Sem texto')).toBeInTheDocument();
    expect(slides.getByText('Não foi lido')).toBeInTheDocument();
    expect(screen.getByText('Tutor usa')).toBeInTheDocument();
    const abrir = screen.getAllByRole('link', { name: 'Abrir' })[0];
    expect(abrir).toHaveAttribute('href', '/api/materials/1/file');
    expect(abrir).toHaveAttribute('target', '_blank');
    expect(abrir).toHaveAttribute('rel', 'noopener');
  });

  it('apagar um item pede confirmação e chama o DELETE', async () => {
    const api = stubApi({ 'GET /api/subjects/1/materials': list([mat()]), 'DELETE /api/materials/1': null });
    renderWithProviders(<MaterialsTab subjectId={1} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Apagar arquivo: ementa.pdf' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Apagar' }));
    await waitFor(() => expect(api.called('DELETE /api/materials/1')).toHaveLength(1));
  });

  it('apagar todos pede confirmação e chama o DELETE da disciplina', async () => {
    const api = stubApi({ 'GET /api/subjects/1/materials': list([mat()]), 'DELETE /api/subjects/1/materials': null });
    renderWithProviders(<MaterialsTab subjectId={1} />);
    await userEvent.click(await screen.findByRole('button', { name: /Apagar todos/ }));
    expect(api.called('DELETE /api/subjects/1/materials')).toHaveLength(0);
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Apagar todos' }));
    await waitFor(() => expect(api.called('DELETE /api/subjects/1/materials')).toHaveLength(1));
  });

  it('mostra "Lendo para o Tutor…" e refaz a consulta enquanto há item pendente', async () => {
    let n = 0;
    stubApi({ 'GET /api/subjects/1/materials': () => list([mat({ status: ++n < 2 ? 'pending' : 'ok' })]) });
    renderWithProviders(<MaterialsTab subjectId={1} />);
    expect(await screen.findByText('Lendo para o Tutor…')).toBeInTheDocument();
    expect(await screen.findByText('Tutor usa', undefined, { timeout: 4000 })).toBeInTheDocument();
  });
});
