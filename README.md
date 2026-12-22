# Prumo — dashboard financeiro pessoal

> O nome vem de *estar no prumo*: em equilíbrio, nos eixos. É o que o app quer para as suas finanças.

Receitas e despesas, contas e cartões, orçamentos e metas, carteira de investimentos com IR, cotações e dados públicos
dos ativos da B3, notícias e calculadoras financeiras em um só lugar. Interface em português do Brasil, para celular e
desktop, com modo escuro, ferramentas de acessibilidade, uso offline e instalação como aplicativo (PWA).

## Funcionalidades

| Área | O que faz |
|---|---|
| **Visão geral** | Saudação com a frase do mês e o saldo das contas, faixa de indicadores (Selic, CDI, IPCA, dólar, euro e bitcoin), primeiros passos para quem está começando, saldo, receitas, despesas e taxa de poupança do mês (com variação contra o mês anterior), receitas × despesas dos últimos meses, despesas por categoria e últimas transações. |
| **Transações** | Receitas e despesas com categoria, conta e etiquetas; compras parceladas; busca, filtros e navegação por mês ou período; exportação em CSV. Funciona offline: grava no aparelho e sincroniza ao voltar a conexão. |
| **Recorrentes** | Salário, aluguel e assinaturas que se repetem (semanal, mensal ou anual): o app cria cada lançamento na data, sem duplicar entre aparelhos. |
| **Importar** | Extratos em CSV e OFX dos bancos, com prévia, detecção de duplicados e regras de categorização automática. |
| **Contas** | Contas correntes, poupança, dinheiro e cartões de crédito (com fatura, fechamento e vencimento), saldos e transferências, em real, dólar ou euro. |
| **Planejamento** | Orçamento mensal por categoria e metas de patrimônio com aporte mensal necessário. |
| **Investimentos** | Compras e vendas de ações, FIIs, renda fixa (pré, CDI, IPCA e Selic), cripto e ativos no exterior; posições com preço médio, cotação, resultado e alocação; proventos; evolução mensal e comparação com o Ibovespa; estimativa de IR e DARF. |
| **Mercado** | Busca de ações, FIIs, ETFs e BDRs da B3 por código ou nome e explorador por tipo (mais negociados, maiores altas e baixas, valor de mercado). Cada ativo tem página própria: cotação (com atraso de até 30 minutos), gráfico de 1 mês a todo o histórico, rentabilidade com e sem a inflação, simulação de quanto renderia um valor investido, indicadores (valuation, rentabilidade, endividamento, crescimento; P/VP, vacância e dados do fundo nos FIIs), proventos com a estimativa da sua posição, resultados anuais, preço justo (Graham e Bazin) e checklist de longo prazo. Favoritos com alerta de preço no sino. |
| **Alertas** | Orçamento estourando, fatura vencendo, conta recorrente chegando, título vencendo e DARF do mês, com lembretes opcionais do navegador. |
| **Casa compartilhada** | Lançamentos, contas, orçamentos, metas, recorrências e categorias divididos com quem mora com você, por convite de uso único. Investimentos continuam pessoais. |
| **Relatórios** | Relatório do período para imprimir ou salvar em PDF e links de acompanhamento de cada ativo. |
| **Calculadoras** | Juros compostos, renda fixa com IR, independência financeira, financiamento (Price e SAC) e preço justo/teto (Graham, Bazin e Gordon). |
| **Praticidade** | Busca rápida (Ctrl + K) para ir a qualquer página, fazer ações e abrir ativos; novo lançamento de qualquer tela (botão no menu, botão flutuante no celular ou Alt + Shift + N); menu agrupado em Dia a dia, Planejar e Investir. |
| **Acessibilidade** | Painel (botão com o símbolo de acessibilidade ou Alt + Shift + A, também na tela de login) com tamanho do texto, alto contraste, destaque de links, espaçamento do texto, fonte mais legível, guia de leitura, redução de animações, cursor grande, foco reforçado, leitura em voz alta e o caminho para o VLibras. As escolhas ficam no aparelho e valem antes de a página aparecer. |
| **Conta e privacidade** | Confirmação de e-mail, verificação em duas etapas opcional, aceite dos termos, exportação de todos os dados e exclusão da conta. |

