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
- **Modelo do dinheiro: Renda − Fixos − Gasto alvo = Cabe guardar.** Renda (o que entrou + os contracheques previstos que ainda não caíram + dívidas a receber com vencimento no mês) − Fixos (recorrentes + parcelas + gastos previstos + dívidas a pagar com vencimento no mês, cada um contado uma vez: max(previsto, realizado); dívida conta só o que falta) − **Gasto alvo** do dia a dia (`spending_targets`, padrão ou só no mês; sem alvo, a média real de 3 meses) = **Cabe guardar** (capacidade), mostrado ao lado do que as metas com prazo pedem, **sem dividir automaticamente** entre elas. **Restam = verba − gasto do dia a dia** (sem transferências), onde verba = min(alvo, Vindo de + Renda − Fixos): guardar fica ao lado, nunca é descontado antes do dia a dia (`dayToDay` em `month/overview.ts`, decisão de 2026-12-01). Aplicar mais do que cabe não vira "passou": aparece como nota, com o excedente e o quanto o mês fecha (o que o mês tem − aplicado − gasto). O "Vindo de" previsto (mês em andamento → seguinte) = o que o mês tem − max(gasto, verba) − aplicado: o que cabe guardar e não foi aplicado passa adiante (`expectedClose` em `budget/capacity.ts`). Guardar do mês (card Guardar, metas): no mês atual, cada motivo conta max(o que pede, o que foi aplicado); no mês passado, só o aplicado (compras − vendas dos ativos; dividendo reinvestido conta como depósito; um resgate é guardado negativo). "Guardado no mês" do Início é sempre o aplicado de verdade. `plan.free`/`plan.left` (Vindo de + Renda − Fixos − Guardar) só sobram na faixa dos meses passados ("Para o dia a dia", "fechou em"); não existe mais "Livre" na UI. O gasto de uma viagem é gasto normal do mês. Tetos por categoria detalham o alvo. Lógica pura em `budget/plan.ts`, `budget/capacity.ts`, `month/overview.ts` e `funds/funds.ts`.
- **Renda calculada da folha** (`features/income`): salário bruto + categoria em `salary_settings`, férias em `vacations`. `payroll.ts` reproduz os contracheques (INSS por ano, férias pagas antes com 1/3 e descontadas proporcionalmente do salário dos meses em que caem, 13º em nov/dez ou adiantado com as férias). O salário de um mês cai no início do seguinte. Depósitos da categoria do salário pagam os contracheques previstos em ordem de data; o que caiu vale pelo real, mês passado conta só o recebido. Rendas irregulares (Renda extra/KKO) nunca entram na previsão, só somam quando caem.
- **Aplicações têm um motivo** (tabela `reserves`, feature `funds`; na UI não há nome coletivo, cada motivo aparece pelo nome): por que o dinheiro está aplicado (Emergência, uma viagem, Investimentos = o padrão, `is_default`). Cada aplicação pertence inteira a um motivo (`investments.fund_id`); saldo = saldo real das aplicações. Motivo tem meta (`target_amount`) e prazo (`target_month`) opcionais: com meta e prazo **pede** o que falta ÷ meses até o prazo; só com meta mostra o progresso; sem meta, o saldo. Chegada "no seu ritmo de aportes" = média das aplicações líquidas desde o primeiro aporte do motivo nos últimos 12 meses (`arrivalAtPace`). Criados e editados em Patrimônio; Planejamento só lê. Excluir um motivo passa as aplicações para o padrão. Aplicação nova cai no padrão e aparece no Inbox até ser confirmada (`fund_confirmed_at`). Não existe fila de prioridade, R$/mês digitado nem "pago pelo fundo" (decisão de 2026-11-30).
- **Tags** (tabela `projects`, feature `projects`; na UI sempre "tag"): agrupam transações de um assunto (nome, cor, padrão opcional que sugere a tag no Inbox), sem ligação com aplicações nem com o orçamento.
- **Descrição normalizada** (`normalizeDescription`: maiúsculas, sem acento, sem parcelas/dados bancários) é o que regras e fixos testam.
- Código, comentários e identificadores em inglês; textos de UI em pt-BR.
- Named exports, sem `any`, TypeScript strict.

## Arquitetura

`src/features/<feature>/` concentra cada domínio:

- `*.ts` puro (regra de negócio) + `*.test.ts` ao lado. **Lógica nova nasce pura e testada**, sem banco.
- `queries.ts` (`import "server-only"`) para leitura; `actions.ts` (`"use server"`) para escrita.
- `service.ts` quando há orquestração com banco usada por várias actions.
- `components/` para UI da feature.

