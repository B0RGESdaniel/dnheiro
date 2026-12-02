# Migração: do modelo atual para o novo

Documento de trabalho da simplificação do dnheiro. O `PRODUCT.md` descreve **onde o app chega**; este arquivo descreve **o que muda em relação a hoje e em que ordem**. Quando todas as fases estiverem prontas, este arquivo é apagado.

## Como usar

- Uma fase por sessão, em plan mode: ler este arquivo e o `PRODUCT.md`, propor o plano da fase, esperar aprovação.
- Cada fase termina com o app funcionando: `typecheck`, `lint`, `test` e `build` passando.
- **O banco é o real (Neon).** Toda migração de dados começa com uma prévia só de leitura do que será alterado; `db:migrate` e escritas só depois de aprovação.
- Tela nova ou mudança grande de tela: mock HTML aprovado antes de implementar (regra do `CLAUDE.md`).
- Cada fase ajusta o sidebar e os redirects (`moved` em `next.config.ts`) para as telas que cria ou remove.
- Todo gráfico novo usa o componente `chart` do shadcn (Recharts). Os dois gráficos em SVG à mão são migrados nas fases que mexem neles (6 e 8).
- **Código órfão é esperado.** Entre a Fase 1 e a Fase 3, `income`, `debts` e `planned` continuam no código sem ninguém que os use no orçamento. Não refatorar nem adaptar esses módulos no meio do caminho: eles são removidos nas Fases 2 e 3.
- Se algo do plano conflitar com o código ou com os dados reais, **parar e perguntar**. Não decidir sozinho.

---

## De → para

### Modelo do mês

| Hoje | Novo |
|---|---|
| Renda − Fixos − Gasto alvo = Cabe guardar | orçamento − gasto, por categoria ou grupo |
| `spending_targets` (gasto alvo) | sai; o orçamento total é a soma das categorias |
| `budget_lines` como tetos do dia a dia (recorrentes fora) | `budget_lines` como orçamento da categoria (recorrentes **dentro**) |
| Fixos = bloco com `max(previsto, realizado)` | fixos são categorias comuns, com os recorrentes dentro; o usuário pode agrupá-las |
| Subcategorias (`categories.parent_id`, um nível) | categorias planas + **grupos de categorias** (entidade própria, com orçamento não atribuído) |
| Vindo de, verba, carry, `expectedClose`, `monthCapacity`, `monthPlan.free/left`, `dayToDay` | sai tudo; cada mês começa do zero |
| Renda = recebido + contracheques previstos + dívidas a receber | renda = o que entrou no mês (só informativa) |
| `isTransfer` como único "fora do gasto" | + `categories.excluded` (categorias excluídas, visíveis na UI) |

### Módulos

| Hoje | Novo |
|---|---|
| `features/income` (folha, INSS, férias, 13º), `salary_settings`, `vacations`, `/settings/salary` | sai, sem substituto: renda é o que entrou, o salário não é previsto nem vira recorrente |
| `features/debts` (a pagar, a receber, vencimentos), `debts`, `debt_payments`, `debt_rejections` | sai, **menos o rateio**, que vira feature própria (ver abaixo) |
| Rateio = `debts.split = true` | `features/splits`: rateio, reembolso e estorno com um mecanismo só |
| `features/planned`, `planned_entries` (tabela `planned_incomes`) | sai |
| `features/funds`, `reserves` (motivos), `investments.fund_id` (aplicação inteira, motivo padrão) | `features/goals`: metas com estados, modo de progresso e alocações |
| `features/cash-flow` (projeção de saldo) | fica só o necessário para "Próximas 2 semanas" (recorrentes + vencimento de faturas) |
| `features/inbox` (`splitInbox`, perguntas derivadas) | a lógica das perguntas fica; a tela sai |
| `features/month` (blocos do Início, `dayToDay`, fechamento) | reescrita para os cards do Início |
| `features/budget` (plan, capacity, carry, plan-queries) | reescrita: orçamento por categoria |

### Telas e rotas

