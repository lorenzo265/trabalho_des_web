import { CheckCircle2, Download, Share, Smartphone } from 'lucide-react';
import { promptInstall, usePwa } from '../lib/pwa';
import { useToast } from './ui/Toast';

/** Cartão do Perfil para instalar o app na tela inicial (o caminho muda conforme o aparelho e o navegador). */
export function InstallCard() {
  const { canInstall, installed, ios } = usePwa();
  const toast = useToast();

  async function install() {
    if (await promptInstall()) toast.show('EduMind instalado! Ele aparece na tela inicial.');
  }

  return (
    <section className="card install-card" aria-labelledby="h-install">
      <span className="install-icon" aria-hidden>
        <Smartphone size={22} />
      </span>
      {/* Largura mínima do texto: em tela estreita o botão desce para a linha de baixo em vez de espremer o texto. */}
      <div style={{ flex: 1, minWidth: '14rem' }}>
        <h2 id="h-install">App na tela inicial</h2>
        {installed ? (
          <p className="muted small row-wrap" style={{ gap: 6 }}>
            <CheckCircle2 size={16} aria-hidden /> O EduMind está instalado neste aparelho.
          </p>
        ) : canInstall ? (
          <p className="muted small">Abre pelo ícone, em tela cheia, e mostra seus dados guardados mesmo sem internet.</p>
        ) : ios ? (
          <p className="muted small">
            No Safari, toque em <Share size={14} aria-label="Compartilhar" style={{ verticalAlign: '-2px' }} /> <strong>Compartilhar</strong> e
            depois em <strong>Adicionar à Tela de Início</strong>.
          </p>
        ) : (
          <p className="muted small">
            No menu do navegador, escolha <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong>.
          </p>
        )}
      </div>
      {canInstall && !installed && (
        <button className="btn btn-primary btn-sm" onClick={() => void install()}>
          <Download size={16} /> Instalar app
        </button>
      )}
    </section>
  );
}
