import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { vi } from 'vitest';
import { PublicOnly, RequireAuth, safeFrom } from './guards';

let auth: { user: object | null; loading: boolean } = { user: null, loading: false };
vi.mock('./auth', () => ({ useAuth: () => auth }));

function Where() {
  const l = useLocation();
  return <output data-testid="where">{`${l.pathname} from=${(l.state as { from?: string } | null)?.from ?? '-'}`}</output>;
}

function app(entry: string | { pathname: string; state?: unknown }) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route element={<PublicOnly />}>
          <Route path="/login" element={<Where />} />
        </Route>
        <Route element={<RequireAuth />}>
          <Route path="*" element={<Where />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('guardas de rota', () => {
  it('sem login, a tela protegida manda para o login lembrando de onde veio', () => {
    auth = { user: null, loading: false };
    app('/importar-lex');
    expect(screen.getByTestId('where')).toHaveTextContent('/login from=/importar-lex');
  });

  it('depois de entrar, volta para a tela que tinha pedido (e não para o Início)', () => {
    auth = { user: { id: 1 }, loading: false };
    app({ pathname: '/login', state: { from: '/importar-lex' } });
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/importar-lex/);
  });

  it('só aceita caminhos do próprio app', () => {
    expect(safeFrom({ from: '/calendario' })).toBe('/calendario');
    for (const bad of [null, undefined, {}, { from: 'https://mal.com' }, { from: '//mal.com' }, { from: '/login' }, { from: 3 }]) {
      expect(safeFrom(bad)).toBe('/');
    }
  });
});
