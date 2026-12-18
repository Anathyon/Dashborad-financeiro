import { Link } from 'react-router-dom'
import { LEGAL_INFO } from './legal'
import { LegalLayout } from './LegalLayout'

// MODELO para revisão jurídica: confira com advogado(a) antes de publicar (ver src/features/legal/legal.ts).
export function PrivacyPage() {
  return (
    <LegalLayout title="Política de privacidade">
      <p>
        Esta política explica quais dados o FinDash trata, para quê e quais são os seus direitos, conforme a Lei Geral de Proteção de
        Dados (Lei nº 13.709/2018, LGPD). O responsável (controlador) pelos dados é <strong>{LEGAL_INFO.controller}</strong>
        {' '}({LEGAL_INFO.document}). Fale com o encarregado pelo tratamento de dados em <strong>{LEGAL_INFO.contact}</strong>.
      </p>

      <h2>1. Quais dados tratamos</h2>
      <ul>
        <li><strong>Conta:</strong> nome, e-mail e, se você entrar com o Google, o identificador da conta Google. A senha é guardada pelo Firebase Authentication de forma cifrada; nós não temos acesso a ela. Se você ativar a verificação em duas etapas, a chave do aplicativo autenticador também fica guardada pelo Firebase Authentication.</li>
        <li><strong>Dados que você registra:</strong> transações, contas e cartões, orçamentos, metas, recorrências, categorias, regras de importação, investimentos, proventos, preços informados, ativos favoritos e preços-alvo dos alertas. Extratos importados são lidos no seu navegador; só os lançamentos que você confirma são gravados.</li>
        <li><strong>Preferências neste aparelho:</strong> tema, opções de acessibilidade, alertas dispensados, o cartão de primeiros passos e os últimos dados de mercado que você consultou ficam guardados só no armazenamento do seu navegador e não são enviados para nós. A leitura em voz alta usa a voz do próprio aparelho.</li>
        <li><strong>Registro de aceite:</strong> a data em que você aceitou cada versão destes termos e desta política.</li>
        <li><strong>Dados técnicos:</strong> endereço IP, tipo de navegador e horário das requisições, registrados pelos provedores de hospedagem para segurança e funcionamento.</li>
      </ul>
      <p>Não pedimos CPF, dados bancários de acesso nem documentos. Não use os campos de descrição para guardar senhas ou dados de terceiros.</p>

      <h2>2. Para que usamos e com qual base legal</h2>
      <ul>
        <li>Criar e manter sua conta e mostrar seus dados em qualquer aparelho — execução do contrato (art. 7º, V).</li>
        <li>Segurança, prevenção de abuso e limite de uso da consulta de cotações — legítimo interesse (art. 7º, IX) e cumprimento de obrigação legal (art. 7º, II), como a guarda de registros de acesso do Marco Civil da Internet.</li>
        <li>Lembretes do navegador — só se você ativar (consentimento, art. 7º, I), e você pode desativar a qualquer momento.</li>
        <li>Relatórios de erro e métricas de desempenho e de visitas, anônimos e sem cookies, quando ativados — legítimo interesse, para corrigir falhas e melhorar o app.</li>
      </ul>
      <p>Não vendemos dados, não exibimos publicidade e não usamos seus dados financeiros para criar perfis de marketing.</p>

      <h2>3. Com quem os dados são compartilhados</h2>
      <ul>
        <li><strong>Google (Firebase Authentication e Cloud Firestore):</strong> guarda a conta e os dados que você registra, como operador.</li>
        <li><strong>Google reCAPTCHA (Firebase App Check), quando ativado:</strong> analisa sinais técnicos do navegador para confirmar que o acesso vem do app, e não de um robô. Não recebe seus dados financeiros.</li>
        <li><strong>Vercel:</strong> hospeda o site e a função que consulta cotações; registra dados técnicos das requisições.</li>
        <li><strong>brapi.dev:</strong> recebe apenas o código do ativo consultado (por exemplo, PETR4) ou o texto digitado na busca de ativos, pelo nosso servidor, sem identificar você. Seus favoritos e preços-alvo não são enviados.</li>
        <li><strong>Membros de uma casa compartilhada:</strong> se você criar uma casa ou entrar numa, os lançamentos, contas, orçamentos, metas, recorrências e categorias dela ficam visíveis e editáveis para todos os membros, que também veem o seu nome de exibição (nunca o seu e-mail). Seus investimentos continuam só seus.</li>
        <li><strong>Banco Central do Brasil, AwesomeAPI e rss2json:</strong> fornecem indicadores, câmbio e notícias públicas; o seu navegador consulta esses serviços diretamente, sem enviar dados da sua conta.</li>
        <li><strong>Monitoramento de erros (Sentry), quando ativado:</strong> recebe a descrição técnica de falhas do app (tipo do erro, página e navegador), sem dados financeiros, nome ou e-mail.</li>
        <li><strong>Vercel Web Analytics e Speed Insights, quando ativados:</strong> contagem anônima de visitas e medidas de velocidade das páginas, sem cookies.</li>
      </ul>
      <p>
        Alguns desses provedores armazenam dados fora do Brasil. A transferência internacional ocorre para cumprir o contrato com você
        e com provedores que adotam cláusulas e garantias de proteção compatíveis com a LGPD (art. 33).
      </p>

      <h2>4. Dados guardados no seu aparelho</h2>
      <p>
        Para funcionar sem conexão, o navegador guarda uma cópia dos seus dados (IndexedDB do Firebase) e a sessão de login. Preferências
        como tema, alertas dispensados e lembretes ficam no armazenamento local do navegador, assim como os últimos dados públicos de mercado
        que você consultou (cotações, gráficos e fundamentos), para as telas abrirem mais rápido e continuarem com a informação se a
        atualização falhar. Os arquivos do aplicativo instalado ficam no
        cache do navegador e não contêm dados pessoais. Não usamos cookies de rastreamento. Ao sair da conta em um aparelho compartilhado,
        limpe os dados do site no navegador.
      </p>

      <h2>5. Por quanto tempo</h2>
      <p>
        Mantemos seus dados enquanto a conta existir. Ao excluir a conta, os dados do banco são apagados na hora, inclusive as casas
        compartilhadas que você criou (das outras, você sai; o que você registrou nelas continua com os demais membros). Cópias de segurança e
        registros técnicos dos provedores podem persistir por prazo limitado, conforme as políticas deles, e registros de acesso são
        guardados pelo prazo exigido em lei.
      </p>

      <h2>6. Seus direitos</h2>
      <p>Você pode, a qualquer momento (art. 18 da LGPD):</p>
      <ul>
        <li>confirmar a existência de tratamento e acessar seus dados;</li>
        <li>corrigir dados incompletos ou desatualizados — direto no app;</li>
        <li>baixar uma cópia dos seus dados (portabilidade) — em <Link to="/configuracoes">Configurações → Seus dados</Link>;</li>
        <li>excluir a conta e os dados — no mesmo lugar;</li>
        <li>saber com quem os dados são compartilhados (seção 3) e revogar consentimentos dados;</li>
        <li>reclamar à Autoridade Nacional de Proteção de Dados (ANPD).</li>
      </ul>
      <p>Para os demais pedidos, escreva para {LEGAL_INFO.contact}. Responderemos em até 15 dias.</p>

      <h2>7. Segurança</h2>
      <p>
        Usamos conexão criptografada (HTTPS), regras de acesso que isolam os dados de cada conta, verificação de identidade em toda
        consulta ao nosso servidor e, quando ativada pelo responsável, verificação em duas etapas e proteção contra uso automatizado.
        Nenhum sistema é totalmente imune: em caso de incidente relevante, avisaremos você e a ANPD.
      </p>

      <h2>8. Crianças e adolescentes</h2>
      <p>O FinDash é destinado a maiores de 18 anos.</p>

      <h2>9. Mudanças nesta política</h2>
      <p>Se esta política mudar de forma relevante, você verá a nova versão no app e precisará aceitá-la para continuar usando.</p>
    </LegalLayout>
  )
}