Áreas da UI, no sidebar com as páginas de cada área listadas embaixo (shadcn `Collapsible` + `SidebarMenuSub` em `components/nav-links.tsx`; o nome da área abre/fecha, sem abas no topo das páginas, cada página com o próprio título): Início (`/`, só o dia de hoje; `?m=` antigo redireciona para o Orçamento), Inbox (`/inbox`, decisões pendentes), Transações (Lista `/transactions`, Faturas `/transactions/bills`, Tags `/transactions/tags`), Planejamento (Orçamento `/planning`, que navega meses com `?m=`; Próximos meses `/planning/upcoming`, só a projeção; Compromissos `/planning/commitments`: recorrentes, parcelas, gastos previstos e a receber e a pagar, com os Fixos do mês no topo), Patrimônio (`/net-worth`: aplicações agrupadas por motivo) e Ajustes (`/settings`: contas e cartões, categorias, regras, salário e férias, sincronizar e importar). O Sincronizar do rodapé do sidebar sincroniza direto (sem prévia; a prévia e o cancelamento ficam em Ajustes). Cada lista mora num lugar só: parcelas só em Compromissos (Faturas e Próximos meses resumem e apontam para lá). Rotas antigas redirecionam (`moved` em `next.config.ts`).

Features: `accounts`, `bills` (faturas + vínculo automático de pagamento), `categories`, `rules` (motor contém/regex com prioridade, também usado pelos fixos via `compilePattern`), `import` (OFX/CSV → `prepareTransactions`), `sync` (Pluggy), `transactions` (lista, revisão, painel lateral), `month` (blocos do Início e o Restam, `dayToDay`), `budget` (Orçamento: renda, fixos, guardar, cabe guardar e tetos), `income` (salário, férias e 13º), `funds` (motivo das aplicações, meta e ritmo), `planned` (gastos previstos), `installments` (parcelas futuras), `cash-flow` (projeção de caixa dos próximos dias), `investments` + `net-worth` (ativos, movimentações, snapshots diários), `recurring` (despesas fixas), `transfers` (pares entre contas próprias), `debts` (a receber e a pagar), `projects` (tags), `inbox` (decisões pendentes).

`src/sources/` isola os provedores (`SyncableSource`; Pluggy em `sources/pluggy`, mapeamento testado em `map.ts`).

### Depois de sync e importação

Sempre nesta ordem: `autoLinkBillPayments` → `runTransferMatch` → `runRecurringMatch` (→ snapshot do patrimônio no sync). Ao adicionar um novo vínculo automático, encaixe aqui nos dois lugares (`features/sync/sync.ts` e `features/import/actions.ts`) e no preview (`dryRun`) do sync.

### Vínculos automáticos e o Inbox

Padrão comum a faturas, transferências e fixos: só vincula sozinho quando o caso é **inequívoco**; o resto vira item de revisão. **O Inbox é o único lugar de decisões.** Transação que chega (sync ou importação) entra com `reviewed_at` nulo e fica no Inbox até ser confirmada ou editada à mão. As perguntas são **derivadas** (recalculadas a cada render a partir de `previewRecurringMatch` / `previewTransferMatch` e das sugestões de tag e de dívida), nada de tabela de pendências. `splitInbox` (`features/inbox/items.ts`) separa as perguntas sobre uma transação, feitas no painel lateral dela (responder também marca como revisada), dos itens sem transação (recorrente que não apareceu, dívida vencida), que viram cartões no topo junto das aplicações sem motivo confirmado. A lista do Inbox = transações não revisadas ou com pergunta, as com pergunta primeiro; confirmar em lote nunca responde pergunta. O card Pendências do Início só aponta para o Inbox. Toda decisão do usuário é **gravada para não ser perguntada de novo** (`recurring_rejections`, `recurring_skips`, `transfer_rejections`). Edições manuais (categoria, transferência) nunca são sobrescritas por regras ou vínculos.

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
- Visual em `DESIGN.md`: cards brancos (`.card`) sobre fundo cinza claro (`bg-canvas`), um acento azul (`primary`, `brand-soft`), paleta neutra `zinc`, tema escuro derivado dos tokens. Classes próprias em `globals.css`: `.card`, `.input`, `.btn-primary`, `.btn-secondary`. Mudança de tela nova ou grande: mock HTML aprovado antes de implementar.
- Lista de transações: agrupada por dia, com painel lateral; **TanStack Table v9** só para a seleção de linhas (com shift) — API diferente da v8, consulte `node_modules/@tanstack/react-table/skills/`. Paginação e filtros são no servidor via URL.
- Cor (conta, categoria, motivo, tag) = bolinha `ColorDot` (`components/color-dot.tsx`) ao lado do nome, com contorno fino para qualquer cor aparecer nos dois temas; o texto fica na cor normal.
- Gráficos em SVG à mão, sem biblioteca (ver `features/month/components/spend-chart.tsx`).
- Confirmação antes de apagar, desvincular ou encerrar: `useConfirm()` (`components/confirm-dialog.tsx`), nunca `window.confirm`. Título é a pergunta com o que é afetado, descrição o efeito no resto, botão com o verbo; `destructive` (vermelho) para o que não se desfaz no mesmo lugar.

## Ambiente

`.env.local` (via `vercel env pull`): `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `ALLOWED_EMAIL`, `CRON_SECRET`, `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`, `PLUGGY_ITEM_IDS` (vírgula; Meu Pluggy não lista itens). Validados em `src/lib/env.ts`. Deploy ainda não foi feito, de propósito.
