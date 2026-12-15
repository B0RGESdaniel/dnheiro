# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

One person: the owner (`ALLOWED_EMAIL`), young, living with family, with few fixed expenses. Plans and reviews on desktop; on the phone checks balances, bills and what is left. The first questions on opening the app: how much is in the accounts, how much is left to spend this month, how much is being saved.

## Product Purpose

A personal finance app that turns bank data (Open Finance via Meu Pluggy, plus OFX/CSV files) into a clear picture of the month. Structure and interface take Copilot Money as a base (one budget formula, one page pattern, review as a transaction state); what is specific to Brazil stays our own (card bills, installments, split expenses). Success means the owner trusts the numbers and sees what matters without digging.

## Positioning

Built around one person's real finances, not a generic budgeting product: accrual view for spending (card purchases count in the month they happen, installments spread), automatic links only when unambiguous, and every user decision stored so it is never asked again. Simple on purpose: fewer concepts, each with one place.

## The Money Model

This section is the reference. Any change to it is a product decision, not an implementation detail.

- **Budget = per category.** `budget − spent`, for a category or for a group. **Categories are flat** (no subcategories). A **group** is a separate entity that gathers categories (a category belongs to at most one group); the owner creates and organizes groups. A group is **only organization**: it has no budget of its own; it shows the sum of its categories' spending and budgets. The month's total budget = the sum of the categories' budgets.
- **Fixed costs are ordinary categories**, budgeted like any other, with their recurring items counting inside. A category may hold several fixed items (Assinaturas) or one (Aluguel); the owner may gather them in a group (e.g. "Fixos"). There is no separate Fixos block, no `max(expected, actual)`.
- **Every transaction has a type** (as in Copilot): **regular** (spending and refunds, with a category), **income** (money earned, no category) or **transfer** (between own accounts, bill payments). A rule can set the type. An inflow no rule decides arrives as regular, and A revisar asks "é renda?" when it has no category and no link.
- **Spent comes from regular transactions** (categories are neutral: a refund in the same category lowers its spending):
  - **Spent** = each category's net of regular transactions in the month (a refund larger than the spending leaves the category negative and lowers the total; it never becomes income) + uncategorized regular transactions (an uncategorized inflow lowers spending).
  - **Income** = the income transactions of the month. Categories are spending only; to tell sources apart, use a tag.
  - Out of both: transfers, **excluded categories**, split settlements, and spending **paid by a goal**. Split expenses count only the owner's part.
- **Every month starts from zero.** No rollover, no carry, no "Vindo de".
- **Income is cash basis**: what came in during the month. It is shown beside the budget for comparison and never enters the formula. The salary of a month lands early in the next one, so the first days of a month show little income; that is expected.
- **Estimates live only in Insights.** Future income (the average of the last 3 closed months' cash income) and future variable spending (the average of the last 3 closed months' spending that is neither an installment nor a recurring occurrence, plus the known commitments on top) are always labeled as estimates. They never enter the budget, the category spending or any other screen, and never become transactions.
- **Accounts' real balance** is information, not part of the formula. It lives in the sidebar (accounts with balance, cards with their current bill).
- **Installments**: accrual. Installment n counts in purchase month + (n − 1), in the purchase's category. Paying the bill is a transfer.

## Operating Context

- Data arrives by sync (Pluggy) or file import. Pipeline after both, always in this order: category rules → bill payment link → transfer pairing → recurring match (→ daily snapshots on sync).
- New transactions arrive unreviewed. Review is a state: a badge on Início, a marker on the row, and the **A revisar** card on Início, the only place where review happens. Questions the app could not decide alone (is this income? the recurring X? a transfer to account Y? tag Z? the settlement of split W?) are derived on each render, flagged on the row and answered in the side panel; answering marks it reviewed and moves the panel to the next item. Bulk confirm never answers questions.
- Monthly rhythm: glance at Início and clear A revisar, check Categorias against the budget, look at Recorrentes and Metas.
- Transactions before Sep/2026 are uncategorized on purpose.

## Screens

Sidebar (flat, no submenus): **Início · Insights · Transações · Categorias · Recorrentes · Metas · Contas · Investimentos**; below them the accounts with balance and the cards with their current bill; at the bottom Ajustes, Esconder valores and Sincronizar (with the last sync time). Sign-out lives at the end of Ajustes. On the phone a bottom tab bar replaces the sidebar: Início, Transações, Categorias, Contas and Mais (the other screens, Esconder valores, Sincronizar, Ajustes). The app is dark only.