| Hoje | Novo |
|---|---|
| `/` Início (8 blocos) | `/` Início (5 cards) |
| `/transactions` | `/transactions` com abas Todas e Revisão |
| `/inbox` | → `/transactions?tab=review` |
| `/transactions/bills` | painel do cartão em `/accounts` |
| `/transactions/tags`, `/transactions/tags/[id]` | filtro em `/transactions`; gerenciar em `/settings` |
| `/planning` (Orçamento) | `/categories` |
| `/planning/upcoming` | sai (projeção fica para o futuro) |
| `/planning/commitments` | `/recurring` |
| `/net-worth` | `/accounts` (patrimônio, contas, cartões) + `/investments` + `/goals` |
| `/settings` + 4 subpáginas | `/settings` página única; categorias e regras vão para `/categories` |

O sidebar perde as áreas com submenu e passa a ter 7 itens planos, a lista de contas e cartões com saldo, e Ajustes/Sincronizar no rodapé.

---

## Mudanças de schema

- **`categories`**: `excluded boolean not null default false`; `group_id` (FK para `category_groups`, `ON DELETE SET NULL`, nulo = sem grupo); drop `parent_id` depois de achatar (ver migração de dados).
- **`category_groups`** (nova): `name`, ordem (`position`). **Sem cor:** o grupo não é categoria (não recebe transações, não tem regras nem bolinha). Uma categoria pertence a no máximo um grupo. Excluir o grupo desagrupa as categorias.
- **Orçamento não atribuído do grupo**: mesma regra de valor padrão/por mês das `budget_lines`. *Decidido na Fase 1:* `budget_lines` ganhou `group_id` (exatamente um de `category_id`/`group_id`, unicidade por mês + dono). Total do grupo = soma das categorias + não atribuído.
- **`budget_lines`**: muda o significado (orçamento da categoria, recorrentes dentro).
- **`spending_targets`**: drop.
- **`splits`** (nova) e **`split_settlements`** (nova), substituindo `debts` com `split = true` e os `debt_payments` deles:
  - `splits`: `transaction_id` (despesa, único), `expected_back`, `people`, `includes_me`, `closed_at`, `kind` derivável (rateio, reembolso, estorno).
  - `split_settlements`: `split_id`, `transaction_id` (entrada), `amount`. Uma entrada pode acertar vários rateios.
  - `ownAmount` (`splits/split-sql.ts`) lê essas tabelas.
- **`debts`, `debt_payments`, `debt_rejections`**: drop (depois de migrar os rateios).
- **`planned_incomes`**: drop.
- **`salary_settings`, `vacations`**: drop.
- **`reserves` → `goals`** (renomear ou recriar):
  - mantém `name`, `color`, `target_amount`, `target_month` (data final);
  - novos: `progress_mode` (`target_date` | `monthly`), `monthly_amount`, `reactivate_on_dip boolean`, `reached_at` (primeira vez que atingiu o objetivo) e `archived_at`;
  - **sem coluna de status**: o estado é derivado (arquivada se `archived_at`; pronta se guardado ≥ objetivo, ou `reached_at` preenchido e `reactivate_on_dip` desligado; senão ativa). `reached_at` é gravado no sync e nas actions que mudam alocações ou gastos atribuídos;
  - sai `is_default` (não existe mais motivo padrão).
- **`goal_allocations`** (nova): `goal_id`, `investment_id`, `amount` (null = aplicação inteira). Uma aplicação inteira pertence a uma meta só; partes podem ser de metas diferentes, com soma ≤ saldo (validado na action).
- **`goal_spending`** (nova): `transaction_id` (único), `goal_id`. É o gasto pago pela meta.
- **`investments`**: drop `fund_id`, `fund_confirmed_at`.
- **`accounts`**: `counts_as_investment boolean not null default false`, para contas de corretora.

## Migração de dados

Para cada item: prévia só de leitura → mostrar ao usuário → aprovação → escrita.

