@AGENTS.md

# dnheiro

App pessoal de finanças, de um usuário só (`ALLOWED_EMAIL`). Next.js 16 (App Router, Cache Components) + Drizzle + Neon + Auth.js. Dados chegam do Open Finance (Meu Pluggy) e de arquivos OFX/CSV.

**O produto e o modelo do dinheiro estão no `PRODUCT.md`. Ele é a referência; este arquivo só diz como trabalhar no código.**

## Antes de mudar o modelo

Antes de alterar o schema, uma fórmula de dinheiro, ou criar uma tela, feature ou conceito novo:

1. Liste os conflitos com o `PRODUCT.md` (seções "The Money Model" e "Non-goals").
2. Se houver conflito, ou se a mudança acrescentar um conceito que o `PRODUCT.md` não tem, **pare e pergunte**. Não implemente, não adapte em silêncio.
3. Uma decisão nova do usuário é registrada atualizando o `PRODUCT.md`, não como histórico neste arquivo.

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
- **Banco é o real.** `db:migrate` e qualquer escrita de dados (seeds, regras, categorias, migrações de dados, correções em massa) só depois de mostrar o que será gravado e o usuário aprovar. Para checar efeito antes, faça uma prévia só de leitura.
- Regras de categoria o usuário cria à mão pela UI: entregue a lista (tipo, padrão, categoria, prioridade), não grave em lote.
- Transações antes de set/2026 ficam sem categoria de propósito; não sugira categorizar o histórico.
- Scripts avulsos (sondagens, prévias): arquivo temporário na raiz rodado com `pnpm exec tsx`, apagado em seguida; carregue `.env.local` com `dotenv`.
- **Tela nova ou mudança grande de tela: mock HTML aprovado antes de implementar.**

## Convenções

- **Dinheiro em centavos inteiros** (`integer`). Negativo = saída, positivo = entrada. `parseMoney` / `formatBRL` em `src/lib/money.ts`; `toCents` para floats da Pluggy.
- **Valor na tela é `<Money cents format?>`** (`features/privacy/components/money.tsx`), nunca `formatBRL` direto no JSX: o modo privacidade (classe `privacy` no `<html>`, variante Tailwind `privacy:`) esconde só o que passa por ele. Texto montado no cliente (tooltip, `title`) usa `usePrivacy()` + `maskMoney`. Campos de formulário e confirmações mostram o valor.
- **Datas são dias de calendário em America/Sao_Paulo**, como string `YYYY-MM-DD` (`IsoDate`), colunas `date` com `mode: "string"`. Use `todayInSaoPaulo()` e os helpers de `src/lib/dates.ts`, nunca `new Date().toISOString().slice(0, 10)`.
- **Competência para gastos:** compra no cartão conta no mês da compra; parcela em data da compra + (n−1) meses, na categoria da compra. Pagamento de fatura e transferência entre contas são `kind = 'transfer'` e ficam fora do gasto e da renda.
- **Tipo da transação** (`kind`): `regular` (gasto e reembolso, com categoria), `income` (renda, sem categoria) ou `transfer`. Entrada sem regra chega `regular` e o A revisar pergunta "é renda?".
- **Renda é caixa:** as transações `income` do mês. Nunca prevista.
- **Categorias são só de gasto e neutras:** o gasto é o líquido das transações regulares; um reembolso na mesma categoria abate o gasto, e uma categoria com líquido positivo fica com gasto negativo (nunca vira renda). Categoria excluída (`excluded`) fica fora do gasto e do orçamento.
- **Rateio, reembolso e estorno** ("Dividir", `features/splits`): só a parte do usuário conta como gasto (`ownAmount` em `splits/split-sql.ts`); as entradas vinculadas são acertos, nunca renda.
- **Descrição normalizada** (`normalizeDescription`: maiúsculas, sem acento, sem parcelas/dados bancários) é o que regras e recorrentes testam.
- Código, comentários e identificadores em inglês; textos de UI em pt-BR. Na UI, `projects` é sempre "tag" e `goals` é "meta".
- Named exports, sem `any`, TypeScript strict.

## Arquitetura

`src/features/<feature>/` concentra cada domínio:

- `*.ts` puro (regra de negócio) + `*.test.ts` ao lado. **Lógica nova nasce pura e testada**, sem banco.
- `queries.ts` (`import "server-only"`) para leitura; `actions.ts` (`"use server"`) para escrita.
- `service.ts` quando há orquestração com banco usada por várias actions.
- `components/` para UI da feature.

