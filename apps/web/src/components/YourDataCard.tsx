import { Download, Trash2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth, useUser } from '../app/auth';
import { api, ApiError } from '../lib/api';
import { storage, studyTimerKey } from '../lib/storage';
import { useConfirm } from './ui/Confirm';
import { useToast } from './ui/Toast';

/**
 * Perfil → "Seus dados": baixar uma cópia (`GET /api/me/export`) e apagar a conta (`DELETE /api/me`, ADR 0002).
 * Conta com senha confirma com a senha; conta só do Google, digitando o próprio e-mail.
 */
export function YourDataCard() {
  const user = useUser();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();

  async function deleteAccount() {
    const byPassword = user.hasPassword;
    const how = byPassword ? 'Digite a sua senha para confirmar.' : `Digite o seu e-mail (${user.email}) para confirmar.`;
    let retry = '';
    for (;;) {
      const answer = await confirm({
        title: 'Apagar minha conta?',
        message:
          `${retry}Isso apaga a sua conta e tudo que ela guarda: disciplinas, tópicos, metas, sessões de estudo, conversas com o Tutor e os materiais enviados. ` +
          `Não dá para desfazer. Se quiser uma cópia, baixe os seus dados antes. ${how}`,
        confirmLabel: 'Apagar minha conta',
        danger: true,
        input: byPassword
          ? { label: 'Senha', type: 'password', autoComplete: 'current-password' }
          : { label: 'Seu e-mail', type: 'email', autoComplete: 'off' },
      });
      if (answer === null) return;
      try {
        await api.del('/me', byPassword ? { password: answer } : { email: answer });
        break;
      } catch (e) {
        if (e instanceof ApiError && e.code === 'wrong_confirmation') {
          retry = `${e.message} Tente de novo. `;
          continue;
        }
        toast.error(e);
        return;
      }
    }
    storage.remove(studyTimerKey(user.id));
    await logout(); // a sessão já acabou no servidor; isto limpa o que o aparelho guardou e volta ao login
    navigate('/login', { replace: true });
    toast.show('Conta apagada.');
  }

  return (
    <section className="card" aria-labelledby="h-data">
      <div className="card-title">
        <h2 id="h-data">Seus dados</h2>
      </div>
      <p className="muted small" style={{ marginTop: -6, marginBottom: 12 }}>
        Você pode levar uma cópia de tudo que o EduMind guarda de você ou apagar a conta. Veja o que é guardado e por quanto tempo no{' '}
        <Link to="/privacidade">aviso de privacidade</Link>.
      </p>
      <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
        <a className="btn btn-outline" href="/api/me/export" download>
          <Download size={18} /> Baixar meus dados
        </a>
        <button className="btn btn-danger-ghost" onClick={() => void deleteAccount()}>
          <Trash2 size={18} /> Apagar minha conta
        </button>
      </div>
    </section>
  );
}