> A estimativa de IR é uma ajuda para o planejamento, não substitui a apuração de um contador nem o programa da Receita.

## Stack

React 19 · TypeScript · Vite 8 · Tailwind CSS 4 · React Router 7 · TanStack Query · React Hook Form + Zod · Recharts ·
Firebase (Authentication + Firestore com cache offline) · função serverless na Vercel (`api/quote.ts`).
Testes com Vitest, Testing Library, Firebase Emulator Suite e Playwright; lint com Oxlint.

## Como rodar

Requisitos: **Node 22+** e, para os testes com emuladores, **Java 21+**.

```bash
npm install
cp .env.example .env   # preencha com os dados do seu projeto Firebase (veja abaixo)
npm run dev
```

Para desenvolver sem tocar no projeto real, use `npm run dev:emu`: sobe os emuladores do Firebase (Auth e Firestore)
e o app (em http://localhost:5175) apontando para eles, com dados que ficam guardados em `.emulator-data/` entre uma
execução e outra. Para parar, aperte Ctrl+C **uma vez** e espere a mensagem “Export complete”: um segundo Ctrl+C
encerra na hora, sem salvar. As cotações da B3 não funcionam nesse modo (o proxy só aceita logins do Firebase de verdade).

### Variáveis de ambiente

Todas estão comentadas em [`.env.example`](.env.example). Resumo:

| Variável | Para quê | Navegador? |
|---|---|---|
| `VITE_FIREBASE_*` (6) | Configuração do app web do Firebase. **Obrigatórias.** | Sim (são públicas por design; quem protege os dados são as regras do Firestore) |
| `BRAPI_TOKEN` | Cotações e dados públicos da B3 pela [brapi.dev](https://brapi.dev) (veja a cota abaixo). O plano gratuito só tem 3 meses de histórico. | **Não** |
| `VITE_LEGAL_CONTROLLER`, `VITE_LEGAL_DOCUMENT`, `VITE_LEGAL_CONTACT_EMAIL` | Responsável pelos dados nos Termos e na Política de privacidade. | Sim |
| `KV_REST_API_URL` + `KV_REST_API_TOKEN` (ou `UPSTASH_REDIS_REST_*`) | Redis da Upstash: limite de requisições e cache das cotações compartilhados entre instâncias. | Não |
| `QUOTE_GLOBAL_LIMIT_PER_MINUTE` | Consultas à brapi por minuto, somando todos (padrão 300). | Não |
| `QUOTE_DAILY_PER_USER` | Consultas que gastam a cota (tudo menos a lista) por usuário por dia (padrão 40; `0` desliga). | Não |
| `QUOTE_DAILY_LIMIT` | O mesmo limite diário, somando todos os usuários (padrão: sem limite). Ex.: `33` reparte a cota mensal pelos dias. | Não |
| `VITE_APPCHECK_SITE_KEY` (+ `VITE_APPCHECK_PROVIDER`) | Liga o Firebase App Check (reCAPTCHA Enterprise ou v3). | Sim |
| `QUOTE_REQUIRE_APPCHECK` + `FIREBASE_PROJECT_NUMBER` | Exige o App Check também no proxy de cotações. | Não |
| `QUOTE_ALLOWED_ORIGINS` | Outros endereços do app que podem chamar o proxy pelo navegador (CORS), separados por vírgula. Os do Firebase Hosting do projeto (`*.web.app` e `*.firebaseapp.com`) já entram sozinhos. | Não |
| `VITE_QUOTE_API_URL` | Só no build do Firebase Hosting (já em [`.env.firebase`](.env.firebase)): endereço do proxy na Vercel. | Sim |
| `VITE_ENABLE_TOTP` | Mostra a ativação da verificação em duas etapas. | Sim |
| `VITE_SENTRY_DSN` | Relatório de erros no Sentry, sem dados pessoais. | Sim |
| `VITE_VERCEL_ANALYTICS` | Web Analytics e Speed Insights da Vercel. | Sim |

Sem as variáveis do Firebase o app mostra uma tela de configuração incompleta em vez de uma página em branco.
Em desenvolvimento, o Vite serve `/api/quote` com a mesma lógica da função da Vercel (lendo `BRAPI_TOKEN` do `.env`).
Todo recurso opcional fica desligado enquanto a variável dele estiver vazia.

**Cota da brapi.** O plano usado hoje permite **1.000 consultas por 30 dias** (janela móvel) e **uma consulta por vez**
(pedidos simultâneos voltam com erro 429). A lista de ativos (`/api/quote/list`, usada na busca e no explorador) não gasta
essa cota. Para render o máximo, o proxy:

- tira as **cotações** (carteira, favoritos, alertas, calculadora) de um retrato do mercado inteiro feito com a lista:
  2 consultas sem cota a cada 15 min, para todos os ativos. Só um ativo fora da lista vai à consulta individual;
- guarda cada resposta para todos os usuários: cotação 15 min (o plano entrega com até 30 min de atraso), histórico
  diário 30 min, histórico mensal e fundamentos 6 h, busca 1 h, explorador 10 min;
- **com o pregão fechado** (dias úteis antes das 10h e depois das 19h, horário de Brasília, e fins de semana), guarda o
  que acompanha o preço até a próxima abertura. Feriados não entram: nesses dias o cache só dura menos do que poderia;
- monta a página de um ativo com só duas consultas (fundamentos + histórico mensal numa, o diário de 1 ano na outra);
  FIIs gastam até duas a mais (indicadores e imóveis);
- guarda também as respostas definitivas de erro: código inexistente (1 h) e dado fora do plano (6 h). Um ativo que a
  brapi não tem não gasta a cota a cada atualização;
- se a lista falhar, usa o último retrato por até 1 h e só tenta a lista de novo depois de 1 min (sem cair em consultas
  individuais para cada cotação);
- limita a **40 consultas que gastam a cota por usuário por dia** (`QUOTE_DAILY_PER_USER`): uma conta sozinha não
  esgota a cota de todos. Quem chega ao limite vê o aviso na tela e continua com o que já foi carregado;
- faz uma fila (uma consulta à brapi de cada vez) e tenta de novo depois de um 429, com espera de 0,5 s e 1,5 s;
- avisa no log da função quando restam 100 consultas ou menos.

No navegador, o último resultado de cada consulta de mercado fica salvo no aparelho (separado por usuário, por até 7
dias): a tela abre na hora com ele e atualiza por trás; se a atualização falhar, ele continua na tela com a hora em que
foi salvo.

Sem o Redis da Upstash, o cache do proxy vale por instância da função (cada instância nova consulta de novo). É a
configuração que mais economiza cota: Vercel → *Marketplace* → *Upstash for Redis* (o plano gratuito basta).

### Firebase: o que configurar no console

1. **Authentication** → provedores **E-mail/senha** e, se quiser, **Google**. Em *Settings*: ative a **proteção contra
   enumeração de e-mails** e inclua o domínio da Vercel em *Authorized domains*.
2. **Nome do app**: em *Configurações do projeto* → *Geral*, ponha **Prumo** no *nome exibido ao público* (é o nome
   dos e-mails de confirmação e de redefinição de senha). Se usar o login com Google, faça o mesmo na *tela de
   consentimento OAuth* do Google Cloud.
3. **Firestore** → crie o banco e publique as regras com `npm run deploy` (veja *Publicação*).
4. **Restrinja a API key** (Google Cloud → APIs e serviços → Credenciais) aos domínios do app.
5. *(opcional)* **App Check**: crie uma chave do reCAPTCHA Enterprise para o domínio do app, registre o app web em
   Firebase → App Check, preencha `VITE_APPCHECK_SITE_KEY` e publique. Acompanhe as métricas por alguns dias e só então
   ative o **Enforce** para Firestore e Authentication — e, no proxy, `QUOTE_REQUIRE_APPCHECK=true` com
   `FIREBASE_PROJECT_NUMBER`. Em desenvolvimento, use `VITE_APPCHECK_DEBUG_TOKEN` (cadastre o token em App Check →
   Gerenciar tokens de depuração).
6. *(opcional)* **Verificação em duas etapas (TOTP)**: faça o upgrade para *Firebase Authentication with Identity
   Platform* e habilite o TOTP no projeto (uma vez, com uma conta de administrador do projeto):

   ```bash
   curl -X PATCH "https://identitytoolkit.googleapis.com/admin/v2/projects/SEU_PROJETO/config?updateMask=mfa" \
     -H "Authorization: Bearer $(gcloud auth print-access-token)" -H "X-Goog-User-Project: SEU_PROJETO" \
     -H "Content-Type: application/json" \
     -d '{"mfa":{"providerConfigs":[{"state":"ENABLED","totpProviderConfig":{"adjacentIntervals":5}}]}}'
   ```

   Depois defina `VITE_ENABLE_TOTP=true`. O pedido do código no login funciona mesmo com a variável desligada, para
   quem já ativou não ficar preso fora da conta. Não há códigos de recuperação: quem perder o celular precisa que um
   administrador remova o fator no console do Firebase (Authentication → usuário → Verificação em várias etapas).

### Outros serviços opcionais

- **Sentry**: crie um projeto *Browser JavaScript*, copie o DSN para `VITE_SENTRY_DSN` e, em *Settings → Security &
  Privacy*, ative **Prevent Storing of IP Addresses** e o *Data Scrubber*. O app já remove e-mails, tokens e números
  longos das mensagens e manda só o caminho da página (sem parâmetros).
- **Vercel Analytics**: ative *Web Analytics* e *Speed Insights* no painel do projeto e defina `VITE_VERCEL_ANALYTICS=true`.
- **Upstash Redis**: Vercel → *Marketplace* → *Upstash for Redis* → conecte ao projeto (as variáveis `KV_REST_API_*`
  são criadas sozinhas). Sem ele, o limite por usuário e o cache valem por instância da função.

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento (projeto Firebase do `.env`) |
| `npm run dev:emu` | Desenvolvimento com os emuladores do Firebase (nenhum dado real) |
| `npm run build` | Checagem de tipos + build de produção (gera também o service worker) |
| `npm run preview` | Serve o build localmente |
| `npm run lint` | Oxlint (avisos também reprovam) |
| `npm test` | Testes unitários e de componentes (Vitest) |
| `npm run test:rules` | Testa as regras do Firestore no emulador |
| `npm run test:e2e` | Testes ponta a ponta (Playwright) contra os emuladores, inclusive acessibilidade básica |
| `npm run test:visual` | Regressão visual das telas principais (veja abaixo) |
| `npm run check` | Tipos, lint, unitários, regras, build e e2e, em sequência — rode antes de publicar |
| `npm run deploy` | Publica as regras do Firestore (`firestore.rules`) |
| `npm run build:firebase` | Build para o Firebase Hosting (consultas de mercado no proxy da Vercel) |
| `npm run deploy:hosting` | Build do Firebase e publicação no Firebase Hosting |

Os testes de regras e e2e usam os **emuladores** do Firebase (nenhum dado real é tocado), exigem **Java 21+** e usam a
porta 8080 — não rode os dois ao mesmo tempo. Na primeira vez, instale o navegador: `npx playwright install chromium`.

**Regressão visual**: compara capturas de tela com as de referência em `e2e/visual/`. As referências dependem do sistema
operacional (fontes e antialiasing), por isso o teste não entra no `check` nem no CI. Depois de uma mudança visual
intencional, gere de novo com `npm run test:visual:update` e confira as imagens antes de guardar.

**CI**: `.github/workflows/ci.yml` roda o `npm run check` a cada push no `master` e em cada pull request.

## Publicação

A ordem importa: **publique as regras antes do app**. As regras antigas recusam o que a versão nova grava.

1. **Regras do Firestore**: `firebase use <seu-projeto>` (ou ajuste o `.firebaserc`) e `npm run deploy`.
2. **Vercel**: importe o repositório (o `vercel.json` já configura rewrites da SPA, cabeçalhos de segurança, CSP,
   cache imutável de `/assets` e o service worker). Cadastre as variáveis de ambiente.
3. No Firebase Console → Authentication → Settings → Authorized domains, inclua o domínio da Vercel.
4. **Firebase Hosting** (segundo endereço, opcional): depois que a Vercel estiver no ar com a versão atual, rode
   `npm run deploy:hosting`. O site sai em `https://<projeto>.web.app` com os mesmos cabeçalhos de segurança
   (`firebase.json`; um teste confere que continuam iguais aos do `vercel.json`). O Firebase Hosting só serve arquivos:
   as consultas de mercado vão ao proxy da Vercel (`VITE_QUOTE_API_URL` em `.env.firebase`), que aceita esses endereços
   por CORS. Assim o token da brapi fica só na Vercel, o cache e a cota não se dividem e não é preciso o plano Blaze.
   Esse deploy não é automático: rode o comando a cada versão nova (ou configure um GitHub Action com uma conta de
   serviço). Se o App Check estiver ligado, inclua o domínio `web.app` na chave do reCAPTCHA.

Mudanças desta versão que exigem as regras novas: aceite dos termos (`consents`), regras de importação (`importRules`),
proventos (`dividends`), preços informados (`prices`), fotografias da carteira (`snapshots`), os novos campos de
investimento (venda, taxas, renda fixa, câmbio), a classe "Exterior", códigos de ativo com até 40 caracteres e as casas
compartilhadas (`households`, membros, convites e `memberships`).

## Estrutura

```
api/quote.ts            proxy de cotações (Vercel Function): ID token do Firebase, App Check opcional, limite e cache
firestore.rules         regras de segurança: área pessoal (users/{uid}) e casas (households/{id}), com validação de formato
pwa/sw.js               service worker (o build injeta a lista de arquivos e a versão)
public/                 manifesto, ícones e o script que aplica o tema antes de a página aparecer
src/api/                clientes das APIs externas (BCB, AwesomeAPI, brapi via proxy, RSS) e hooks do TanStack Query
src/components/         layout (barra lateral/gaveta), primitivos de UI, gráficos e telas de erro
src/features/<área>/    uma pasta por área: páginas, schema (Zod) e regras de negócio puras com testes
src/lib/                utilitários (formatação pt-BR, dinheiro em centavos, datas, CSV, HTTP, Firestore, tema, PWA, telemetria)
e2e/                    testes ponta a ponta (e2e/visual: regressão visual)
rules-tests/            testes das regras do Firestore
scripts/dev-emu.mjs     sobe os emuladores e o Vite juntos (npm run dev:emu)
```

Decisões que vale conhecer:

- **Escrita otimista**: o app não espera o servidor confirmar uma gravação (o Firestore aplica no cache local na hora).
  Por isso os schemas de formulário (`schema.ts`) **nunca podem aceitar mais do que as regras do Firestore permitem**.
  Ao mudar um campo, ajuste os dois lados; o `npm run test:rules` confere essa compatibilidade nos limites.
- **Dinheiro em centavos**: valores são guardados em reais, mas somas e divisões são feitas em centavos inteiros
  (`src/lib/money.ts`) para não acumular erro de ponto flutuante.
- **Área pessoal × casa**: `useCollection` decide o caminho: coleções compartilháveis vão para a casa aberta; investimentos,
  proventos e aceites ficam sempre na área pessoal. As operações da casa (criar, convidar, entrar, sair, excluir) ficam em
  `src/features/households/plan.ts`, usado também pelos testes de regras.
- **Lógica fora dos componentes**: cálculos (posições, IR, resumos, faturas, recorrências) são funções puras e testadas.
- **Acessibilidade**: cada gráfico tem uma tabela equivalente, cores validadas para daltonismo, navegação por teclado e
  testes que conferem nomes acessíveis, rótulos e títulos em todas as páginas. As preferências do painel
  (`src/lib/a11y.ts`) viram atributos `data-*` no `<html>`; o CSS (`src/index.css`) faz o resto. `public/theme-init.js`
  aplica tema e acessibilidade antes da primeira pintura.
- **Movimento**: toda animação usa a variante `motion-safe:` (ou o hook `useReducedMotion`), que segue a preferência do
  sistema **e** a opção "Reduzir animações" do painel. A faixa de indicadores tem botão de pausa e para com o mouse em cima.
- **Textos legais**: Termos e Política (`src/features/legal/`) são um **modelo** e precisam de revisão jurídica antes de
  valer. Ao mudar o texto, atualize `LEGAL_VERSION` para pedir um novo aceite.

## Segurança

Veja [SECURITY.md](SECURITY.md) para o modelo de ameaças e os controles existentes.