1. **Rateios**: cada `debts` com `split = true` vira um `splits`; os `debt_payments` dele viram `split_settlements`. Conferir que o `ownAmount` de cada transação é o mesmo antes e depois.
2. **Dívidas comuns** (`split = false`): listar para o usuário. Não migram; ele decide se viram tag. *Decidido: a única ("Ano novo", a pagar R$ 280) é descartada.*
3. **Gastos previstos**: listar para o usuário. Não migram. *Prévia: nenhum.*
4. **Motivos → metas**: cada `reserves` vira `goals`; cada aplicação com `fund_id` vira uma alocação inteira. O motivo padrão (`is_default`) não vira meta, e as aplicações dele ficam sem meta. `progress_mode`: `target_date` quando há `target_month`; a Emergência vira `monthly`. *Decidido: Emergência R$ 200/mês.*
5. **Orçamentos**: listar as `budget_lines` atuais. Como os recorrentes passam a contar dentro da categoria, o usuário revisa os valores. O gasto alvo atual (`spending_targets`) é mostrado como referência e descartado. *Prévia: nenhum gasto alvo; linhas Alimentação 700, Transporte 500, Uber/99 300.*
6. **Achatar subcategorias**: toda subcategoria vira categoria independente (`parent_id` nulo); **nenhum grupo é criado** — o usuário organiza depois pela UI. Conferir também o que hoje soma filhas na mãe (top categorias, relatórios) e passa a mostrar cada uma separada. *Decidido: as `budget_lines` ficam como estão (a linha da mãe passa a valer só para ela; Transporte e Uber/99 passam a somar); o usuário reajusta pela UI depois de criar os grupos.*

---

## Fases

### Fase 0 — Preparação
- Substituir `PRODUCT.md` e `CLAUDE.md` pelas versões novas e adicionar este arquivo.
- Prévia só de leitura do banco: contar e listar tudo o que a seção "Migração de dados" toca.
- **Pronto quando:** o usuário viu os números e decidiu os itens 2, 3, 4 (valor da Emergência), 5 e 6. *Concluída em 2026-12-02.*

### Fase 1 — Modelo do mês e tela Categorias
- `categories.excluded`; drop `spending_targets`.
- Achatar subcategorias (item 6 da migração de dados) e criar `category_groups` + `categories.group_id`, com o orçamento não atribuído do grupo. Só a funcionalidade: nenhum grupo é criado pela migração.
- Lógica pura nova: gasto e orçamento por categoria e grupo (com testes), substituindo `budget/plan.ts`, `capacity.ts`, `carry.ts` e `dayToDay`.
- Tela `/categories` (substitui `/planning`): resumo gasto × orçamento + renda do mês, grupos, excluídas, navegação de mês, painel da categoria com histórico, métricas por ano, regras e transações. Criar e editar categorias e regras aqui.
- Início, mudança mínima: o bloco do Restam que existe hoje passa a mostrar "X restam de Y orçados" com o modelo novo. O card completo (com o gráfico do ritmo) é da Fase 8.
- Instalar o `chart` do shadcn (`pnpm dlx shadcn@latest add chart`) e mapear as cores do gráfico para os tokens do `DESIGN.md` (claro e escuro). Os gráficos de Categorias já nascem com a lib.
- **Pronto quando:** nenhum código usa Vindo de, verba, alvo ou `max(previsto, realizado)`; `/planning` e `/settings/categories` e `/settings/rules` redirecionam.
- *Feito em 2026-12-02:* migrações 0045 (grupos, `excluded`, achatamento) e 0046 (drop de `parent_id`, `spending_targets`, cor do grupo). `/planning/upcoming` e o fechamento do mês saíram junto (dependiam do carry). Compromissos perdeu o bloco Fixos e virou item próprio no sidebar até a Fase 4. As regras de transferência (sem categoria) ficam num card abaixo da lista de Categorias.

