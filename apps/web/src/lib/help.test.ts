import { AI_DATA_FIELDS } from '@edumind/contracts';
import { AI_NOTICE, aiNotice } from './help';

describe('aiNotice (o aviso do que vai à IA)', () => {
  it('lista todos os itens de AI_DATA_FIELDS (a fonte única) e diz o que nunca sai', () => {
    for (const f of AI_DATA_FIELDS) expect(AI_NOTICE).toContain(f.text);
    expect(AI_NOTICE).toContain('Seu e-mail, seu sobrenome e sua senha não são enviados.');
  });

  it('com o OpenRouter (só texto, não propõe mudanças) a lista de ids das propostas não vai', () => {
    const notice = aiNotice({ mode: 'openrouter', provider: 'OpenRouter: meta/modelo-x' });
    expect(notice).toContain('(OpenRouter: meta/modelo-x)');
    expect(notice).not.toContain('metas dos próximos dias');
    expect(notice).toContain('seus trabalhos com prazos e notas');
  });

  it('com o Claude a lista completa vai, citando o provedor pelo nome', () => {
    const notice = aiNotice({ mode: 'anthropic', provider: 'Anthropic (Claude)' });
    expect(notice).toContain('envia ao serviço de IA (Anthropic (Claude))');
    expect(notice).toContain('metas dos próximos dias (com a descrição de cada uma)');
  });

  it('o aluno que desligou os trechos não vê os materiais na lista', () => {
    const notice = aiNotice({ mode: 'anthropic', shareMaterials: false });
    expect(notice).not.toContain('trechos dos materiais');
    expect(notice).toContain('não são enviados');
    expect(notice).toContain('seu primeiro nome e nível de estudo');
  });
});
