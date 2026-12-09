import { render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { vi } from 'vitest';
import { App } from './App';

// A tela real não importa aqui: só para onde as rotas levam.
vi.mock('./guards', async () => {
  const { Outlet } = await import('react-router-dom');
  return { PublicOnly: Outlet, RequireAuth: Outlet, RequireAdmin: Outlet };
});
vi.mock('../components/layout/AppShell', async () => {
  const { Outlet } = await import('react-router-dom');
  return { AppShell: Outlet };
});
vi.mock('../components/PwaStatus', () => ({ PwaStatus: () => null }));
vi.mock('../pages/Lessons', () => ({ LessonsPage: () => <h1>Tela Trabalhos</h1> }));

function Where() {
  const l = useLocation();
  return <output data-testid="where">{`${l.pathname}${l.search}${l.hash}`}</output>;
}

function open(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <App />
      <Where />
    </MemoryRouter>,
  );
}

describe('rota de Trabalhos (a antiga Aulas, ADR 0004)', () => {
  it('/trabalhos abre a página', async () => {
    open('/trabalhos');
    expect(await screen.findByText('Tela Trabalhos')).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent('/trabalhos');
  });

  it('/aulas (favoritos do PWA) leva para /trabalhos, sem perder a busca nem o trecho da URL', async () => {
    open('/aulas?x=1#abc');
    expect(await screen.findByText('Tela Trabalhos')).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent('/trabalhos?x=1#abc');
  });
});