### Fase 2 — Rateio, reembolso e estorno
- Tabelas `splits` e `split_settlements`, migração dos rateios, `ownAmount` apontando para elas.
- Estorno vinculado à compra conta no mês da compra.
- Reescrever a pergunta "é o acerto do rateio W?" sobre `splits` (mesma janela de candidatos e mesma ordem de hoje, `rankSettlementCandidates`), com as rejeições gravadas numa tabela própria no lugar de `debt_rejections`.
- Remover `features/debts`, as demais perguntas de dívida em `inbox` e as tabelas de dívida.
- **Pronto quando:** os totais por categoria dos últimos meses são iguais antes e depois (para rateios).
- *Feito em 2026-12-02:* migrações 0047 (`splits`, `split_settlements`, `split_rejections` + cópia do rateio) e 0048 (drop de `debts`, `debt_payments`, `debt_rejections`); totais por categoria de 2026 e `ownAmount` idênticos antes e depois. Sem acerto "à mão" (nenhum no dado real): todo acerto é uma entrada. O tipo é derivado: estorno quando a entrada volta no mesmo cartão de crédito da compra; reembolso quando voltou tudo; rateio no resto. A pergunta da Revisão vale para a entrada com o valor exato do que falta, dentro da janela −7/+120 dias da despesa. A projeção do Início perdeu as dívidas.

### Fase 3 — Renda e previstos
- Remover `features/income`, `salary_settings`, `vacations`, `/settings/salary`.
- Remover `features/planned` e `planned_incomes`.
- Renda = o que entrou no mês.
- **Pronto quando:** nenhum código referencia folha, contracheque previsto ou gasto previsto.
- *Feito em 2026-12-02:* migração 0049 (drop de `planned_incomes`, `salary_settings`, `vacations`). `features/income`, `features/planned` e `/settings/salary` saíram (redireciona para `/settings`). A projeção do caixa não tem mais contracheques, e o "Saldo previsto" saiu do "Próximos 14 dias" do Início (sem o salário ele ficava negativo; o `PRODUCT.md` define o card como recorrentes e vencimentos de fatura).

### Fase 4 — Recorrentes
- Tela `/recurring` (substitui `/planning/commitments`): a pagar × pago, este mês, atrasados, futuros, seção Parcelas. Recorrentes são só de saída: `recurring_expenses.direction` pode sair (nenhum recorrente de entrada no banco).
- Painel: critérios em chips editáveis (a partir de `recurring_expenses` e `recurring_charges`), linha do tempo, total por ano, transações vinculadas.
- O card "recorrente que não apareceu" do Inbox vira "Atrasado" aqui.
- *Feito em 2026-12-02:* migração 0050 (drop de `recurring_expenses.direction` e `kind`, e do enum `recurring_kind`; `recurring_direction` fica para as tags). `/recurring` substitui Compromissos (`/planning/commitments` redireciona). Atrasado = período que o reconhecimento marca como "missing"; as ações (escolher a transação, não teve, foi cancelada) ficam no painel. Os chips editam um campo por vez e salvam o recorrente inteiro. O painel da parcela mostra a compra e as parcelas já lançadas; o link de faturas segue para `/transactions/bills` até a Fase 6.

### Fase 5 — Metas
- Schema de `goals`, `goal_allocations`, `goal_spending`; migração dos motivos; drop de `investments.fund_id`.
- Tela `/goals`: toggle este mês ↔ desde o início, estados, painel com gráfico e alocações.
- Atribuir gasto à meta pelo painel da transação; gasto pago pela meta sai do orçamento da categoria.
- "A resgatar" para alocação inteira; redução direta para alocação parcial.
- Some a pergunta "qual o motivo desta aplicação?".
- *Feito em 2026-12-02:* migrações 0051 (`goals`, `goal_allocations`, `goal_spending`, `investments.goal_reviewed_at` + cópia dos motivos: 3 metas, 4 alocações inteiras; Investimentos não virou meta) e 0052 (drop de `reserves`, `investments.fund_id` e `fund_confirmed_at`). `/goals` com resumo este mês ↔ desde o início, Ativas/Prontas/Arquivadas, painel com gráfico (caminho tracejado até o valor), alocações, gastos pagos, "voltar a Ativa" e "Concluir agora". O "a resgatar" é abatido pelos SELL das aplicações inteiras da meta com data ≥ a do gasto, com "Já resgatei" manual (o Pluggy não mandou os SELL de 04/11). Meta só de partes: o gasto reduz uma parte na hora (até zero; `goal_allocations.amount >= 0`) e é devolvido ao remover. Aplicação nova aparece em Metas ("N aplicações novas sem meta") até ser alocada ou deixada sem meta. "Pago por uma meta" no painel da transação; a categoria mostra "pago por metas" fora do orçamento. `/net-worth` perdeu o agrupamento por motivo (a meta virou coluna) e a Inbox perdeu a pergunta da aplicação.

