## O que muda

Descreva em poucas linhas o que este PR faz e por quê.

## Como foi verificado

- [ ] `pnpm typecheck` limpo
- [ ] `pnpm lint` 0 erros / 0 avisos
- [ ] `pnpm test` verde
- [ ] `pnpm test:rules` verde (se mexeu em `firestore.rules`)
- [ ] `pnpm build` OK
- [ ] Testado no emulador / navegador (descreva o que foi exercitado)

## Impacto em dados e produção

- [ ] Sem impacto em dados
- [ ] Exige migração de dados (descreva o passo a passo: backup → dry-run → conferência → apply → confirmação)
- [ ] Exige republicar `firestore.rules` após o merge
- [ ] Exige novas variáveis de ambiente (liste os nomes, nunca os valores)

## Observações

Riscos, decisões e o que ficou de fora.
