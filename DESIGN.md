---
name: dnheiro
description: Finanças pessoais de um usuário só; cards claros, um acento azul, os números na frente.
colors:
  canvas: "#f5f6f8"
  surface: "#ffffff"
  ink: "#09090b"
  text-secondary: "#52525b"
  text-muted: "#6e6d78"
  text-faint: "#a1a1aa"
  border: "#e4e4e7"
  border-input: "#d4d4d8"
  divider: "#f4f4f5"
  surface-sunken: "#fafafa"
  primary: "#2563eb"
  primary-hover: "#1d4ed8"
  brand-soft: "#eef3ff"
  negative: "#b91c1c"
  negative-bg: "#fef2f2"
  positive: "#15803d"
  positive-bg: "#f0fdf4"
  warning: "#92400e"
  warning-bg: "#fffbeb"
  info: "#075985"
  info-bg: "#f0f9ff"
typography:
  headline:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.33
  hero:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "34px"
    fontWeight: 500
    lineHeight: 1.25
    fontFeature: "\"tnum\""
  card-title:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.43
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  label:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.33
rounded:
  sm: "4px"
  md: "8px"
  card: "12px"
  full: "9999px"
spacing:
  page-x: "24px"
  page-y: "32px"
  card: "20px"
  gap: "16px"
components:
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
    padding: "{spacing.card}"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  nav-active:
    backgroundColor: "{colors.brand-soft}"
    textColor: "{colors.primary}"
---

# Design System: dnheiro

## Overview

**North star: "Os números na frente".** Opening the app answers three questions without a click: how much is in the accounts, how much is left to spend this month, how much is being saved. Everything else sits one step behind, reachable by a link on the figure that raised the question.

The look follows Copilot: a light-gray canvas, white cards with a thin border, big tabular figures, one accent color (blue). Color is withheld from ordinary values and spent only where a number needs attention. Light and dark themes are both first-class.

Tailwind v4 + shadcn/ui (new-york) with Inter. Every color is a semantic token in `src/app/globals.css` with a light value (`:root`) and a composed dark value (`.dark`); `next-themes` follows the system and a toggle in Ajustes overrides it. The hex values in the frontmatter are the light theme.

**Key characteristics**
- A list screen has one card (`.card`), its summary on top; the list and its sections sit flat on the canvas (`bg-canvas`, `.flat`), split by space and section titles, never by lines. Início and Ajustes are pages of cards.
- Hero figures at 34px with the cents smaller and muted; one or two heroes side by side at the top of an area.
- One accent (blue): primary buttons, the active nav item, links, the current bar of a chart. Green and red only as signs of value.
- New screens and big changes start as an HTML mock in the same language, approved before implementation.

## Colors

