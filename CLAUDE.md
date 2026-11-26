@AGENTS.md

# dnheiro

App pessoal de finanças, de um usuário só (`ALLOWED_EMAIL`). Next.js 16 (App Router, Cache Components) + Drizzle + Neon + Auth.js. Dados chegam do Open Finance (Meu Pluggy) e de arquivos OFX/CSV.

## Comandos

```sh
pnpm test          # vitest (src/**/*.test.ts)
pnpm typecheck     # next typegen && tsc
pnpm lint
pnpm build         # pega erros de prerender (Suspense/Cache Components) que o typecheck não pega
pnpm db:generate --name <nome>   # gera migração a partir de src/db/schema.ts
pnpm db:migrate                  # aplica no banco REAL (Neon)
```

Rode `typecheck`, `lint` e `test` depois de mudanças; `build` quando mexer em páginas, layouts ou componentes com hooks de rota.

## Regras de trabalho

- **Não suba o dev server** (`pnpm dev`): o usuário roda no terminal dele.
- **Não commite sem o usuário validar.** Commits direto na `main` (projeto solo), um por mudança lógica.
- **Banco é o real.** `db:migrate` e qualquer escrita de dados (seeds, regras, categorias, correções em massa) só depois de mostrar o que será gravado e o usuário aprovar. Para checar efeito antes, faça uma prévia só de leitura.
- Regras de categoria o usuário cria à mão pela UI: entregue a lista (tipo, padrão, categoria, prioridade), não grave em lote.
- Transações antes de set/2026 ficam sem categoria de propósito; não sugira categorizar o histórico.
- Scripts avulsos (sondagens, prévias): arquivo temporário na raiz rodado com `pnpm exec tsx`, apagado em seguida; carregue `.env.local` com `dotenv`.

## Convenções

- **Dinheiro em centavos inteiros** (`integer`). Negativo = saída, positivo = entrada. `parseMoney` / `formatBRL` em `src/lib/money.ts`; `toCents` para floats da Pluggy.
- **Datas são dias de calendário em America/Sao_Paulo**, como string `YYYY-MM-DD` (`IsoDate`), colunas `date` com `mode: "string"`. Use `todayInSaoPaulo()` e os helpers de `src/lib/dates.ts`, nunca `new Date().toISOString().slice(0, 10)`.
- **Visão por competência:** compra no cartão conta no mês da compra; parcela em data da compra + (n−1) meses. Pagamento de fatura e transferência entre contas são `isTransfer` e ficam fora de Entradas/Saídas.
- **Categorias são neutras** (sem tipo receita/despesa): o líquido do mês decide onde aparecem; um reembolso na mesma categoria abate o gasto.
- **Descrição normalizada** (`normalizeDescription`: maiúsculas, sem acento, sem parcelas/dados bancários) é o que regras e fixos testam.
- Código, comentários e identificadores em inglês; textos de UI em pt-BR.
- Named exports, sem `any`, TypeScript strict.

## Arquitetura

`src/features/<feature>/` concentra cada domínio:

- `*.ts` puro (regra de negócio) + `*.test.ts` ao lado. **Lógica nova nasce pura e testada**, sem banco.
- `queries.ts` (`import "server-only"`) para leitura; `actions.ts` (`"use server"`) para escrita.
- `service.ts` quando há orquestração com banco usada por várias actions.
- `components/` para UI da feature.

Features: `accounts`, `bills` (faturas + vínculo automático de pagamento), `categories`, `rules` (motor contém/regex com prioridade, também usado pelos fixos via `compilePattern`), `import` (OFX/CSV → `prepareTransactions`), `sync` (Pluggy), `transactions` (tabela), `month` (dashboard), `net-worth` (investimentos + snapshots diários), `recurring` (despesas fixas), `transfers` (pares entre contas próprias), `inbox` (decisões pendentes), `budget` (renda esperada, divisão por grupos, tetos), `forecast` (previsão dos próximos meses por categoria + entradas planejadas).

`src/sources/` isola os provedores (`SyncableSource`; Pluggy em `sources/pluggy`, mapeamento testado em `map.ts`).

### Depois de sync e importação

Sempre nesta ordem: `autoLinkBillPayments` → `runTransferMatch` → `runRecurringMatch` (→ snapshot do patrimônio no sync). Ao adicionar um novo vínculo automático, encaixe aqui nos dois lugares (`features/sync/sync.ts` e `features/import/actions.ts`) e no preview (`dryRun`) do sync.

### Vínculos automáticos e o Inbox

Padrão comum a faturas, transferências e fixos: só vincula sozinho quando o caso é **inequívoco**; o resto vira item de revisão. Transação que chega (sync ou importação) entra com `reviewed_at` nulo e aparece no Inbox (sem categoria / classificada automaticamente) até ser confirmada ou editada à mão. Fora isso, o **Inbox é derivado** (recalculado a cada render a partir de `previewRecurringMatch` / `previewTransferMatch`), nada de tabela de pendências. Toda decisão do usuário é **gravada para não ser perguntada de novo** (`recurring_rejections`, `recurring_skips`, `transfer_rejections`). Edições manuais (categoria, transferência) nunca são sobrescritas por regras ou vínculos.

Fixos: no máximo uma ocorrência por período (`YYYY-MM` ou `YYYY`), garantido pelo índice único `transactions_recurring_period_uq`.

## Armadilhas

- **`neon-http` não tem transação interativa** (`db.transaction` falha). Para atomicidade use `db.batch([...])`; gere ids no cliente (`crypto.randomUUID()`) se uma query depende do id da outra.
- `sum()` sobre inteiros volta como string (bigint): converta com `Number(...)`.
- Drizzle lança erro em `update().set({})` vazio.
- **Cache Components:** o layout é um shell estático. Tudo que lê sessão ou dados fica dentro de `<Suspense>`; cada página e action chama `requireSession()` (o `proxy.ts` é só checagem otimista). `usePathname` suspende em rotas com parâmetro dinâmico (`/accounts/[id]/bills`): mantenha-o dentro de Suspense com fallback.
- `ON DELETE SET NULL` limpa só a coluna da FK; não crie `CHECK` que amarre essa coluna a outra (quebra exclusões em cascata).
- Unique violation: `isUniqueViolation` em `src/db/errors.ts`.

## UI

- shadcn/ui (Radix) em `src/components/ui/`, adicionados com `pnpm dlx shadcn@latest add <comp>`. O código gerado às vezes viola o lint do projeto (ex.: `setState` em effect, `Math.random` no render): corrija na fonte, não desligue a regra.
- Classes utilitárias próprias em `globals.css`: `.input`, `.btn-primary`, `.btn-secondary`. Paleta neutra `zinc`.
- Tabela de transações: **TanStack Table v9** (`useTable`, `tableFeatures`, `table.FlexRender`; API diferente da v8 — consulte `node_modules/@tanstack/react-table/skills/`). Colunas em nível de módulo; células com estado leem `RowStateContext`. Paginação, filtros e ordenação são no servidor via URL.
- Cor de categoria = bolinha ao lado do nome; o texto fica na cor normal.
- Gráficos em SVG à mão, sem biblioteca (ver `features/net-worth/components/net-worth-chart.tsx`).

## Ambiente

`.env.local` (via `vercel env pull`): `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `ALLOWED_EMAIL`, `CRON_SECRET`, `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`, `PLUGGY_ITEM_IDS` (vírgula; Meu Pluggy não lista itens). Validados em `src/lib/env.ts`. Deploy ainda não foi feito, de propósito.
