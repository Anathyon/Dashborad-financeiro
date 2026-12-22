# Segurança

## Modelo de ameaças e controles

| Ameaça | Controle |
|---|---|
| Acesso aos dados de outra pessoa | Regras do Firestore: `users/{uid}/…` só para o próprio `uid`; `households/{id}/…` só para quem tem documento de membro na casa. Coleções desconhecidas e todo o resto são negados. Testado no emulador (`npm run test:rules`). |
| Entrar numa casa sem convite | Membro novo só é criado com um convite válido (até 7 dias), que é apagado no mesmo lote (uso único). Ninguém lista convites de casas alheias; o código é aleatório (20 caracteres). Só o dono cria, vê e revoga convites (um membro removido não guarda um código para voltar), remove membros, renomeia e exclui a casa; ninguém muda o próprio papel. |
| Dados malformados no banco | Regras validam campos permitidos, tipos, tamanhos, valores e datas de cada coleção. Os formulários validam os mesmos limites com Zod, e os testes de regras conferem que o que o formulário aceita as regras também aceitam. |
| Datas forjadas | `createdAt`/`updatedAt` só valem com a hora do servidor, e `createdAt` nunca muda. |
| Vazamento do token da brapi | Token só no servidor (`BRAPI_TOKEN`), usado pela função `api/quote.ts`; o bundle não contém o token nem o endereço da brapi. |
| Abuso da cota via proxy | Exige ID token do Firebase (RS256, emissor, audiência e expiração validados com `jose`), limita 60 req/min por usuário e um total por minuto para todos, e 40 consultas que gastam a cota por usuário por dia (mais um limite diário geral opcional); cotações tiradas de um retrato do mercado feito com a lista da brapi (que não gasta a cota); respostas em cache para todos (cotação 15 min, histórico diário 30 min, histórico mensal e fundamentos 6 h, busca 1 h, explorador 10 min; com o pregão fechado, o que acompanha o preço fica até a próxima abertura); uma consulta à brapi por vez, com nova tentativa depois de um 429, e aviso no log quando a cota mensal fica baixa. erros definitivos (código inexistente, fora do plano) também ficam em cache; parâmetros só de listas fechadas (sem cair em nomes do protótipo, como `constructor`). Com Upstash/KV, limites e cache valem entre instâncias; se o Redis cair, o cache para, mas os limites seguem contados na memória da instância. |
| Clientes que não são o app | *(opcional)* Firebase App Check com reCAPTCHA no Firestore e no Auth; com `QUOTE_REQUIRE_APPCHECK`, o proxy também exige e valida o token (emissor, audiência, tipo e assinatura). |
| Conta invadida por senha vazada | Senha com 8+ caracteres, letras e números; confirmação de e-mail; *(opcional)* verificação em duas etapas por aplicativo autenticador (TOTP), pedida também ao reconfirmar a identidade. |
| Ações destrutivas por sessão esquecida aberta | Excluir a conta e mudar a verificação em duas etapas exigem login recente (senha, Google e, se ativo, o código do aplicativo). |
| Outro site chamando o proxy pelo navegador | CORS só para os endereços do Firebase Hosting do próprio projeto (`*.web.app`, `*.firebaseapp.com`) e os de `QUOTE_ALLOWED_ORIGINS` (só `https://`, sem caminho); qualquer outra origem não recebe `Access-Control-Allow-Origin` e o preflight é recusado. O CORS não dispensa o ID token. |
| SSRF / path traversal no proxy | Ticker validado por `^[A-Z0-9]{4,10}$`; texto da busca só com letras, números, espaço e `. & -` (2 a 30 caracteres); índice, período, categoria e ordem do explorador por listas fechadas; host de destino fixo. Logos de ativos só são aceitos quando vêm do domínio de ícones da própria brapi. |
| XSS | React escapa por padrão; sem `dangerouslySetInnerHTML`; links e imagens de feeds externos só passam se forem http(s); CSP restritiva sem `unsafe-inline` em scripts (o tema é aplicado por um arquivo externo). |
| Clickjacking / sniffing / downgrade | `frame-ancestors 'none'`, `X-Frame-Options`, `nosniff`, HSTS (ver `vercel.json`). |
| Tabnabbing e vazamento de URL | Links externos com `rel="noopener noreferrer"`; imagens de notícias com `referrerPolicy="no-referrer"`. |
| Injeção de fórmulas no CSV exportado | Células de texto que começam com `=`, `+`, `-`, `@`, tab ou CR recebem um apóstrofo (`src/lib/csv.ts`). |
| Arquivos de extrato maliciosos | Importação lê só texto (CSV/OFX), até 5 MB, sem executar nada do arquivo; tudo passa pela prévia e pelas regras antes de gravar. |
| Cache offline expondo dados de outra conta | O service worker não guarda respostas de `/api/`, das páginas do próprio Firebase (`/__/`, como a do login com Google), de iframes nem de outros domínios; ao excluir a conta, o cache do Firestore e as preferências daquela conta são apagados do aparelho. |
| Dados pessoais em relatórios de erro | O relatório para o Sentry é montado à mão: sem usuário, sem IP pelo app, só o caminho da página (sem parâmetros), e com e-mails, tokens, ids do Firebase (uid, ids de documento e caminhos como `users/<uid>/...`) e números longos removidos das mensagens. |
| Vazamento de segredos no Git | `.env` ignorado; `.env.example` sem valores; variáveis sem prefixo `VITE_` nunca vão para o navegador. |
| Dependências vulneráveis | Override de `@grpc/grpc-js` para a versão corrigida; rode `npm audit` antes de publicar. O CI roda a verificação completa a cada mudança. |

## LGPD

- Aceite dos Termos e da Política no cadastro, registrado por versão (`users/{uid}/consents/{versão}`); quem não aceitou a
  versão vigente vê o pedido ao entrar.
- Exportação de todos os dados da área pessoal em JSON e exclusão da conta pelo próprio usuário (Configurações → Seus dados).
  A exclusão também apaga as casas que a pessoa criou e a tira das outras.
- Membros de uma casa veem o nome de exibição dos outros, nunca o e-mail.
- Os textos legais são um **modelo** e precisam de revisão jurídica; o responsável e o contato vêm de `VITE_LEGAL_*`.

## Observações

- A configuração web do Firebase (`VITE_FIREBASE_*`) é pública por design; a proteção real são as regras do Firestore.
- **Publique as regras antes do app** (`npm run deploy`): só as regras publicadas protegem os dados, e as antigas recusam o
  que a versão nova grava.
- Recomendado no console do Firebase: proteção contra enumeração de e-mails, API key restrita aos domínios do app e App Check.
- Verificação em duas etapas sem códigos de recuperação: quem perder o celular depende de um administrador remover o fator
  no console do Firebase. Confirme a identidade da pessoa por um canal seguro antes de fazer isso.
- Arquivos de `/assets/` têm nome com hash e `Cache-Control: immutable`; `index.html` e `sw.js` são revalidados a cada
  acesso, então um deploy novo vale na próxima abertura do app.

## Como relatar uma vulnerabilidade

Escreva para o e-mail de contato publicado na Política de privacidade (`VITE_LEGAL_CONTACT_EMAIL`) com os passos para
reproduzir. Não abra issue pública antes de a correção ser publicada.
