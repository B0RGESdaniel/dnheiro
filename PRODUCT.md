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
- Monthly rhythm: check Início (balance, what's left, spending pace, next 14 days), review transactions, adjust the Orçamento, look at Próximos meses.
- Salary varies (arrives as "TRANSFERENCIA RECEBIDA"); the expected income is typed in the Orçamento.
- Transactions before Sep/2026 are uncategorized on purpose.

## Capabilities and Constraints

- Areas: Início, Transações (list, A receber e a pagar), Planejamento (Orçamento, Próximos meses, Recorrentes, Tags), Patrimônio (holdings grouped by motivo) and Ajustes (contas e cartões, categorias, regras, sincronizar e importar). Plus the Inbox and bill details.
- Money in integer cents; dates are calendar days in America/Sao_Paulo.
- Categories are neutral; the month's net decides where they show. Bill payments and own-account transfers stay out of income/expenses.
- Money model: Renda → Fixos (recurring, installments, planned expenses) → Guardar (each fund's R$/mês) → Livre; Restam = Livre − the month's day-to-day spending. Optional caps in R$ inside Livre; no sliders for amounts.
- Funds: money with one purpose (Emergência, a trip, Investimentos). Each holding belongs whole to one fund; saved = its real balance. A transaction can be marked as paid by a fund, leaving the month's spending.
- Projects are tags: they group transactions, with no link to funds or the budget.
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
