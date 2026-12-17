import { Link } from 'react-router-dom'
import { LEGAL_INFO } from './legal'
import { LegalLayout } from './LegalLayout'

// MODELO para revisão jurídica: confira com advogado(a) antes de publicar (ver src/features/legal/legal.ts).
export function TermsPage() {
  return (
    <LegalLayout title="Termos de uso">
      <p>
        Estes termos regem o uso do FinDash, oferecido por <strong>{LEGAL_INFO.controller}</strong> ({LEGAL_INFO.document}). Ao criar
        uma conta ou continuar usando o app, você declara que leu e aceita estes termos e a{' '}
        <Link to="/privacidade">Política de privacidade</Link>.
      </p>

      <h2>1. O serviço</h2>
      <p>
        O FinDash é uma ferramenta para organizar finanças pessoais: registrar receitas e despesas, contas e cartões, orçamentos, metas e
        investimentos, consultar cotações e indicadores e fazer simulações. O serviço pode mudar, ganhar ou perder funções ao longo do tempo.
      </p>

      <h2>2. Não é consultoria nem recomendação</h2>
      <p>
        As informações, cotações, simulações, estimativas de imposto de renda e comparações com indicadores são apenas apoio à sua
        organização. Não são recomendação de investimento, consultoria financeira, contábil ou jurídica. Cotações podem ter atraso ou
        ficar indisponíveis, e regras tributárias mudam: confira sempre nas fontes oficiais (Receita Federal, B3, CVM e o informe da sua
        corretora) antes de decidir ou declarar.
      </p>

      <h2>3. Sua conta</h2>
      <ul>
        <li>Você precisa ter 18 anos ou mais e informar um e-mail válido.</li>
        <li>Guarde sua senha com cuidado e use a verificação em duas etapas quando disponível. Avise-nos se suspeitar de acesso indevido.</li>
        <li>Você é responsável pelos dados que registra e por quem acessa a sua conta ou uma casa compartilhada que você criar.</li>
      </ul>

      <h2>4. Uso permitido</h2>
      <p>
        Não use o FinDash para atividades ilegais, para tentar acessar dados de outras pessoas, sobrecarregar o serviço, automatizar
        consultas em massa ou contornar limites técnicos e de segurança. Podemos suspender contas que façam isso.
      </p>

      <h2>5. Seus dados</h2>
      <p>
        Os dados que você registra são seus. Você nos autoriza a armazená-los e processá-los apenas para oferecer o serviço, conforme a
        Política de privacidade. Você pode baixar uma cópia ou excluir tudo a qualquer momento em Configurações → Seus dados.
      </p>

      <h2>6. Disponibilidade</h2>
      <p>
        Fazemos o possível para manter o FinDash funcionando, mas ele pode ficar fora do ar por manutenção, falhas de provedores ou
        motivos fora do nosso controle. Recomendamos baixar cópias dos seus dados periodicamente.
      </p>

      <h2>7. Responsabilidade</h2>
      <p>
        Na medida permitida pela lei, não respondemos por decisões financeiras tomadas com base no app, por atrasos ou erros de dados de
        terceiros (cotações, indicadores, notícias) nem por indisponibilidade temporária. Nada nestes termos afasta direitos garantidos
        pelo Código de Defesa do Consumidor.
      </p>

      <h2>8. Encerramento</h2>
      <p>
        Você pode excluir sua conta quando quiser. Podemos encerrar o serviço avisando com antecedência razoável, dando tempo para você
        baixar seus dados.
      </p>

      <h2>9. Mudanças nos termos</h2>
      <p>Se estes termos mudarem de forma relevante, você verá a nova versão no app e precisará aceitá-la para continuar.</p>

      <h2>10. Lei aplicável</h2>
      <p>
        Estes termos seguem as leis do Brasil. Fica eleito o foro do domicílio do usuário consumidor. Dúvidas: {LEGAL_INFO.contact}.
      </p>
    </LegalLayout>
  )
}
