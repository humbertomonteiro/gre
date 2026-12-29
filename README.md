# Seu GRE — Gerenciador de Reforço Escolar

Sistema de gestão para aulas de reforço escolar: cadastro de alunos (com
perfil de saúde, responsável e mensalidade), turmas, controle financeiro,
mensalidades, relatórios por aluno e contrato individual.

## Stack

- **Next.js 16** (App Router) + **React 19** + **TypeScript** (strict)
- **Tailwind CSS 4**
- **Firebase** — Authentication (sessão) e Firestore (dados)
- **pnpm** como gerenciador de pacotes
- **Jest** para testes unitários e testes das regras do Firestore

## Como rodar localmente

Pré-requisitos: Node.js 22+, pnpm 10+ e um projeto Firebase (ou use só os
emuladores, sem projeto real).

```bash
pnpm install
cp .env.example .env.local   # preencha com os valores do seu projeto
pnpm dev
```

### Com os emuladores do Firebase (recomendado para desenvolver)

Não exige projeto real e não toca em dados de produção. Requer Java
(21+) instalado para o emulador do Firestore.

```bash
# terminal 1 — emuladores de Auth (9099) e Firestore (8080), projeto demo-gre
pnpm emulators

# terminal 2 — app apontando para os emuladores
NEXT_PUBLIC_USE_FIREBASE_EMULATOR=1 pnpm dev
```

Com `NEXT_PUBLIC_USE_FIREBASE_EMULATOR=1`, as variáveis
`NEXT_PUBLIC_FIREBASE_*` podem ter valores fictícios (o projeto usado é
`demo-gre`).

## Variáveis de ambiente

Veja [`.env.example`](.env.example). São as 7 variáveis públicas do app
web do Firebase (`NEXT_PUBLIC_FIREBASE_API_KEY`, `..._AUTH_DOMAIN`,
`..._PROJECT_ID`, `..._STORAGE_BUCKET`, `..._MESSAGING_SENDER_ID`,
`..._APP_ID`, `..._MEASUREMENT_ID`) mais
`NEXT_PUBLIC_USE_FIREBASE_EMULATOR` (só desenvolvimento local).

Para o cron de lembretes (servidor), são necessárias ainda:
`FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL` e
`FIREBASE_ADMIN_PRIVATE_KEY` (conta de serviço do Firebase Admin),
`CRON_SECRET` (a Vercel o envia no header `Authorization` ao chamar o
cron) e, opcionalmente, `WHATSAPP_PROVIDER` (vazio = provedor de
console, sem envio real) e `WHATSAPP_DEBUG_LOG` (só depuração local).

Para os e-mails ao responsável: `EMAIL_PROVIDER` (vazio = console, sem
envio real; `resend` = envio real), `RESEND_API_KEY`, `EMAIL_FROM`
(remetente, ex.: `GRE Formando Futuros <avisos@seudominio.com.br>`) e,
opcionalmente, `EMAIL_DEBUG_LOG` (só depuração local).

## Lembretes de pagamento (cron)

Um robô diário (`app/api/cron/payment-reminders`, agendado em
`vercel.json` para 12:00 UTC) garante o registro de mensalidade do mês
para cada aluno, marca como atrasado quem passou do vencimento (com
multa de R$ 20 por mês corrido em aberto) e envia lembretes ao
responsável: 2 dias antes, no dia do vencimento e diariamente enquanto
atrasado (sem repetir no mesmo dia). A rota exige o header
`Authorization: Bearer <CRON_SECRET>` e roda com o Firebase Admin SDK
(somente servidor). Enquanto nenhum provedor real de WhatsApp estiver
configurado, as mensagens apenas são registradas no log do servidor,
com o telefone mascarado.

## E-mails ao responsável

Os lembretes de cobrança também vão por e-mail, nos mesmos três
momentos, com registro de envio **por canal** (WhatsApp e e-mail são
independentes: a falha em um não bloqueia o outro, e cada um tem seu
próprio controle de reenvio). O e-mail só é enviado se o aluno tiver
**e-mail do responsável cadastrado** e o **consentimento** dele
registrado (checkbox no cadastro/edição do aluno, com data/hora — sem
consentimento, nada é enviado e o motivo fica no retorno do cron).

Além dos lembretes automáticos, o professor pode enviar um **aviso
avulso** (reunião, mudança de horário, comunicado) pela tela do aluno
("Enviar aviso por e-mail"). O envio passa por uma rota de API
autenticada com o ID token do Firebase Auth, verificada no servidor.

### Configurar o Resend (envio real)

Sem as variáveis abaixo, nenhum e-mail real é enviado (o provedor de
console só registra no log, com o destinatário mascarado).