`src/sources/` isola os provedores (`SyncableSource`; Pluggy em `sources/pluggy`, mapeamento testado em `map.ts`).

Telas (detalhe no `PRODUCT.md`): Início `/`, Transações `/transactions`, Categorias `/categories`, Recorrentes `/recurring`, Metas `/goals`, Contas `/accounts`, Investimentos `/investments`, Ajustes `/settings`. Rotas antigas redirecionam (`moved` em `next.config.ts`). **Cada lista mora num lugar só:** parcelas em Recorrentes, faturas no painel do cartão em Contas, regras em Ajustes (o painel da categoria mostra as dela em chips), revisão no card A revisar do Início.

### Depois de sync e importação

Sempre nesta ordem: regras de categoria → `autoLinkBillPayments` → `runTransferMatch` → `runRecurringMatch` (→ fotos diárias e `recordReached` das metas no sync). Ao adicionar um novo vínculo automático, encaixe aqui nos dois lugares (`features/sync/sync.ts` e `features/import/actions.ts`) e no preview (`dryRun`) do sync.

### Vínculos automáticos e revisão

Padrão comum a faturas, transferências e recorrentes: só vincula sozinho quando o caso é **inequívoco**; o resto vira pergunta. Transação que chega entra com `reviewed_at` nulo. As perguntas são **derivadas** (recalculadas a cada render, sem tabela de pendências) e respondidas no painel da transação, aberto pelo card A revisar do Início (`features/review/components/review-card.tsx`); responder marca como revisada. Mudar a categoria também marca. Confirmar em lote nunca responde pergunta. Toda decisão é **gravada para não ser perguntada de novo** (`recurring_rejections`, `recurring_skips`, `transfer_rejections`, `project_rejections`, `split_rejections`). Edições manuais (categoria, transferência) nunca são sobrescritas por regras ou vínculos.

Recorrentes: no máximo uma ocorrência por período (`YYYY-MM` ou `YYYY`), garantido pelo índice único `transactions_recurring_period_uq`.

## Armadilhas

- **`neon-http` não tem transação interativa** (`db.transaction` falha). Para atomicidade use `db.batch([...])`; gere ids no cliente (`crypto.randomUUID()`) se uma query depende do id da outra.
- `sum()` sobre inteiros volta como string (bigint): converta com `Number(...)`.
- Drizzle lança erro em `update().set({})` vazio.
- **Cache Components:** o layout é um shell estático. Tudo que lê sessão ou dados fica dentro de `<Suspense>`; cada página e action chama `requireSession()` (o `proxy.ts` é só checagem otimista). `usePathname` suspende em rotas com parâmetro dinâmico: mantenha-o dentro de Suspense com fallback.
- **Ações no header** vêm do slot `src/app/(app)/@header`: toda tela tem ali uma `page.tsx` (vazia, se não tiver ações), senão a navegação no cliente mantém o header da tela anterior. Estado que vive no cliente da página (o "selecionar a página" de Transações) vai antes do título por `useHeaderLead` (`components/header-lead.tsx`), não pelo slot. Nada de catch-all no slot: ele casa também `/login` (fora do grupo) e quebra a validação estrita de rotas e o Instant em todas as telas.
- `ON DELETE SET NULL` limpa só a coluna da FK; não crie `CHECK` que amarre essa coluna a outra (quebra exclusões em cascata).
- Unique violation: `isUniqueViolation` em `src/db/errors.ts`.

## UI

