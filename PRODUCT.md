# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

One person: the owner (`ALLOWED_EMAIL`), young, living with family, with few fixed expenses. Plans and reviews on desktop; on the phone checks balance, bills and what is left. The first questions on opening the app: how much is in the accounts, how much is left to spend this month, how much is being saved.

## Product Purpose

A personal finance app that turns bank data (Open Finance via Meu Pluggy, plus OFX/CSV files) into an accurate picture of the month and the months ahead. Concepts follow YNAB (funds for future spending, saving as a line of the plan); look and mechanics follow Copilot ("restam", tags, goals outside the month's spending, transaction review). Success means the owner trusts the numbers and sees what matters without digging.

## Positioning

Built around one person's real finances and decisions, not a generic budgeting product: accrual view (card purchases count in the month they happen, installments spread), automatic links only when unambiguous, and every user decision stored so it is never asked again.

## Operating Context

- Data arrives by sync (Pluggy) or file import; new transactions land unreviewed in the Inbox until confirmed or edited. The Inbox is the one place for decisions: questions about a transaction (ambiguous recurring items, transfers, tag and debt suggestions) are asked in its side panel, and the ones with no transaction (a recurring item that didn't show up, an overdue debt, a new holding's fund) are cards on top. Início's Pendências points to it.
- Monthly rhythm: check Início (today only: balance, what's left, spending pace, bills, next 14 days), clear the Inbox, adjust the Orçamento (which browses past and future months), look at Próximos meses and Compromissos.
- Income is computed from the payroll (gross salary, INSS, vacations, 13th) set in Ajustes › Salário e férias; salary deposits pay the expected paychecks in date order. Irregular income only counts once it arrives.
- Transactions before Sep/2026 are uncategorized on purpose.

## Capabilities and Constraints

- Areas, with each area's pages listed in the sidebar (no tab rows): Início (today), Inbox, Transações (Lista, Faturas, Tags), Planejamento (Orçamento, Próximos meses, Compromissos: recurring, installments, planned expenses and debts in one place), Patrimônio (holdings grouped by motivo) and Ajustes (contas e cartões, categorias, regras, salário e férias, sincronizar e importar). Sync runs straight from the sidebar.
- Money in integer cents; dates are calendar days in America/Sao_Paulo.
- Categories are neutral; the month's net decides where they show. Bill payments and own-account transfers stay out of income/expenses.
- Money model: Renda − Fixos (recurring, installments, planned expenses, debts due) − Gasto alvo (the day-to-day target) = Cabe guardar, shown beside what the deadline goals ask, never split automatically. Restam = the target (capped by what the month has after the fixed items) − the day-to-day spending; saving never comes out before it. Depositing more than fits is a neutral note with what the month really closes with, not "over budget". What fits and is not deposited carries to the next month. Optional caps per category detail the target; no sliders for amounts.
- Holdings have a motivo (Emergência, a trip, Investimentos = the default): each holding belongs whole to one, saved = its real balance; a motivo may have a target and a deadline, and then asks what is missing per month. Created and edited in Patrimônio; Planejamento only reads. No priority queue, typed R$/mês or "paid by a fund": a trip's spending is normal month spending.
- Tags group transactions of one subject (a job, a trip), with no link to holdings or the budget.
- UI copy in pt-BR; code in English.
- Single user; not deployed yet.

## Brand Commitments

Name "dnheiro". No other identity assets or voice guidelines defined.

## Evidence on Hand

The owner's real bank data in the production database (Neon). No sample or demo data; never invent figures in mocks presented as real.

## Product Principles

1. Useful information first: what answers "how is the month" sits in the foreground; detail is one step away.
2. Numbers must be legible and make sense: tabular, aligned, easy to compare, with clear meaning (what each total includes).
3. Trust over automation: act alone only when unambiguous; everything else becomes a clear decision for the owner.
4. Never ask twice: stored decisions and manual edits are respected.
5. Works on both desktop (planning) and phone (quick checks).

## Accessibility & Inclusion

Dark mode is required and must be first-class. Monetary values must stay highly legible (tabular figures, alignment, sufficient contrast).