1. Crie uma conta em [resend.com](https://resend.com) e gere uma API
   key (começa com `re_`).
2. Verifique um domínio próprio no Resend (Domains → Add Domain) e
   publique os registros DNS que ele indicar (SPF e DKIM) — isso evita
   que os e-mails caiam em spam. Para testar sem domínio, o Resend
   permite enviar do domínio de teste `onboarding@resend.dev`, mas só
   para o e-mail da sua própria conta.
3. Na Vercel (Settings → Environment Variables), configure:
   `EMAIL_PROVIDER=resend`, `RESEND_API_KEY=<sua chave>` e
   `EMAIL_FROM=GRE Formando Futuros <avisos@seudominio.com.br>`
   (o domínio precisa ser o verificado no passo 2).
4. Faça um novo deploy e teste com um aluno de teste (e-mail seu +
   consentimento marcado) antes de usar com responsáveis reais.

Descadastro: todo e-mail traz a instrução de responder pedindo a
remoção. Nesta etapa o opt-out é manual — ao receber o pedido,
desmarque o consentimento no cadastro do aluno (a data da revogação
fica registrada).

Os lembretes só são enviados para responsáveis com consentimento
registrado no cadastro do aluno ("Responsável autorizou receber
lembretes por WhatsApp", LGPD) e com telefone válido; os demais são
pulados com o motivo registrado na resposta do cron, sem serem
marcados como enviados.

### WhatsApp real (Meta Cloud API)

Com `WHATSAPP_PROVIDER=meta`, os lembretes saem pela Meta WhatsApp
Cloud API como *template messages* de utilidade aprovadas
(`lembrete_vencimento_2dias`, `lembrete_vencimento_hoje`,
`lembrete_atraso` — textos em
`core/application/whatsapp/paymentReminderTemplates.ts`). Configuração:

1. Crie a conta Meta Business e a conta do WhatsApp Business (WABA),
   registrando o número que enviará as mensagens.
2. Submeta os 3 templates (categoria utilidade, idioma pt_BR) para
   aprovação na Meta.
3. Gere um token permanente via usuário do sistema com acesso à WABA.
4. Na Vercel (Environment Variables), defina `WHATSAPP_PROVIDER=meta`,
   `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` e,
   opcionalmente, `WHATSAPP_WABA_ID` e `WHATSAPP_API_VERSION`.

A configuração pode ser ajustada por professor na coleção
`whatsappSettings` do Firestore (documento com id = UID do professor;
campos `wabaId`, `phoneNumberId`, `templateNames`, `enabled`) — sem
documento, valem as variáveis de ambiente. O token nunca fica no
Firestore: ele vive só nas variáveis de ambiente do servidor.

### Assinatura eletrônica do contrato

Na aba **Contrato** do aluno, mãe e pai têm status separados
(não enviado, link gerado, enviado, visualizado e assinado). Cada envio
cria um link único de 14 dias, sem login; o servidor guarda só o hash do
token, o snapshot imutável do contrato, a versão e o hash do conteúdo.
Alterar o contrato depois de assinado não muda o documento assinado:
a tela avisa e um novo envio cria outra versão/link.

O responsável rola até o fim, marca “Li e concordo”, informa o nome
completo e desenha a assinatura no celular. O PDF final guarda imagem,
nome, data/hora de Fortaleza, versão e hash. Assinatura e PDF ficam em
Storage privado (ou, sem bucket configurado, em coleção privada do
Firestore) e só saem por download autenticado da escola ou pelo link
temporário de cópia do responsável. Publique `firestore.rules` e
`storage.rules` junto do deploy.

Sem API oficial ativa/consentimento aplicável, o sistema prepara a
mensagem e abre o compartilhamento do WhatsApp para a escola enviar;
ele só marca “enviado” depois dessa abertura. Com Meta ativa e
consentimento do responsável principal, a cópia pode sair como PDF.
Templates opcionais: `CONTRACT_SIGNATURE_WHATSAPP_TEMPLATE` e
`CONTRACT_COPY_WHATSAPP_TEMPLATE` (parâmetros: responsável, aluno, link).

É uma assinatura eletrônica simples com trilha de auditoria, não uma
assinatura ICP-Brasil; o texto e o fluxo devem passar por revisão
jurídica/LGPD antes do uso comercial amplo.

## Scripts

| Script | O que faz |
| --- | --- |
| `pnpm dev` | Servidor de desenvolvimento |
| `pnpm build` / `pnpm start` | Build e servidor de produção |
| `pnpm typecheck` | `tsc --noEmit` (0 erros é a meta) |
| `pnpm lint` | ESLint |
| `pnpm test` | Testes unitários (Jest) |
| `pnpm test:rules` | Testes das regras do Firestore no emulador |
| `pnpm emulators` | Emuladores de Auth + Firestore (projeto `demo-gre`) |

Scripts de manutenção (rodam com o Admin SDK; a chave da conta de
serviço fica **fora** do repositório, apontada por
`GOOGLE_APPLICATION_CREDENTIALS`):

- `node scripts/check-owner-fields.mjs` — somente leitura: confere se
  todos os documentos têm o campo de dono (`userId`) e se restou algum
  `passwordHash` legado. Rode antes de publicar as regras.
- `node scripts/remove-password-fields.mjs` — dry-run por padrão;
  `--apply` remove o campo `passwordHash` legado dos documentos de
  usuário (a autenticação é só Firebase Auth; nenhum hash deve existir
  no Firestore).

## Estrutura

```
app/                  # Next.js App Router (páginas, componentes, contextos)
core/
  domain/             # entidades, casos de uso e testes (regras de negócio)
  application/        # provedores (ex.: AuthProvider)
  infra/              # implementações Firebase (repositórios, Auth)
  main/factories/     # fábricas que montam casos de uso
  types/              # tipos compartilhados (entidades, repositórios)
scripts/              # manutenção (Admin SDK)
tests/rules/          # testes das regras do Firestore (emulador)
firestore.rules       # regras de segurança versionadas
firestore.indexes.json
proxy.ts              # redirecionamento de rotas (UX; ver Segurança)
```

## Segurança

- **Autenticação é só Firebase Auth.** Nenhuma senha ou hash é gravado
  no Firestore ou no navegador; o perfil em `users/{uid}` guarda apenas
  nome e e-mail.
- **A barreira real são as regras do Firestore** (`firestore.rules`):
  cada usuário só lê e escreve documentos cujo `userId` é o seu UID
  (o perfil `users/{uid}` só é acessível pelo próprio dono, e as
  regras rejeitam qualquer escrita com `passwordHash`). As regras têm
  testes automatizados em `tests/rules/`.
- O `proxy.ts` e os guardas de rota no cliente apenas melhoram a
  experiência (redirecionar quem não está logado); eles não são a
  barreira de segurança.
- A sessão no cliente vem do `onAuthStateChanged` do Firebase Auth;
  nenhum dado de usuário é persistido em `localStorage`.

### Publicação das regras

As regras só devem ser publicadas **depois** que o código novo estiver
no ar (o código antigo fazia consultas sem o filtro de dono, que as
regras recusam). Ordem segura:

1. Deploy do código novo.
2. `node scripts/check-owner-fields.mjs` — confirmar que todos os
   documentos têm `userId` (se faltar em algum, corrigir antes).
3. `node scripts/remove-password-fields.mjs --apply` — remover hashes
   legados, se houver.
4. `firebase deploy --only firestore:rules,firestore:indexes`
5. Smoke test: login, listagens, cadastro de aluno e recuperação de
   senha.

## Privacidade e LGPD

- **Política de Privacidade pública** em `/privacidade` (acessível sem
  login). A versão vigente fica em
  `core/application/privacy/privacyPolicy.ts`
  (`PRIVACY_POLICY_VERSION`); ao publicar uma nova versão, atualize a
  constante e o texto da página — alunos com consentimento de versão
  anterior passam a aparecer como pendentes de reconsentimento.
- **Consentimento de tratamento por aluno**
  (`guardianDataConsent`): obrigatório para cadastrar aluno novo.
  Dados de saúde (alergias, medicamentos, dificuldades) só podem ser
  gravados com consentimento; a revogação apaga esses dados e mantém
  o cadastro básico. Alunos antigos sem consentimento aparecem com o
  selo "Consentimento pendente" e no banner do painel.
- **Exportação (portabilidade):** botão "Exportar dados" no cartão do
  aluno e "Exportar todos os meus dados" em **Privacidade** no menu —
  ambos geram JSON no navegador.
- **Exclusão:** apagar um aluno apaga também anotações e
  mensalidades (com confirmação pelo nome). Excluir a conta (em
  **Privacidade**) exige digitar EXCLUIR + reautenticação com a
  senha; a rota `POST /api/account/delete` apaga todos os documentos
  do dono e o usuário do Firebase Auth.
- `NEXT_PUBLIC_PRIVACY_CONTACT_EMAIL` (opcional): e-mail exibido na
  página de privacidade como canal de contato.

## CI

O workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) roda
em PRs e pushes na `main`: typecheck, lint, testes unitários, testes
das regras (emulador) e build.
