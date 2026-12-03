import { GOOGLE_CONNECT_URL, googleLoginUrl, googleMessage } from './google';

describe('login com Google (front)', () => {
  it('monta o endereço que começa o login, com a tela de volta quando houver', () => {
    expect(googleLoginUrl()).toBe('/api/auth/google');
    expect(googleLoginUrl('/')).toBe('/api/auth/google');
    expect(googleLoginUrl('/disciplinas/3?aba=notas')).toBe('/api/auth/google?next=%2Fdisciplinas%2F3%3Faba%3Dnotas');
    expect(GOOGLE_CONNECT_URL).toBe('/api/auth/google?conectar=1');
  });

  it('traduz os motivos que a API devolve; motivo desconhecido do Google vira a mensagem genérica', () => {
    expect(googleMessage(null)).toBeNull();
    expect(googleMessage('google_cancelado')).toBe('Login com Google cancelado.');
    expect(googleMessage('google_email_cadastrado')).toMatch(/já tem cadastro com senha.*Perfil → Conta Google/);
    expect(googleMessage('conta_desativada')).toMatch(/desativada/);
    expect(googleMessage('google_algo_novo')).toBe('Não foi possível entrar com Google. Tente de novo.');
    expect(googleMessage('qualquer')).toBeNull();
  });
});
