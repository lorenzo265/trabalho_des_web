import { clearOfflineData } from './pwa';

/** Motivos que a API devolve em `/login?erro=` e `/perfil?google=` (ver apps/api/src/modules/auth/google-routes.ts). */
const MESSAGES: Record<string, string> = {
  google_indisponivel: 'O login com Google não está disponível agora.',
  google_cancelado: 'Login com Google cancelado.',
  google_expirou: 'A tentativa de entrar com Google expirou. Tente de novo.',
  google_falhou: 'Não foi possível entrar com Google. Tente de novo.',
  google_email: 'Sua conta Google não tem e-mail verificado.',
  google_email_cadastrado:
    'Este e-mail já tem cadastro com senha. Entre com e-mail e senha e conecte o Google em Perfil → Conta Google.',
  google_em_uso: 'Esta conta Google já está ligada a outro usuário do EduMind.',
  conta_desativada: 'Conta desativada. Fale com o administrador.',
  muitas_tentativas: 'Muitas contas novas criadas a partir desta rede. Tente de novo em alguns minutos.',
};

export const googleMessage = (code: string | null): string | null =>
  code ? (MESSAGES[code] ?? (code.startsWith('google_') ? MESSAGES.google_falhou! : null)) : null;

/** Começa o login no servidor (que redireciona ao Google). `next` = tela para voltar depois de entrar. */
export const googleLoginUrl = (next?: string): string =>
  next && next !== '/' ? `/api/auth/google?next=${encodeURIComponent(next)}` : '/api/auth/google';

/** Conectar o Google à conta já logada (Perfil). */
export const GOOGLE_CONNECT_URL = '/api/auth/google?conectar=1';

/**
 * Sai do app para o Google (navegação de página inteira). Antes, apaga os dados guardados no aparelho, como no login por
 * senha: quem entrar agora pode não ser a pessoa da última conta usada aqui.
 */
export async function goToGoogle(url: string): Promise<void> {
  await clearOfflineData();
  window.location.assign(url);
}
