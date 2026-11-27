# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

One person: the owner (`ALLOWED_EMAIL`), managing their own money. Plans and reviews on desktop; on the phone checks balance, bills and the Inbox. The first question on opening the app is "how is this month going": how much was spent, how much is left, whether the budget holds.

## Product Purpose

A personal finance app that turns bank data (Open Finance via Meu Pluggy, plus OFX/CSV files) into an accurate picture of the month and the months ahead: spending by accrual, budget by income split, forecast, bills, fixed expenses, projects and investments. Success means the owner trusts the numbers and sees what matters without digging.

## Positioning

Built around one person's real finances and decisions, not a generic budgeting product: accrual view (card purchases count in the month they happen, installments spread), automatic links only when unambiguous, and every user decision stored so it is never asked again.

## Operating Context

- Data arrives by sync (Pluggy) or file import; new transactions land unreviewed in a derived Inbox until confirmed or edited.
- Monthly rhythm: review the current month (home), adjust budget caps, look at the forecast for the next months.
- Salary varies (arrives as "TRANSFERENCIA RECEBIDA"); 13th and vacation pay are configured per year.
- Transactions before Sep/2026 are uncategorized on purpose.

## Capabilities and Constraints

- Routes: month (home), inbox, transactions, accounts, bills, budget, categories, rules, recurring (fixos), debts, projects, reserves, investments, data (sync + import).
- Money in integer cents; dates are calendar days in America/Sao_Paulo.
- Categories are neutral; the month's net decides where they show. Bill payments and own-account transfers stay out of income/expenses.
- Budget = income split by priority groups (Fixos, Reservas, Investir, Essenciais, Estilo de vida) with caps typed in R$ or %; no sliders for amounts. Reservas (short/mid term) are distinct from Investir (long term).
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
