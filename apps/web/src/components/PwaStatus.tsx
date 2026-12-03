import { RefreshCw, WifiOff } from 'lucide-react';
import { applyUpdate, usePwa } from '../lib/pwa';

/**
 * Faixa no topo do app: avisa quando está sem conexão (dados guardados, só leitura) e quando há uma versão nova.
 * Fica fora das rotas para aparecer em todas as telas, inclusive no login.
 */
export function PwaStatus() {
  const { online, updateReady } = usePwa();
  if (online && !updateReady) return null;
  return (
    <div className="pwa-status">
      {!online && (
        <div className="pwa-bar pwa-offline" role="status">
          <WifiOff size={16} aria-hidden />
          <span>
            <strong>Sem conexão.</strong> Você vê os dados guardados neste aparelho; para salvar alterações, conecte-se.
          </span>
        </div>
      )}
      {updateReady && (
        <div className="pwa-bar pwa-update" role="status">
          <RefreshCw size={16} aria-hidden />
          <span>Há uma versão nova do EduMind.</span>
          <button className="btn btn-sm pwa-update-btn" onClick={applyUpdate}>
            Atualizar
          </button>
        </div>
      )}
    </div>
  );
}