**Privacy mode** (Esconder valores, ⌥H) shows every amount as `R$ •••••`, keeping only the sign; it stays on between visits on that device. Chart shapes, percentages and progress bars stay; amounts inside edit forms and confirmations stay visible.

Every list screen follows one pattern: a summary card on top, a list below, and a **right detail panel that is always present** (empty state "Selecione para ver detalhes"). On the phone the panel opens over the list. Ajustes (one settings page) and Insights (full-width analysis) have no panel; on Início (cards in two columns) the panel opens only from A revisar, over it.

- **Início** — cards in two columns, each linking to its screen (left: Gasto do mês, then A revisar; right: Top categorias, Próximas cobranças, then Entradas do mês; on the phone one stack in the order month, A revisar, categories, upcoming, income): Gasto do mês ("X restantes de Y orçados" with a link to Categorias, cumulative spending against the pace line), A revisar (a mini-table of the transactions to review, 8 per page, questions first: date, description with a marker when there is a question, category editable inline, amount; checkboxes with shift; the footer marks the selected as reviewed, or all of them with nothing selected; a click opens the transaction panel with every other decision), Top categorias (budget bar green up to 85%, orange up to 100%, red above), Próximas cobranças (recurring items and bill due dates in the next two weeks), Entradas do mês (the month's income total, cash basis, and its latest income transactions with a dot in the tag's color when tagged; links to Transações filtered by income). Goals are not on Início; they live in Metas.
- **Insights** — crosses the other screens into an analysis of the past and an estimate of the future, full width, no panel. Two tabs:
  - **Histórico** (accrual for spending, cash for income; the note says so): a period filter (3, 6, 12 months, this year, custom) compared with the previous equal period or, when there is data, the same period a year before. Result (income − spending) with the period's cumulative as the main figure and monthly bars under it; spending stacked by group and income side by side (total, monthly average, change in % and R$, which groups drove it); savings rate (cumulative result ÷ cumulative income) next to what actually went into investments; spending composition (installments, recurring, the rest; mutually exclusive). Before Sep/2026 spending shows as "Sem categoria" with a note.
  - **Projeções** (6 months; the current month = what happened + an estimate of the rest only): balance as an estimated scenario (checking accounts, card bills on their due dates, recurring items, installments, estimated income and variable spending split between debit and card by the historical share, goals' monthly contributions leaving the accounts), read by each month's minimum; income and spending per month as realized, known (recurring, installments) and estimated; committed income (recurring + installments, in R$ and as a share of estimated income, and what each installment's end frees); monthly plan (estimated income − planned spending − goals' contributions, where planned spending per category = max(budget, the month's commitments in it), with the categories whose commitments exceed or lack a budget listed); goals' viability as a whole (monthly capacity × what the active goals ask, and the difference; no per-goal dates). The assumptions are listed on the tab; without enough history only the estimated parts show the limitation, the known commitments always show.
  - Automatic insights: deterministic rules with a relevance threshold and a minimum of data, at most two per card, inside the card they explain; silent when nothing qualifies. What is known (realized income, recurring items, installments, bills) comes before what is estimated, and a sentence that rests on an estimate says so. A one-off purchase (a merchant seen in a single month) is never read as a habit; a habit needs the same side in at least two months. Histórico (only against the compared period): Resultado (income and spending moving the same way, one making up for the other), Gasto (the category that moved most each way, as a one-off or a habit), Composição (recurring + installments per month and their weight on income), Taxa de poupança (what was left against what was invested, windows of 3 months or more). Projeções: Saldo (the first day below zero, and whether the known commitments alone cause it or how much less variable spending a month avoids it), Renda comprometida (at half the income or more: when an installment's end brings it down), Planejamento (the month against the median of the basis months; only categories that miss the plan in two months or more), Metas (when the capacity starts or stops covering what the goals ask).
- **Transações** — every transaction. Stackable filters: search, account, category, tag, type (regular, income, transfer), recurring, review status, period (este mês, mês passado, últimos 3 meses, este ano, ano passado) and a custom from/to range. Totals of the filtered result: spent, received, net. Multi-select (with shift) to change category, tag or review status. Panel: type, category, account, tag, linked recurring item, split/refund, goal, questions.
- **Categorias** — summary: spent this month × total budget, with a half-circle gauge in the budget's colors. List: one section of regular categories with spent, bar and budget (edited only in the panel), groups among them by spending, collapsible over their categories; excluded categories below (Fora do gasto). No month navigation (the current month, or the one a link asks for with `?m=`); "+" in the top bar creates a category or a group. **Rebalancear** (top bar, beside "+") covers the month's overspending with what other categories have left, keeping the month's total budget: the overspent categories rise to their spending (to what is left, proportionally, when it is not enough) and the ones with room give it up in proportion to their room; a preview shows each change, editable, and the total before → after; saved for "Só este mês" (the month's adjustments) or "Daqui em diante" (the defaults, from the current month only; months with their own adjustment stay as they are). Panel (category or group): history per month against the budget, totals per year, monthly average, the category's rules as chips (each opens its form), the month's transactions. Categories and groups are created and edited here (move a category into a group, remove it from a group, ungroup).
- **Recorrentes** — summary with a toggle: Recorrentes (paid this month × expected this month) ↔ Parcelas (this month's installments × what's still to pay; the gauge is paid ÷ total of the active purchases). Lists: este mês (✓ paid), atrasados, futuros; a section **Parcelas** (every active installment purchase, amount per month, when it ends) — the only list of installments. "+" in the top bar creates a recurring item from the last 15 days' regular outflows not yet in one (installments out): pick one or more (the charges of one service), confirm the drafted form; "Tornar recorrente" in Transações does the same from any selection. Panel: the matching criteria as chips (pattern, expected amount ± tolerance, day ± window, cadence, account), editable; a timeline with one dot per period; total per year; linked transactions with unlink.
- **Metas** — summary with a toggle: este mês (saved this month × what the active goals expect this month) ↔ desde o início (total saved × the active goals' targets), each with its gauge. Lists by state: Ativas, Prontas para gastar, Arquivadas. Panel: saved over time against a dashed line to the target, the monthly ask or the expected arrival, allocations, spending paid by the goal.
- **Contas** — net worth chart (1M, 3M, YTD, 1A, Tudo; a range the history does not reach yet is off, and the chart shows all of it): the big number follows the cursor (that day's value and the change since the period's start), otherwise today's value and the period's change; a gear switches one line (net) or two (assets and debts) and leaves accounts out of it. Sections: Contas (total in the title; balance, sparkline, change over the chart's period, "atualizado há X" per account) and Cartões (total to pay in the title; current bill, due date and status per card); "+" in the top bar creates an account or a card; Editar in the panel edits one (color, card closing and due days, Open Finance connection, deleting). A card's panel holds its bills: current bill with its items (purchases and installments such as "Tênis 3/10"), upcoming bills (projected, with future installments), history, the linked payment.
- **Investimentos** — total and its history: daily from the first recorded balance (never rebuilt before it, no external prices or CDI), with a period (1M · 3M · YTD · 1A · Tudo) and two views: Saldo (the total) and Rendimento (bars of what each day, week or month earned, by period); next to the total, the period's time-weighted return (buys and sells excluded); holdings (one line per holding, institution as subtitle): balance, yield without deposits, liquidity, maturity, goal as subtitle ("Viagem · inteira"). Allocation by liquidity or by type (CDB, Tesouro, LCI, caixinha). Brokerage accounts (e.g. XP's cash account) count here; checking accounts stay in Contas, their caixinhas show here as holdings. A per-account toggle "tratar como investimento" covers the rest.
- **Ajustes** — one page: Pluggy connection and sync (with preview and cancel), file import, then one card with a tab each for rules (every rule, grouped by what it sets: transfer, income, then each category; search by pattern or category; new rule and apply rules) and tags.

## Capabilities and Constraints

- **Rules**: contains or regex, with priority, over the normalized description (upper case, no accents, no installment numbers or bank data). A rule sets a category, or the type transfer or income. Listed and edited in Ajustes; a category's own rules also show as chips in its panel, and a rule can be created from the suggestion in a transaction's panel. A manual edit is never overwritten by a rule or an automatic link.
- **Recurring items**: a schedule (monthly or yearly, day, window) with one or more charges (pattern, expected amount, tolerance). Outflows only: income is never forecast, the salary is just what came in. Each has a category; recurring is a tracking layer over categories, not a budget of its own.
- **Card bills**: cycles from the card's closing and due days; status aberta, fechada, paga, vencida; the payment is linked automatically when unambiguous. Bill due dates appear in Início's next two weeks.
- **Split, refund and chargeback ("Dividir")**: one mechanism. An expense records what is expected back; only the owner's part counts as spending, on the expense's date. Inflows linked to it are settlements, never income; candidates are offered from a week before to four months after the expense. A chargeback linked to its purchase counts in the purchase's month. What is still to come back is known per expense.
- **Goals (Metas)**:
  - Target amount, optional final date, progress mode: **target date** (the app recommends how much per month) or **monthly contribution** (the owner sets it; the app shows when it arrives). Emergência uses monthly contribution.
  - States: Ativa → Pronta para gastar (when it reaches the target) → Arquivada. Completing early lowers the target to what is saved and makes it ready to spend. Per goal toggle: back to Ativa when it drops below the target.
  - The state is derived, never stored as such: archived when archived; ready when saved ≥ target, or when it was once reached and the toggle is off; otherwise active. "Once reached" is recorded the first time saved reaches the target (on sync and in the actions that change allocations or assigned spending).
  - Money comes from **allocations** of holdings: the whole holding (follows its real balance, yield included) or a fixed part. Parts of one holding never add up to more than its balance. A holding may have no goal. A holding that arrives on sync shows as new in Metas until the owner picks a goal for it or leaves it without one (Nubank creates a holding per deposit).
  - **Spending paid by a goal**: assigned in the transaction's panel. It leaves the category's budget and shows in the category as "pago pela meta". With a whole-holding allocation the goal shows `guardado · a resgatar · disponível`: assigning creates "a resgatar", cleared by the sells (Pluggy's SELL movements) of the goal's whole holdings dated on or after the expense, or by hand with "Já resgatei" when Pluggy doesn't report the sell. With part allocations only, assigning lowers one part at once (down to zero at most). Removing the assignment puts the spending back in the budget and gives the part back.
- **Tags** group transactions of one subject (a job, a trip); name, color, optional pattern that suggests the tag in Revisão. A filter in Transações; managed in Ajustes. No link to budget or goals.
- **Accounts**: checking, credit card, investments (Pluggy) and brokerage accounts. Daily snapshots of each account's and holding's balance feed the charts; history starts at the first sync. The net worth history starts at the first snapshot of any account shown; before its own first snapshot an account counts with that first balance, so adding an account never shortens the history nor shows as a jump. A card's debt in the net worth is the balance the bank reports through Pluggy (the used limit, **future installments included**); the bills shown per card are still our own cycles.
- Money in integer cents; dates are calendar days in America/Sao_Paulo.
- UI copy in pt-BR; code in English.
- Single user; deployed on Vercel at dnheiro.danielborges.me.

## Non-goals (for now)

Not to be built or reintroduced without a product decision: payroll simulation (INSS, vacations, 13th); forecasting income or projecting future months anywhere but Insights; rollover or any carry between months; a day-to-day target separate from category budgets; debts module (payable/receivable with due dates); planned expenses as records (Insights may estimate spending, never create fictitious transactions or touch the budget); automatic allocation of savings across goals; a separate Inbox screen; manual accounts and loans; CDI benchmark.

## Brand Commitments

Name "dnheiro". No other identity assets or voice guidelines defined.

## Evidence on Hand

The owner's real bank data in the production database (Neon). No sample or demo data; never invent figures in mocks presented as real.

## Product Principles

1. One formula, one place: each number answers one question and each list lives on one screen.
2. Useful information first: the summary answers the question; detail is in the panel, one click away.
3. Numbers must be legible and make sense: tabular, aligned, with clear meaning (what each total includes).
4. Trust over automation: act alone only when unambiguous; show why something was linked; everything else becomes a clear decision for the owner.
5. Never ask twice: stored decisions and manual edits are respected.
6. Works on both desktop (planning) and phone (quick checks).

## Accessibility & Inclusion

Dark mode is required and must be first-class. Monetary values must stay highly legible (tabular figures, alignment, sufficient contrast).
