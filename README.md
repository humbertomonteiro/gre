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

## CI

O workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) roda
em PRs e pushes na `main`: typecheck, lint, testes unitários, testes
das regras (emulador) e build.
