import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { jsonError, renderWithProviders, stubApi } from '../test/utils';
import { LexConnect } from './LexConnect';

const NOT_CONNECTED = { connected: false, status: null, connectedAt: null, checkedAt: null };
const CONNECTED = { connected: true, status: 'ok', connectedAt: '2026-11-30T12:00:00.000Z', checkedAt: null };
const sessionFile = (content: string) => new File([content], 'lex-session.json', { type: 'application/json' });

describe('LexConnect', () => {
  it('sem conexão mostra o passo a passo e envia o arquivo de sessão', async () => {
    let state: object = NOT_CONNECTED;
    const api = stubApi({
      'GET /api/lex/session': () => state,
      'POST /api/lex/session': () => ((state = CONNECTED), CONNECTED),
    });
    renderWithProviders(<LexConnect />);
    expect(await screen.findByText('Não conectada')).toBeInTheDocument();
    expect(screen.getByText(/npm run lex:login/)).toBeInTheDocument();

    const cookies = { cookies: [{ name: 'BbRouter', value: 'x', domain: 'lex.lasalle.edu.br', path: '/' }], origins: [] };
    await userEvent.upload(screen.getByLabelText('Arquivo de sessão do LEX'), sessionFile(JSON.stringify(cookies)));

    expect(await screen.findByText('Conectada')).toBeInTheDocument();
    expect(api.called('POST /api/lex/session')[0]!.body).toEqual(cookies);
    expect(screen.getByRole('button', { name: /desconectar/i })).toBeInTheDocument();
  });

  it('arquivo que não é JSON mostra o erro e não chama a API', async () => {
    const api = stubApi({ 'GET /api/lex/session': NOT_CONNECTED });
    renderWithProviders(<LexConnect />);
    await screen.findByText('Não conectada');
    await userEvent.upload(screen.getByLabelText('Arquivo de sessão do LEX'), sessionFile('isto não é json'));
    expect(await screen.findByRole('alert')).toHaveTextContent(/não consegui ler o arquivo/i);
    expect(api.called('POST /api/lex/session')).toHaveLength(0);
  });

  it('mostra o motivo quando o servidor recusa o arquivo', async () => {
    stubApi({
      'GET /api/lex/session': NOT_CONNECTED,
      'POST /api/lex/session': () => jsonError(400, 'lex_session_invalid', 'O arquivo não tem cookies de lex.lasalle.edu.br.'),
    });
    renderWithProviders(<LexConnect />);
    await screen.findByText('Não conectada');
    await userEvent.upload(screen.getByLabelText('Arquivo de sessão do LEX'), sessionFile('{"cookies":[]}'));
    expect(await screen.findByRole('alert')).toHaveTextContent('O arquivo não tem cookies de lex.lasalle.edu.br.');
  });

  it('sessão vencida pede para entrar de novo', async () => {
    stubApi({ 'GET /api/lex/session': { ...CONNECTED, status: 'expired', checkedAt: '2026-11-30T13:00:00.000Z' } });
    renderWithProviders(<LexConnect />);
    expect(await screen.findByText('Sessão vencida')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/entre no LEX de novo/i);
    expect(screen.getByRole('button', { name: /enviar nova sessão/i })).toBeInTheDocument();
  });

  it('desconectar apaga a sessão no servidor', async () => {
    let state: object = CONNECTED;
    const api = stubApi({
      'GET /api/lex/session': () => state,
      'DELETE /api/lex/session': () => ((state = NOT_CONNECTED), null),
    });
    renderWithProviders(<LexConnect />);
    await userEvent.click(await screen.findByRole('button', { name: /desconectar/i }));
    await waitFor(() => expect(screen.getByText('Não conectada')).toBeInTheDocument());
    expect(api.called('DELETE /api/lex/session')).toHaveLength(1);
  });
});