### Fase 6 — Contas e Investimentos
- Tela `/accounts`: gráfico de patrimônio com seleção de contas, seções Contas e Cartões; painel do cartão com faturas (substitui `/transactions/bills`).
- Tela `/investments`: total e histórico, aplicações com rendimento sem aportes, liquidez, vencimento e meta; alocação por liquidez ou tipo.
- `accounts.counts_as_investment`.
- Migrar `features/investments/components/growth-chart.tsx` (SVG à mão) para o `chart` do shadcn; o gráfico de patrimônio e as sparklines já nascem com a lib.
- `/net-worth` redireciona.
- *Feito em 2026-12-02:* migrações 0053 (`account_snapshots`, `accounts.counts_as_investment`) e 0054 (drop de `net_worth_snapshots`: o histórico do patrimônio vem das fotos por conta e por aplicação e recomeça no primeiro sync). O sync grava o saldo do cartão do Pluggy (negativo, com parcelas futuras) e ele é a dívida no patrimônio. `/accounts`: patrimônio com período e contas tiradas do gráfico pela URL (`hide`), Contas (sparkline e variação de 30 dias) e Cartões (fatura atual e fechadas não pagas); painel da conta (saldo, "tratar como investimento", últimas transações) e do cartão (itens da fatura atual, próximas faturas, histórico com vincular/desvincular pagamento). `/investments`: total com o gráfico de aportes × rendimento em Recharts, alocação por liquidez ou tipo, aplicações com rendimento (saldo − aplicado, "—" sem valor aplicado) e painel da aplicação. `/net-worth` e `/transactions/bills` redirecionam para `/accounts`.

### Fase 7 — Transações e revisão
- Abas Todas e Revisão; badge no sidebar; marcador de revisão e de pergunta na linha.
- Perguntas no painel; responder avança para o próximo item.
- Filtros de período e intervalo; totais gasto, recebido e líquido.
- Remover `/inbox` e `/transactions/tags`; tags gerenciadas em Ajustes.
- *Feito em 2026-12-02:* sem mudança de schema. `features/inbox` virou `features/review` (tipos `Review*`, `getReview`, `reviewCount`). Filtros na URL: `tab=review`, `period` (últimos 3 meses, este ano, ano passado; este mês e mês passado seguem como `m`), `recurring` (`any` ou id) e `review` (só na aba Todas; o antigo `review=1` abre a Revisão). O período virou um seletor ao lado do título; a aba Revisão ignora o período e aplica os outros filtros. Card de resumo gasto · recebido · líquido. No painel da Revisão, "N de M · Pular ›", e responder a última pergunta avança; na aba Todas, "Revisada" não avança. Lote ganhou "Marcar como não revisadas" (`markUnreviewed`). `/inbox` → `/transactions?tab=review`; páginas de tag saíram (o resumo por mês e as últimas transações da tag também), tags numa seção de `/settings`. Sidebar: Transações plano com o badge da Revisão; card Pendências do Início aponta para a aba.

### Fase 8 — Shell, Início e Ajustes
- Sidebar final (7 itens + contas e cartões + Ajustes e Sincronizar).
- Painel direito fixo com estado vazio em todas as telas; no celular, abre por cima.
- Início com os 5 cards; migrar `features/month/components/spend-chart.tsx` para o `chart` do shadcn no card de gasto.
- Ajustes em página única.
- Limpeza: código morto, redirects antigos que já não fazem sentido, e apagar este arquivo.

---

## Questões em aberto (investigar com dados reais antes de decidir)

- **Parcela que ainda não chegou no sync**: confirmar com dados reais quando o Pluggy entrega cada parcela, para saber se o gasto da categoria sobe de uma vez no mês.

## Fora do escopo desta migração

Projeção de meses futuros, rollover, botão Rebalance, contas manuais e empréstimos, % do CDI, card de Disponível, ligação entre meta e tag, export, atalhos de teclado. Ficam para depois, um por vez, passando pela regra do `CLAUDE.md`.
