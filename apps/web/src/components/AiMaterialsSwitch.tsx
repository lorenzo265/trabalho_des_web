import { useUser } from '../app/auth';
import { useUpdateProfile } from '../lib/queries';
import { useToast } from './ui/Toast';

/**
 * Interruptor "enviar trechos dos meus materiais ao serviço de IA" (`users.ai_share_materials`). Desligado, o Tutor responde
 * sem ler os materiais. Vive no aviso do Tutor e no Perfil; os dois falam com o mesmo `PATCH /api/me`.
 */
export function AiMaterialsSwitch() {
  const user = useUser();
  const update = useUpdateProfile();
  const toast = useToast();
  return (
    <label className="checkrow ai-switch">
      <input
        type="checkbox"
        className="checkbox"
        checked={user.aiShareMaterials}
        disabled={update.isPending}
        onChange={(e) => update.mutate({ aiShareMaterials: e.target.checked }, { onError: (err) => toast.error(err) })}
      />
      <span className="checkrow-text">Enviar trechos dos meus materiais ao serviço de IA</span>
    </label>
  );
}
