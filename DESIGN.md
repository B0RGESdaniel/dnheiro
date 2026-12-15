---
name: dnheiro
description: Finanças pessoais de um usuário só; escuro, minimalista, os números na frente.
colors:
  canvas: "#0b0b0c"
  surface: "#0f0f11"
  surface-raised: "#1a1a1d"
  popover: "#161618"
  ink: "#ededef"
  text-secondary: "#b4b4bb"
  text-muted: "#9a9aa3"
  text-faint: "#5a5a62"
  border: "#1c1c1f"
  border-input: "#2a2a2f"
  divider: "#1a1a1d"
  surface-sunken: "#141416"
  primary: "#4c7dff"
  primary-hover: "#6b93ff"
  brand-soft: "#16203a"
  positive: "#2bd67b"
  positive-bg: "#0f2a1c"
  warning: "#ff9a3c"
  warning-bg: "#2a1c10"
  negative: "#ff5a5f"
  negative-bg: "#2a1416"
  info: "#7aa2ff"
  info-bg: "#141c2e"
typography:
  headline:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 500
    lineHeight: 1.3
  hero:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "56px"
    fontWeight: 300
    lineHeight: 1
    letterSpacing: "-0.035em"
    fontFeature: "\"tnum\""
  figure:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "40px"
    fontWeight: 300
    lineHeight: 1
    letterSpacing: "-0.035em"
    fontFeature: "\"tnum\""
  section-title:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  caption:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.4
  body:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.33
  group:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.35
  figure-sm:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 300
    lineHeight: 1
    letterSpacing: "-0.03em"
    fontFeature: "\"tnum\""
  panel-top:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "26px"
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  hero-phone:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "44px"
    fontWeight: 300
    lineHeight: 1
    letterSpacing: "-0.035em"
    fontFeature: "\"tnum\""
rounded:
  sm: "6px"
  md: "8px"
  row: "10px"
  block: "18px"
  full: "9999px"
spacing:
  page-x: "48px"
  page-y: "32px"
  cell: "28px"
  gap: "16px"
components:
  block:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.block}"
    padding: "24px 28px"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.canvas}"
    rounded: "{rounded.md}"
    height: "36px"
    padding: "8px 16px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "36px"
    padding: "8px 16px"
  button-sm:
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 12px"
  button-icon:
    rounded: "{rounded.md}"
    size: "32px"
  nav-active:
    backgroundColor: "{colors.brand-soft}"
    textColor: "{colors.primary}"
---

# Design System: dnheiro

## Overview

**North star: "Os números na frente".** Opening the app answers, without a click, how much is left to spend this month and what needs a decision. Everything else sits one step behind.

Two references, one per kind of screen:
- **Início follows Polar:** separate bordered cards in two columns, a dominant figure in light weight, a wide chart with room to breathe, little else.
- **List screens follow Copilot:** flat rows on the canvas, a detail panel on the right, no chips or labels that repeat what another element already says.

**Dark only.** There is no light theme and no theme toggle; `dark` is fixed on `<html>` (`src/app/layout.tsx`) so shadcn's `dark:` variants apply. Tailwind v4 + shadcn/ui (new-york) with Geist. Every color is a semantic token in `src/app/globals.css` (`:root`); the hex values in the frontmatter are those tokens.

**Key characteristics**
- Near-black canvas, surfaces one step up, borders barely visible. Contrast comes from the figures, not from boxes.
- Hero figures large and light (56px, weight 300); a card's main figure at 40px and the one beside it at 28px, also light.
- One accent (blue). Green only for money coming in, orange for "needs attention", red for alerts. Everything else is neutral.
- Less text on screen: no legends that repeat what a mark already shows, rare actions in a "⋯" menu.
- New screens and big changes start as an HTML mock in this language, approved before implementation.

The approved mock (Início, Recorrentes, Início no celular, Fontes, Cores) is the visual reference: https://claude.ai/code/artifact/f800dc1b-f842-4992-8b37-88002c8589c8

## Colors

