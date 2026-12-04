import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { Providers } from './app/providers';
import { captureLexReading } from './lib/lexImport';
import { initPwa } from './lib/pwa';
import './styles/tokens.css';
import './styles/base.css';
import './styles/ui.css';
import './styles/layout.css';
import './styles/pages.css';

// Antes de renderizar: o navegador pode oferecer a instalação logo no carregamento.
initPwa();
// Leitura do LEX vinda do favorito (#dados=…): guarda antes que o login, se preciso, troque o endereço.
captureLexReading();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Providers>
      <App />
    </Providers>
  </StrictMode>,
);
