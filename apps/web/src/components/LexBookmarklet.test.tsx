import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test/utils';
import { LexBookmarklet } from './LexBookmarklet';

describe('LexBookmarklet', () => {
  it('é um link para arrastar aos favoritos, com o código e este endereço', () => {
    renderWithProviders(<LexBookmarklet />);
    const link = screen.getByRole('link', { name: /EduMind ← LEX/ });
    expect(link.getAttribute('href')).toMatch(/^javascript:/);
    expect(decodeURIComponent(link.getAttribute('href')!)).toContain(JSON.stringify(window.location.origin));
    expect(link).toHaveAttribute('draggable', 'true');
    expect(screen.getByText(/arraste/i, { selector: 'strong' })).toBeInTheDocument();
  });

  it('clicar aqui no EduMind só explica que é para arrastar', async () => {
    renderWithProviders(<LexBookmarklet />);
    await userEvent.click(screen.getByRole('link', { name: /EduMind ← LEX/ }));
    expect(await screen.findByText(/Ele funciona na página do LEX, não aqui/)).toBeInTheDocument();
  });

  it('copia o código (para criar o favorito no celular)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<LexBookmarklet />);
    await user.click(screen.getByRole('button', { name: /copiar código/i }));
    expect(await navigator.clipboard.readText()).toMatch(/^javascript:/);
    expect(await screen.findByText(/Código copiado/)).toBeInTheDocument();
  });
});
