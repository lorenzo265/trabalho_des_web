import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../app/auth';
import { AI_NOTICE } from '../lib/help';
import { useConfig } from '../lib/queries';

/**
 * Aviso de privacidade (rota pública `/privacidade`: é lido antes de criar a conta). Os prazos repetem a tabela do
 * ADR 0002 e as constantes de `apps/api/src/modules/retention`; mudou um, mude os outros.
 */
export function PrivacyPage() {
  const { user } = useAuth();
  const config = useConfig();
  return (
    <div className="legal">
      <article className="card card-pad-lg legal-card">
        <Link to={user ? '/perfil' : '/cadastro'} className="legal-back">
          <ArrowLeft size={16} aria-hidden /> {user ? 'Voltar ao perfil' : 'Voltar ao cadastro'}
        </Link>
        <h1>Aviso de privacidade</h1>
        <p className="muted">
          O EduMind é um projeto acadêmico (G2). Esta página diz o que o app guarda de você, por quanto tempo, para onde os dados vão e como você
          exerce os seus direitos, em linha com a Lei Geral de Proteção de Dados (Lei 13.709/2018).
        </p>

        <section aria-labelledby="p-guardamos">
          <h2 id="p-guardamos">O que guardamos</h2>
          <ul>
            <li>
              <strong>Conta:</strong> nome, e-mail, nível de estudo e meta semanal. A senha nunca é guardada: só uma marca irreversível dela. Se você entra com
              o Google, guardamos também o identificador da conta Google.
            </li>
            <li>
              <strong>Seus estudos:</strong> disciplinas, tópicos, metas do dia, sessões de estudo, respostas do diagnóstico e ajustes do plano.
            </li>
            <li>
              <strong>O que você traz do LEX:</strong> disciplinas, aulas, trabalhos, prazos e notas, e as novidades entre uma importação e outra. Se você
              conectar o LEX, a sessão de login dele fica guardada cifrada.
            </li>
            <li>
              <strong>Suas trilhas de trabalho:</strong> o enunciado que você colou, as etapas que você marcou como feitas ou puladas, a política de IA que
              você escolheu e o registro do processo (só contagens: tentativas, dicas por degrau, pedidos recusados). O registro não guarda o texto que você
              escreveu; esse texto fica só na conversa com o Tutor. Nada disso é compartilhado com professores nem com a faculdade.
            </li>
            <li>
              <strong>Materiais:</strong> os arquivos que você envia e o texto tirado deles para a busca do Tutor.
            </li>
            <li>
              <strong>Conversas com o Tutor</strong> e as propostas que ele fez.
            </li>
            <li>
              <strong>Acessos:</strong> a cada login, seu nome, e-mail, endereço IP, dispositivo e a hora de entrada e saída. Serve para você ver onde a conta
              está aberta e para o administrador investigar acessos recentes.
            </li>
          </ul>
        </section>

        <section aria-labelledby="p-prazos">
          <h2 id="p-prazos">Por quanto tempo</h2>
          <table className="legal-table">
            <thead>
              <tr>
                <th scope="col">Dado</th>
                <th scope="col">Prazo</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Registro de acessos (nome, e-mail, IP) e sessões encerradas</td>
                <td>90 dias</td>
              </tr>
              <tr>
                <td>Novidades do LEX</td>
                <td>180 dias</td>
              </tr>
              <tr>
                <td>Trabalhos que saíram do LEX, sem nota e sem anotação sua (peso, tipo, entrega fora do LEX ou trilha do trabalho)</td>
                <td>30 dias</td>
              </tr>
              <tr>
                <td>Propostas do Tutor já resolvidas e ajustes do plano vencidos</td>
                <td>30 dias</td>
              </tr>
              <tr>
                <td>Cópias de segurança do banco feitas antes de atualizações</td>
                <td>só as 2 mais recentes</td>
              </tr>
              <tr>
                <td>Conversas, materiais, trilhas dos trabalhos, tópicos, metas e demais dados dos seus estudos</td>
                <td>até você apagar ou apagar a conta</td>
              </tr>
            </tbody>
          </table>
          <p className="muted small">Ao apagar a conta, tudo isso sai junto, e o registro de acessos que sobrar fica sem nome, e-mail e IP.</p>
        </section>

        <section aria-labelledby="p-destino">
          <h2 id="p-destino">Para onde os dados vão</h2>
          <ul>
            <li>
              <strong>Servidor do EduMind:</strong> o banco de dados e os arquivos ficam no servidor onde o app está instalado.
            </li>
            <li>
              <strong>Serviço de IA do Tutor:</strong>{' '}
              {config.data &&
                (config.data.aiMode === 'demo'
                  ? 'Neste servidor, o Tutor está no modo de demonstração: nada sai do servidor. '
                  : `Neste servidor, o Tutor usa ${config.data.aiProvider}. `)}
              Quando o servidor usa uma IA de verdade (a Anthropic, com o Claude, ou a OpenRouter, conforme a configuração), cada pergunta leva ao serviço só o
              necessário para responder. {AI_NOTICE} Você pode desligar o envio dos trechos dos materiais no Tutor ou no Perfil. No modo de demonstração, nada
              sai do servidor.
            </li>
            <li>
              <strong>Google:</strong> só se você escolher entrar com o Google. Recebemos dele o seu nome, e-mail e identificador.
            </li>
          </ul>
        </section>

        <section aria-labelledby="p-direitos">
          <h2 id="p-direitos">Seus direitos e como exercê-los</h2>
          <ul>
            <li>
              <strong>Saber o que guardamos e levar uma cópia:</strong> em Perfil, <em>Seus dados</em>, <em>Baixar meus dados</em> gera um arquivo JSON com tudo
              da sua conta.
            </li>
            <li>
              <strong>Apagar:</strong> em Perfil, <em>Seus dados</em>, <em>Apagar minha conta</em> remove a conta, os estudos, as conversas, os arquivos e o
              texto indexado. Não dá para desfazer.
            </li>
            <li>
              <strong>Corrigir:</strong> o nome e o nível ficam em <em>Editar perfil</em>; o que veio do LEX é corrigido no próprio LEX e vem na próxima
              importação.
            </li>
            <li>
              <strong>Qualquer outro pedido ou dúvida:</strong> fale com o administrador do EduMind que você usa (o grupo responsável pelo projeto).
            </li>
          </ul>
        </section>
      </article>
    </div>
  );
}