### Neutral
- **Canvas** (#0b0b0c, `bg-canvas`): the page.
- **Surface** (#0f0f11, `bg-card`): cells of a block, the detail panel.
- **Raised** (#1a1a1d, `bg-muted`/`bg-accent`): active nav item, selected segment, hover on rows.
- **Popover** (#161618): menus, dialogs, popovers.
- **Ink** (#ededef, `text-foreground`): figures, names, values.
- **Row** (#d8d8dc, `text-row`): the rows of a list screen, a hair under Ink so the section title stands above them.
- **Text Secondary** (#b4b4bb, `text-soft`): supporting text the user reads: the line under a figure ("de R$ 4.800 orçados · restam …"), a row's budget, sidebar balances, the category name in a select.
- **Text Muted** (#9a9aa3, `text-muted-foreground`): labels, counts beside a title, dates, the cents of a figure. Not for a sentence the user has to read (that is Text Secondary).
- **Text Faint** (#5a5a62, `text-faint`): decoration only (chevrons, the pace line). Never information.
- **Border** (#1c1c1f) around blocks and between cells; **Input** (#2a2a2f) on inputs, secondary buttons and the menu's edge; **Divider** (#1a1a1d) between rows inside a block.

### Accent
- **Primary** (#4c7dff, text on it #0b0b0c): primary button, links, the spending line of the chart, the current installment, goal bars.
- **Brand Soft** (#16203a): rare highlighted backgrounds (an inline suggestion).

### Meaning
- **Positive** (#2bd67b): money coming in (income in lists, "Entrou"), a paid recurring item, a category within budget.
- **Warning** (#ff9a3c): needs attention (a recurring item that didn't arrive, a category from 85% of its budget).
- **Negative** (#ff5a5f): alerts and destructive actions (a category over budget, Excluir, errors).
- Badges use the `-soft` background with the colored text (`bg-positive-soft text-positive`).

### Category colors
Accounts, tags and goals appear as a dot (`ColorDot`) beside the name, in text color. Exception: the account in the Conta/Cartão property of a transaction's, a recurring item's and an installment plan's panel and on a candidate line ("data · conta" when linking a recurring occurrence, A revisar, Dividir) is a solid pill (`AccountName`): fill in the account's color, the name in black or white by contrast (`textOn`), fully rounded. A category on a transaction row, in a category select or filter, under a recurring item or an installment plan, and in a group's panel list is a tinted pill (`ColorPill`): fill at 10% of its color, a 1px outline at 35%, the name in its color lightened toward white (62%), fully rounded, no dot. "Sem categoria" keeps the hollow dot and plain text; Renda and transfers stay plain muted text. Where the category is the item itself (the detail panel's top, the Categorias list), it stays dot + name. The category's own color is never used to show budget status.

### Rules
**Amounts have no sign.** An expense is in text color with no "−"; income is green with no "+". Red is never "money going out".

**Comparisons color the change by whether it is good.** In Insights, "R$ X a mais (Y%) que…" is green when it is better and red when it is worse: up is better for income and result, down is better for spending. The amounts themselves keep the rule above.

**Category budget bar.** The bar's color is the status, not the category: green up to 85% of the budget, orange from 85% to 100%, red above 100% (the bar stays full and the spent value turns red).

**Semantic tokens only.** No raw palette classes (`zinc-*`, `red-*`), no `bg-white`/`bg-black`. A new role gets a new token in `globals.css`.

## Typography

One family, **Geist**, with tabular figures on the body; Geist Mono only for rule patterns (the pattern field and its examples). Bank descriptions are plain Geist.

- **Headline** (500, 20px, `.t-title`): page title and the detail panel's title.
- **Hero** (300, 56px, 44px on the phone, tracking −0.035em, `.t-hero`): the one dominant figure of a screen (Início "X restantes", Insights Resultado and Saldo).
- **Figure** (300, 40px, `.t-figure`): the main figure of a summary card or a detail panel; 28px (`.t-figure-sm`) for the figure beside it. Cents in Text Muted at 60% of the size.
- **Section title** (600, 17px, tracking −0.01em, `.t-section`, always Ink): the title of a card, a list section or a panel section, with the count in Text Muted ("Transações 4") and a plain link on the right ("Ver todas"). A title is always above the rows under it in size and weight; a group row is 15px 500, between the title and its 14px children. In a list screen the rows are a hair under Ink (`text-row`, #d8d8dc: name and amount; what is muted stays muted, income stays green), so the title stands above them; 12px from the title to its first row and 44px between sections; sections and rows are split by empty space only, never by a divider.
- **Body** (14px): rows, forms, buttons, and the detail panel's properties and lists.
- **Row amount** (14px, 600, Ink; income in green): the value on the right of a list row, in every list and panel.
- **Caption** (13px, `.t-caption` or `text-caption`, Text Secondary): the line under a figure, a row's subtitle, a panel's line of facts.
- **Label** (12px, Text Muted): dates, counts, metadata.

Weights are 300 (figures), 400, 500 (headlines, group rows) and 600 (section titles, row amounts, the day header in Transações). No ad-hoc sizes: a new role goes here first.

**Suffixes are muted.** "/mês", "de R$ 432", "restantes" sit beside the figure at 15px in Text Muted.

**No shouting.** No uppercase labels, no bold above 500 except the wordmark and the 600 roles above.

## Layout

**App shell.** Sidebar on the left (232px, same color as the canvas, border on the right): the logo (the "d." mark from `components/logo.tsx`, a light d with the Primary dot, then "dnheiro"; only the mark when collapsed), the seven screens with icons, then accounts (balance) and cards (bill, "vence 10/12" as muted subtitle), and at the bottom Ajustes, Ocultar valores and the last sync. Active item: Brand Soft background, Primary text, no accent border. On phones (below md) the sidebar gives way to a bottom tab bar (`components/tab-bar.tsx`): Início (with the A revisar count), Transações, Categorias, Contas and Mais; 56px plus the safe area, canvas color with a border on top, no shadow; icon over an 11px label, the current one in Primary. Mais opens a sheet from the bottom with Insights, Recorrentes, Metas and Investimentos, then Esconder valores (a switch), Sincronizar (with the last sync) and Ajustes, in 48px rows; it is the active tab on those screens. The accounts' and cards' balances stay in the Contas tab. Floating bars (Transações' bulk bar) and toasts sit 12px above the tab bar (`--bottom-chrome`).

**Início (Polar).** Separate cards (`rounded-2xl`, 1px border, `bg-card`, 16px apart) in two columns, up to 1600px wide: a wide one and one on the right (400px, 500px from xl, 620px from 2xl), each stacking its cards at its own height.
- Left: Gasto do mês, with a link to Categorias: "X restantes" at hero size ("acima" in red when over) and "de Y orçados" below it, the month's cumulative spending as a blue line with a light fill, against a dashed pace line; below it, A revisar (below) in its own card.
- Right: Categorias (top 5 with budget bars), then Próximas cobranças.
- On the phone, one stack: the month, A revisar, Categorias, Próximas cobranças.
A month switcher (segmented: out · nov · dez) sits on the right of the title.

**A revisar.** Rows grouped by day; the day header (muted, sunken background) shows the date and the day's total (green when it is income). Row: checkbox, the bank description as it arrives, the category select (dot + name + chevron; "Sem categoria" with a hollow dot), the amount right-aligned. Footer: pagination ("‹ 1–3 de 3 ›") and "Marcar todas como revisadas" (primary).

**List screens (Copilot).** A summary block at the top (`GaugeSummary`: the month's figure on the left, a half-circle gauge in the middle about three and a half times the figure's height, the total on the right, both inset from the card's sides, each with a lowercase label under it; no captions; when the card has more than one view, an icon in its top right corner opens a menu to pick it (`SummaryViewMenu`); on the phone the gauge goes on top and the figures under its ends), then the list flat on the canvas in sections titled with a count ("Mensais 8", "Anuais 2", "Parcelas 4"). The detail panel is on the right.

**Row anatomy.** Status mark (if the item has one), dot + name (400: the amount, at 600, is the heaviest thing in the row), the category or a short subtitle in muted below the name, a muted date or period on the right, the amount right-aligned in a fixed-width column. The selected row gets a Raised background and 10px radius. Exceptions are shown as text only when they are exceptions ("atrasado" in orange).

**Recurring status.** Lives only in the "Quando" column, no leading mark: paid this period = a small green check before the day; not paid yet = the day alone; late = "atrasado" in orange.

**Installments.** Below the name, "7 de 12 · até mai/27" and the category pill; on the right, one small pill per installment (5×14px, 3px gap): paid in `bar-muted`, current in Primary, remaining in `bar-soft`.

**Goal progress.** A goal row shows a bar (saved ÷ target, in the goal's color). An active goal by monthly contribution shows the same bar split into six pieces (4px gap), one per month: this month and the next ones up to the arrival, filled back with past months when it arrives sooner. A piece fills in the goal's color by that month's contribution; this month's track is a step lighter than `bar-soft`.

**Detail panel.** One skeleton for every use (`components/detail-panel.tsx`), and each piece of information appears once:
- **Bar**: the item's type ("Categoria", "Recorrente mensal", "Cartão de crédito"; a transaction's type is a select styled as the title, and switching it changes the type), the obvious action as a button, "⋯" and X.
- **Top** (`PanelTop`): the name on the left and the figure on the right at the same size (26px; name 500, figure light, `PanelFigure` with smaller cents), the figure's label above ("Gasto em dez") and one note below ("restam R$ 266", "próxima em 5 jan"). Above the name one line of context: a transaction's date (calendar icon), a recurring item's category pill. Under the name, only on a transaction, the meta chips (`metaChip`, round, 26px): the tag (always there, dashed "Sem tag" when empty, opens the tag select) and the installment ("parcela 3 de 10") when it has one. On the phone (below sm) the top stacks: the name alone on its line, the figure under it at the same 26px aligned left, then label and note as one supporting line joined by a dot ("Gasto em dez · restam R$ 266"), then the meta chips. No progress bar: the chart already shows the budget or the target. No line of facts: it always repeated a property.
- **Callout**: only when something asks for a decision, with the answer's buttons.
- **Chart**: the item's history; totals and references live here (the budget as the dashed line, whose legend edits it; a card's bills as navigable bars). One sentence under it (`PanelNote`) only when it adds something.
- **Properties**: in Transações and Recorrentes, blocks two per row (`PanelBlocks`/`PanelBlock`): the label (12px muted) above the value. Read-only = plain text; editable = a bordered chip with a chevron (`chipClass`), dashed and muted when empty; leads elsewhere = a chip with an arrow (`ChipValue link`); the category = its pill with a chevron. Other panels still use rows (`PanelProps`/`PanelProp`: label left, value right). What the top shows doesn't come back here. A recurring item's identification rule shows under its properties as chips ("contém X", "de R$ a R$", "todo dia 5"), each opening the form that edits it. A category's rules show the same way in its panel ("contém UBER", "· prioridade 5" only when not 0); the full list lives in Ajustes.
- **Lists** (`PanelSection` with title and count): only what the list adds. Transactions last, one line each (`PanelTxRows`): date (12px muted), description, amount; the category pill only in a group's panel, where categories mix.
- **Spacing**: 28px from the panel's edges, the blocks 28px below the top, 24px between columns and 20px between rows (20px on the phone), 28px above the top; at the top, 6px between the figure and its label and note, 24px between name and figure; sections 24px apart with a divider in the middle (24px above and below it); list rows 10px top and bottom (~40px), properties at least 36px tall.

**Where actions live.** Create sits in the screen header. Every action on the selected item (Editar regra, Mudar categoria, Encerrar, Excluir) lives in the panel's "⋯" menu; Excluir last, after a separator, in red. If one action is the obvious next step, it can stay visible as a button beside the "⋯". Rarely used settings are never laid out in the panel body (a recurring item's rule and a category's rules are the exceptions, as chips). There are no inline "+ add" buttons in the body: a child joins its parent through its own property (a category's group, a holding's goal), and creating one with no other place (a category's new rule) is in the "⋯".

**Phone.** The detail panel is a modal sheet from the bottom (92% of the height, over the tab bar, with a grab handle; tap outside or Esc closes it). Dialogs (below sm) are sheets from the bottom too: full width, rounded top, grab handle, scrolling inside up to 92% of the height, footer buttons stacked full width. Charts that follow the cursor follow a finger while it is down (a sideways drag scrubs, vertical scrolling stays with the page) and let go on release. One column, the hero at 44px, the chart 100px tall, cells become separate blocks, A revisar rows put the category under the description. List rows on the phone: Categorias keeps its columns but in whole reais (no cents, `format="reais"`; cents stay in the summary and the panel), spending right-aligned, a short budget bar and the budget, muted, left-aligned, the bar the same distance from both; the figures' columns as wide as the month's longest value, so every row lines up and the name keeps the rest (a group's categories indent only the name), with no "—" when there is none; Recorrentes and Parcelas go to two lines (name and amount, then the category pill and when, or progress, n/total and "até mmm"), with no column labels; Ajustes rules show the whole pattern on top and "Contém · prioridade N" under it. Touch targets at least 44px.

## Elevation & Depth

Flat. Depth comes from tonal steps (Canvas → Surface → Raised) and a 1px Border, never from shadows on in-page blocks. Shadows only on floating layers (menus, dialogs, chart tooltips, the panel over the list on phones).

## Shapes

- Blocks (`.card`): 1px Border, 18px radius (`rounded-2xl`), 20px padding (24px × 28px from `lg`). Rows: 10px radius on hover/selected.
- Buttons and inputs: 8px radius. Badges: 6px radius, 12px text. Pills and chips fully rounded.
- Progress bars: 6px tall, round ends, track in `bar-soft`.

## Components

- **Buttons**: always shadcn `<Button>`. Default = Primary fill with dark text (one per view); `outline` = secondary (Input border, Surface fill); `ghost` for icon buttons like "⋯" and X; `quiet` for a small action inside a line of text ("desvincular", "Agora não"). Clickable rows, chips and inline-edit cells stay plain `<button>`. Three sizes, by place:
  - `default` (36px): a dialog's or form's footer.
  - `sm` (32px): the screen header, the panel bar, callouts, the selection bar, actions inside a card.
  - `icon-sm` (32px): every icon button (X, "⋯", "+", the month arrows, a chart's settings).
  - On the phone `sm` and `icon-sm` get an invisible 44px touch area around them; the drawing doesn't grow. No `xs`, `lg` or ad-hoc heights.
- **Create**: in the screen header, always the icon "+" (`outline icon-sm`): straight to the dialog when there is one kind (aria-label "Nova meta"), a menu when there are several (aria-label "Criar"). Ajustes, a configuration page, keeps "+ Nova regra" inside its card, at `sm`.
- **Menu** ("⋯"): shadcn `DropdownMenu` on Popover, Input border, 12px radius; the trigger is always `MoreButton` (`components/more-button.tsx`). See Menus and dialogs below.
- **Segmented control** (`components/segmented.tsx`, and the `Tabs` in Ajustes): Surface-sunken track, 28px segments at 13px, selected segment Raised with Ink text, no shadow.
- **Callout** (`components/callout.tsx`): a question or a warning inside a panel; Brand Soft or Warning Soft fill, 14px radius, 14px padding, no border; its buttons `sm`, default or `outline`, no overrides.
- **Charts**: shadcn `chart` (Recharts) with the theme tokens; 1.75px line in Primary, fill at 10% opacity, dashed reference line in `chart-3`, a dot with a soft halo on today.
- **Money**: always through `<Money cents>` (privacy mode). With values hidden, figures read "R$ ••••" at the same size, so the layout doesn't jump.

### Menus and dialogs

- **The "⋯" in order:** "Editar", then the actions on the item's state (Nova regra, Encerrar, Concluir, Arquivar, Conectar ao Open Finance…), then a separator and "Excluir" in red. No icons on the items; one width (`min-w-48`).
- **The label matches the dialog.** "Editar" opens "Editar <tipo>" (conta, cartão, categoria, meta, recorrente, tag) with every editable field of the item and nothing else; a group, which has only a name, is "Renomear" → "Renomear grupo". A dialog never holds an action that has its own item (connecting, deleting).
- **Excluir lives only in the "⋯".** An edit dialog doesn't delete. Where the item has no "⋯" (a category rule, a tag's rule), the dialog's footer has it on the left.
- **Footer** (`FormFooter`, `components/form-footer.tsx`): "Cancelar" (outline) then the main action on the right, both `default`; the destructive one (`DangerButton`) on the left, ghost in red.
- **Confirm** (`useConfirm`): the title is the question with the verb, the kind and the name (`Excluir a meta "Viagem"?`); the description always says the effect on the rest; the button is the verb. Red (`destructive`) only for what can't be undone in the same place: Excluir, Desconectar, Desfazer. A state change with effects on other data (Encerrar, Concluir, Arquivar, Tirar) confirms without red; its reverse (Reativar, Reabrir, Desarquivar) doesn't confirm.
- **Toast** (`sonner`, `<Toaster>` in the root layout): the feedback after an action, bottom center (clear of the detail panel), one at a time. The title says what changed ("12 transações em Mercado"); a second line only for an effect elsewhere ("O par com Nubank também foi desfeito."). A change that can be undone in place (bulk edits and the transaction's kind, `toastWithUndo`) carries "Desfazer" for 8 s; undo is all or nothing and says so if rows changed since. Errors use `toast.error`.
- **Inline actions** in a line of text are lowercase `quiet` links ("desvincular", "tirar"), and the confirm uses the same verb.

## Do's and Don'ts

**Do**
- Put the screen's main answer in the first viewport, at hero size and light weight.
- Show state with a mark (dot, circle, bar color) instead of a sentence.
- Check every screen at phone width and with values hidden.

**Don't**
- Color expenses red, or add "+"/"−" signs to amounts.
- Use the category color to show budget status.
- Repeat information in the same row (a chip plus a subtitle plus a status text saying the same).
- Lay out rare actions or settings in the panel body: they go in the "⋯" menu.
- Add a light theme, raw palette classes, or shadows to in-page blocks.