### Neutral
- **Canvas** (#f5f6f8): the page behind the cards.
- **Surface** (#ffffff): cards, sidebar, dialogs.
- **Ink** (#09090b): strongest text and figures.
- **Text Secondary** (#52525b, `text-soft`): card titles, supporting values.
- **Text Muted** (#6e6d78): labels, captions, metadata, an empty-value dash. The most used secondary color; at least 4.5:1 on the canvas too.
- **Text Faint** (#a1a1aa): decoration only: disclosure chevrons, the plan strip's operators, the pencil beside an editable value. Never for information the reader needs, and never for a control's label.
- **Border** (#e4e4e7) on cards; **Border Input** (#d4d4d8) on inputs and secondary buttons; **Divider** (#f4f4f5) between rows inside a card; **Sunken** (#fafafa) for hover and inset panels.

### Accent
- **Primary** (#2563eb, hover #1d4ed8): primary buttons, links ("Detalhes ›"), the active nav item's text, chart highlights.
- **Brand Soft** (#eef3ff): background of the active nav item, selected tab or chip, inline suggestion panels.

### Semantic
- **Negative** (#b91c1c on #fef2f2): negative balances, exceeded caps, overdue items, errors.
- **Positive** (#15803d on #f0fdf4): results that can go either way (what's left, yield, money received).
- **Warning** (#92400e on #fffbeb): needs a decision soon without being wrong yet (pending on the bank).
- **Info** (#075985 on #f0f9ff): neutral annotations.
- **User colors** (categories, tags, funds, accounts) appear only as a dot beside the name, as a bar segment, or as the fill of a drawn card; the name stays in text color.

### Rules
**Color means something.** A value is colored only when the color changes what the reader should do. Ordinary incomes and expenses in lists stay in text color, except inflows in green in the transaction list.

**Semantic tokens only.** No raw `zinc-*`, `red-*`, `bg-white`, `bg-black` or per-element `dark:` overrides. Neutral: `bg-canvas`, `bg-card`, `bg-sunken`, `bg-muted`, `text-foreground`, `text-soft`, `text-muted-foreground`, `text-faint`, `border-border`, `border-input`, `divide-divider`. Accent: `bg-primary`, `text-primary`, `bg-brand-soft`. Status: `text-negative`/`-positive`/`-warning`/`-info` with `bg-*-soft` for badges and `bg-*-strong` for bars. Charts: `bg-bar`, `bg-bar-muted`, `bg-bar-soft`, `bg-chart-1..8`. A new role gets a new token in both themes.

## Typography

One family, Inter; Geist Mono only for raw patterns (rules).

- **Headline** (600, 24px): page title or the month between arrows.
- **Hero** (500, 34px, tabular, tight tracking): the dominant figure of an area; cents at 20px in Text Muted.
- **Card title** (500, 13px, Text Secondary): the small heading at the top-left of a card, with actions or a link on the right.
- **Body** (14px): rows, forms, buttons. `font-medium` marks the key value in a row.
- **Label** (12px, Text Muted): captions, metadata, chips.

**Tabular figures.** Every amount uses `tabular-nums` and `formatBRL`; columns of numbers are right-aligned.

**No shouting.** No uppercase labels, no letter-spacing tricks, nothing bolder than 600.

## Layout

App shell: shadcn sidebar on the left (white, sheet on mobile) with the seven screens on top (Início, Transações, Categorias, Recorrentes, Metas, Contas, Investimentos), then the accounts with their balance and the cards with their bill, and Ajustes and Sincronizar pinned to the bottom; the content column is capped at 1280px with 24px × 32px padding.

Every list screen follows one mold: a summary card on top (the screen's only card), the list below flat on the canvas (`.flat`: no dividers, rows split by space, hover one step darker than the canvas; Transações has no summary, so no card) and the detail panel (`DetailPanel`) always on the right, with an empty state. From lg the panel is a full-height column on the window's right edge (border on the left, no overlay, no shadow): its header, as tall as the top bar, holds the title, the main actions and the close button, and its body scrolls on its own; the layout makes room for it. On phones the panel opens over the list from the bottom. Início is an index of cards in a wide + narrow column; Ajustes is one page of cards. Inside a card, lists are rows separated by Divider; on the canvas, by space only; a whole row may be a button that opens its editor. On phones grids collapse to one column, tabs scroll sideways and wide rows stack into two lines.

## Elevation & Shape

- Cards: 1px Border, 12px radius (`rounded-xl`), no shadow.
- Buttons and inputs: 8px radius. Chips and badges: fully round pills at 11–12px text.
- Shadows only on floating layers (dialogs, popovers, the detail panel when it opens over the list on phones) and on the drawn credit cards in Ajustes, which are the one skeuomorphic element.
- Progress bars: 6px tall, round ends, track in `bg-bar-soft`.

## Components

- **Card** (`.card`): title row (13px Text Secondary, actions or "Link ›" on the right), then content. The building block of every page.
- **Hero**: label, 34px figure with smaller cents, one muted line under it, and optionally a row of 3 parts separated by a top Divider.
- **Buttons**: always shadcn `<Button>` (`components/ui/button.tsx`). The default variant is the blue fill (one per form or dialog); `outline` serves most actions; `link` is an inline text action (no box). Sizes: `default` in forms, `sm` in the panel bar and toolbars, `xs` in card headers and inside rows. Clickable rows, chips and inline-edit cells stay plain `<button>`. Destructive actions ("Excluir") live inside the edit dialog, as a ghost button on the left of the footer.
- **Pill select / chips**: rounded-full, 12px; selected state in Brand Soft with Primary text.
- **Tabs**: underline tabs under the area (section-tabs), or a segmented control in Brand Soft for in-page toggles.
- **Dialogs**: create and edit share one dialog; rare actions (delete, connect to Open Finance) go inside it.
- **Charts**: shadcn `chart` (Recharts) with the theme tokens (`--bar`, `--bar-soft`, `--muted-foreground`); see `features/categories/components/history-chart.tsx`.

## Do's and Don'ts

**Do**
- Put the answer to the area's main question in the first viewport, at hero size.
- Link a figure to the list that composes it.
- Check every screen in both themes and at phone width.
- Show user colors as dots beside names.

**Don't**
- Color ordinary values red or green in lists.
- Use raw palette classes or `dark:` color overrides.
- Add shadows to in-page cards.
- Use sliders for money, or a charting library other than the shadcn `chart`.
- Color the category name itself.
