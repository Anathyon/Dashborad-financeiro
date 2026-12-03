# Segurança

## Modelo de ameaças e controles

| Ameaça | Controle |
|---|---|
| Vazamento do token da brapi | Token só no servidor (`BRAPI_TOKEN`), usado pela função `api/quote.ts`. O bundle não contém o token nem o endereço da brapi. |
| Abuso da cota via proxy | Exige ID token do Firebase (assinatura RS256, emissor, audiência e expiração validados com `jose`) e limita 60 req/min por usuário. |
| SSRF / path traversal no proxy | Ticker validado por `^[A-Z0-9]{4,10}$`; host de destino fixo. |
| Acesso aos dados de outro usuário | Regras do Firestore: acesso só a `users/{uid}/…` quando `request.auth.uid == uid`; todo o resto negado. |
| Dados malformados no banco | Regras validam campos permitidos, tipos, tamanhos, valores positivos e data ISO. |
| XSS | React escapa por padrão; sem `dangerouslySetInnerHTML`; links e imagens de feeds externos só passam se forem http(s); CSP restritiva. |
| Clickjacking / sniffing / downgrade | `frame-ancestors 'none'`, `X-Frame-Options`, `nosniff`, HSTS (ver `vercel.json`). |
| Tabnabbing | Links externos com `rel="noopener noreferrer"`. |
| Vazamento de segredos no Git | `.env` ignorado; `.env.example` sem valores. |
| Dependências vulneráveis | `npm audit` sem pendências (override de `@grpc/grpc-js`). |
| Senhas fracas | Cadastro exige 8+ caracteres com letras e números. |

## Observações
- A configuração web do Firebase (`VITE_FIREBASE_*`) é pública por design; a proteção real são as regras do Firestore.
- O limite por usuário é em memória da instância serverless (best-effort). Para limite global, use o WAF/Rate Limiting da Vercel.
- Recomendado no console do Firebase: ativar proteção contra enumeração de e-mails, restringir a API key aos domínios do app e, opcionalmente, ativar o App Check.