- shadcn/ui (Radix) em `src/components/ui/`, adicionados com `pnpm dlx shadcn@latest add <comp>`. O código gerado às vezes viola o lint do projeto (ex.: `setState` em effect, `Math.random` no render): corrija na fonte, não desligue a regra.
- **Visual em `DESIGN.md`; siga-o em toda mudança de UI.** Só tema escuro (`dark` fixo no `<html>`, sem seletor de tema), fonte Geist, um acento azul (`primary`). Valores sem sinal: saída na cor do texto, entrada em verde; vermelho só para alerta, laranja para atenção. Barra de orçamento da categoria: verde até 85%, laranja até 100%, vermelho acima. Início segue o Polar (cards separados em duas colunas, número principal grande e leve); listas seguem o Copilot (linhas soltas, sem chips nem legendas repetidas). Mock de referência: https://claude.ai/code/artifact/f800dc1b-f842-4992-8b37-88002c8589c8. Classes próprias em `globals.css`: `.card`, `.input`. Botão é sempre o `<Button>` do shadcn (variantes ajustadas ao `DESIGN.md`); linhas clicáveis, chips e células editáveis seguem `<button>` cru.
- **Molde de toda tela:** card de resumo no topo (o único card da tela; Transações não tem nenhum), lista embaixo solta no canvas (`.flat`: sem divisória, separada só por espaço), painel de detalhe à direita sempre presente (`DetailPanel` em `components/detail-panel.tsx`, estado vazio "Selecione para ver detalhes"); o corpo segue um esqueleto só (`PanelTop`, gráfico, `PanelProps`, listas), com cada informação uma vez (`DESIGN.md`, Detail panel); no celular o painel abre por cima. Exceções: o Início (cards em duas colunas, no estilo do Polar: gasto do mês e A revisar à esquerda, Categorias e Próximas cobranças à direita; o painel abre só pelo A revisar, por cima: `PanelFrame overlay`) e Ajustes (página única de configuração).
- **Onde ficam as ações:** criar fica no header da tela (slot `@header`; um "+" com menu quando há mais de um tipo). As ações do item selecionado (Editar, Renomear, Mudar categoria, Editar regra, Encerrar, Excluir) ficam no menu "⋯" da barra do painel, ao lado do X (`DropdownMenu` em `actions` do `DetailPanel`); Excluir por último, depois de um separador, em vermelho. Se houver uma ação principal óbvia, ela pode ficar visível como botão ao lado do "⋯". Configurações raras não ficam expostas no corpo do painel (exceções, em chips: a regra de identificação do recorrente e as regras da categoria). Sem botão "+ adicionar" no corpo do painel: o filho se liga pelo próprio painel (a aplicação vai para a meta pela propriedade Meta, em Investimentos); criar sem outro lugar (nova regra da categoria) fica no "⋯".
- Sidebar plano, sem submenus, com contas (saldo) e cartões (fatura) embaixo dos itens, levando ao painel em Contas; no rodapé só Ajustes e Sincronizar. Sair fica no fim de Ajustes. No celular (abaixo de md) o sidebar dá lugar à tab bar (`components/tab-bar.tsx`, abas em `PHONE_TABS`/`PHONE_MORE` de `nav-links.tsx`); o que flutua embaixo (barra de lote, toasts) se posiciona por `--bottom-chrome`.
- Lista de transações: agrupada por dia, com painel lateral; **TanStack Table v9** só para a seleção de linhas (com shift) — API diferente da v8, consulte `node_modules/@tanstack/react-table/skills/`. Paginação e filtros são no servidor via URL.
- Cor (conta, meta, tag) = bolinha `ColorDot` (`components/color-dot.tsx`) ao lado do nome, com contorno fino; o texto fica na cor normal. Categoria em linha de transação, recorrente e parcela, seletor, filtro e lista do painel do grupo é a pill tingida `ColorPill` (`components/color-pill.tsx`; `OptionSelect pill`); no topo do painel do recorrente é a pill acima do nome; no topo dos outros painéis e na lista de Categorias continua bolinha + nome.
- Gráficos com o componente `chart` do shadcn (Recharts), cores pelos tokens do tema. Não adicionar outra lib de gráfico sem decisão do usuário.
- Feedback depois de uma ação é toast (`sonner`, embaixo no centro, um por vez). Edição em lote e mudança de tipo da transação levam "Desfazer" (`toastWithUndo` em `features/transactions/components/undo-toast.ts`): a action devolve o retrato antes/depois (`features/transactions/undo.ts`) e o desfazer é tudo ou nada.
- Confirmação antes de apagar, desvincular ou encerrar: `useConfirm()` (`components/confirm-dialog.tsx`), nunca `window.confirm`. Título é a pergunta com o que é afetado, descrição o efeito no resto, botão com o verbo; `destructive` (vermelho) para o que não se desfaz no mesmo lugar.

## Ambiente

`.env.local` (via `vercel env pull`): `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `ALLOWED_EMAIL`, `CRON_SECRET`, `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`, `PLUGGY_ITEM_IDS` (vírgula; Meu Pluggy não lista itens). Validados em `src/lib/env.ts`. Produção na Vercel em `dnheiro.danielborges.me` (deploy automático a cada push na `main`; sync diário pelo cron do `vercel.json`, 9h UTC).
