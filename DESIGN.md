---
name: dnheiro
description: Finanças pessoais de um usuário só; o mês em destaque, o detalhe a um clique.
colors:
  ink: "#18181b"
  ink-hover: "#3f3f46"
  text-secondary: "#52525b"
  text-muted: "#71717a"
  text-faint: "#a1a1aa"
  border-strong: "#d4d4d8"
  border: "#e4e4e7"
  divider: "#f4f4f5"
  surface-sunken: "#fafafa"
  surface-chip: "#f4f4f5"
  surface: "#ffffff"
  negative: "#b91c1c"
  negative-bar: "#dc2626"
  negative-bg: "#fef2f2"
  positive: "#15803d"
  positive-bg: "#f0fdf4"
  warning: "#92400e"
  warning-bg: "#fffbeb"
  info: "#075985"
  info-bg: "#f0f9ff"
typography:
  headline:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.33
  stat:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 400
    lineHeight: 1.33
    fontFeature: "\"tnum\""
  title:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.56
  body:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  label:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.33
  mono:
    fontFamily: "Geist Mono, ui-monospace, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
rounded:
  sm: "4px"
  md: "8px"
  lg: "10px"
  full: "9999px"
spacing:
  page-x: "24px"
  page-y: "32px"
  card: "16px"
  row: "12px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    typography: "{typography.body}"
  button-primary-hover:
    backgroundColor: "{colors.ink-hover}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  button-secondary-hover:
    backgroundColor: "{colors.surface-sunken}"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
    typography: "{typography.body}"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "{spacing.card}"
  badge-negative:
    backgroundColor: "{colors.negative-bg}"
    textColor: "{colors.negative}"
    rounded: "{rounded.sm}"
    padding: "2px 6px"
    typography: "{typography.label}"
  badge-warning:
    backgroundColor: "{colors.warning-bg}"
    textColor: "{colors.warning}"
    rounded: "{rounded.sm}"
    padding: "2px 6px"
    typography: "{typography.label}"
  badge-info:
    backgroundColor: "{colors.info-bg}"
    textColor: "{colors.info}"
    rounded: "{rounded.sm}"
    padding: "2px 6px"
    typography: "{typography.label}"
---

# Design System: dnheiro

## Overview

**Creative North Star: "O Painel do Mês"**

dnheiro is a reading instrument. Open it and the month answers first: how much went out, how much is left, whether the budget holds. Everything else (forecast, bills, categories, transactions) sits one step behind, reachable by a link on the number that raised the question. The interface is a quiet neutral frame so the figures carry the page.

Density is moderate-high: small body text (14px), compact rows, many numbers per screen, organized by bordered blocks and thin dividers rather than whitespace or decoration. Color is withheld from ordinary values and spent only where a number needs attention: a negative balance, a blown cap, an overdue bill. The same frame must hold in light and dark themes.

The implementation is Tailwind v4 + shadcn/ui (new-york) with Geist. Every color is a semantic token defined in `src/app/globals.css` with a light value (`:root`) and a composed dark value (`.dark`); `next-themes` follows the system and a sidebar toggle overrides it. The hex values in this file's frontmatter are the light theme.

**Key Characteristics:**
- Numbers first: tabular figures, right-aligned in columns, one dominant figure per block.
- Neutral zinc frame; color only for meaning (negative, positive result, warning, info).
- Flat: borders and dividers structure the page; shadows only on floating layers.
- Sidebar navigation in three groups; content capped at 1280px.
- Light and dark themes are both first-class: dark sits on zinc-950, cards and sidebar one step up, status hues lifted in lightness.

## Colors

A neutral zinc scale for everything structural, plus four semantic hues reserved for meaning.

### Primary
- **Ink** (#18181b): primary buttons, the strongest text, filled bar segments in dark tone. The product's only "brand" color is this near-black.
- **Ink Hover** (#3f3f46): hover state of Ink buttons; also the neutral fill of progress bars within cap.

### Neutral
- **Surface** (#ffffff): page and card background.
- **Surface Sunken** (#fafafa): inset panels (forms inside cards, hover on secondary buttons).
- **Surface Chip** (#f4f4f5): neutral pills and tags, track of progress bars.
- **Border** (#e4e4e7): card outlines, header rule.
- **Border Strong** (#d4d4d8): input and secondary-button strokes.
- **Divider** (#f4f4f5): row separators inside lists and cards.
- **Text Secondary** (#52525b): supporting values and descriptions.
- **Text Muted** (#71717a): the workhorse secondary color: labels, captions, metadata, loading states. The most used color in the app.
- **Text Faint** (#a1a1aa): disabled glyphs, empty-value dashes, icon buttons at rest. Below 4.5:1 in light: never for information the reader needs. Placeholders use Text Muted.

### Semantic
- **Negative** (#b91c1c): negative balances, overspent caps, overdue bills, deficits ("a renda não cobre…"). Text and `atrasado` badge on Negative Bg (#fef2f2). Bars use the brighter Negative Bar (#dc2626).
- **Positive** (#15803d): only for result figures that can go either way (month balance, "a atribuir", "dentro da meta", investment yield). Positive Bg (#f0fdf4) for its badges.
- **Warning** (#92400e on #fffbeb): items needing a decision soon, without being wrong yet.
- **Info** (#075985 on #f0f9ff): neutral annotations such as origin or linkage tags.
- Category colors are user-chosen and appear only as a small dot beside the category name; the name stays in normal text color.

### Named Rules
**The Color Means Something Rule.** A value is colored only when the color changes what the reader should do: a negative result, a cap exceeded, an overdue item. Ordinary incomes and expenses in lists stay in text color. If removing the color loses no information, remove it.

**The Semantic Token Rule.** UI uses only semantic tokens, never raw `zinc-*`, `red-*`, `bg-white` or `bg-black`. Neutral: `bg-background`, `bg-card`/`bg-popover` (floating), `bg-sunken`, `bg-muted`, `text-foreground`, `text-soft`, `text-muted-foreground`, `text-faint`, `border-border`, `border-input`, `divide-divider`. Status: `text-negative`/`-positive`/`-warning`/`-info` with `bg-*-soft` for badges and `bg-*-strong` for bars; `text-destructive` for errors and delete actions. Bars and charts: `bg-bar`, `bg-bar-muted`, `bg-bar-soft`, `bg-chart-1..8`. A new role gets a new token in both themes, not a `dark:` override.

## Typography

**Body Font:** Geist (with system-ui, sans-serif)
**Mono Font:** Geist Mono, rarely used (identifiers, raw descriptions)

**Character:** one neutral grotesk at small sizes; hierarchy comes from weight and size steps, not from a second family.

### Hierarchy
- **Headline** (600, 24px, 1.33): page titles (`h1`), including the centered month name between prev/next arrows.
- **Stat** (400, 24px, tabular): the dominant figure of a block (balance, totals). Same size as the headline, lighter weight, so the number reads as data, not as a title.
- **Title** (600, 18px): section headings (`h2`) such as Orçamento, Saldo projetado, Próximos vencimentos.
- **Body** (400 or 500, 14px): rows, tables, forms, buttons. `font-medium` marks the key value in a row.
- **Label** (400, 12px): captions, metadata, badges, column notes; usually in Text Muted.

### Named Rules
**The Tabular Figures Rule.** Every monetary value and every column of numbers uses `tabular-nums` and right alignment, so digits line up across rows. Amounts come from `formatBRL`; never hand-format currency.

**The No Shouting Rule.** No uppercase labels, no letter-spacing tricks, no bold beyond 600. Emphasis is one weight step or one size step.

## Layout

App shell: collapsible shadcn sidebar on the left (sheet on mobile), a 48px header with the sidebar trigger and a bottom border, and a content column capped at 1280px (`max-w-7xl`) with 24px side and 32px vertical padding. Pages stack sections vertically with consistent vertical gaps; sections are bordered blocks or `dl`/table lists.

Lists use `divide-y` rows (≈12px vertical rhythm) inside a bordered container. Tables are TanStack Table with server-side pagination, filters and sort via URL. Responsive changes are modest (`sm:`/`md:` breakpoints switch multi-column grids to one column); the phone is for checking balance, bills and the Inbox, so those must stay legible at narrow widths.

## Elevation & Depth

Flat by default. Depth comes from 1px borders, row dividers and the sunken surface tone. Shadows appear only on layers that float above the page: dialogs, sheets, tooltips, popovers (shadcn defaults `shadow-xs` to `shadow-lg`), plus a `bg-black/50` overlay behind modals.

### Named Rules
**The Flat Page Rule.** Nothing that lives in the page flow casts a shadow. If a block needs separation, give it a border or a divider.

## Shapes

Gently rounded, never pill-shaped containers: 8px on buttons and inputs, 10px on cards and bordered lists, 4px on inline badges. Fully round only for dots (category colors), avatars and progress-bar ends. Borders are always 1px.

## Components

Restrained and precise: components look like parts of an instrument, not like marketing.

### Buttons
- **Shape:** gently rounded (8px).
- **Primary:** Ink fill, white text, 14px medium, 8px × 16px. One per form or dialog.
- **Hover / Focus:** Primary darkens to Ink Hover; Secondary gets the sunken tone. Focus ring follows shadcn (`ring` token, 50% opacity outline). Disabled at 50% opacity.
- **Secondary:** 1px Border Strong stroke, no fill, 8px × 12px. Used for most actions.
- shadcn `Button` is used inside primitives; `.btn-primary` / `.btn-secondary` in `globals.css` elsewhere. Keep them visually identical.

### Chips / Badges
- **Style:** 12px text, 2px × 6px, 4px radius, tinted background with the darker hue as text (`atrasado`, info tags, warnings).
- Neutral pills use Surface Chip.

### Cards / Containers
- **Corner Style:** 10px.
- **Background:** Surface; inner forms on Surface Sunken.
- **Shadow Strategy:** none (see Flat Page Rule).
- **Border:** 1px Border.
- **Internal Padding:** 16px, or 12px horizontal for row lists with dividers.

### Inputs / Fields
- **Style:** full width, 1px Border Strong, Surface background, 8px radius, 8px × 12px, 14px.
- **Focus:** border shifts to Text Muted plus a 2px soft zinc ring.
- **Error:** message below in Negative at 12px. Money inputs are typed (R$ or %, kept in sync); no sliders for amounts.

### Navigation
- shadcn sidebar with three groups: top (Mês, Inbox, Transações, Faturas), Planejamento, Gerenciar. Lucide icon + label per item, active item highlighted by the sidebar accent, Inbox shows a count badge. On mobile the sidebar becomes a sheet that closes on navigation.

### Budget Bar (signature)
A thin horizontal progress bar per group or category: Surface Chip track, Ink Hover fill within the cap, Negative Bar fill when exceeded, Text Faint fill when the item is muted. Always paired with the figures it represents.

## Do's and Don'ts

### Do:
- **Do** put the answer to "como está o mês" in the first viewport of the home, with the dominant figure at Stat size.
- **Do** use `tabular-nums` and right alignment for every amount; format with `formatBRL`.
- **Do** link a figure to the transactions that compose it when it can be drilled into.
- **Do** check every new screen in both themes; use semantic tokens for every surface, text and border.
- **Do** show a category's color as a small dot beside its name.

### Don't:
- **Don't** color ordinary income/expense values red or green in lists; color only results and problems.
- **Don't** use raw palette classes (`zinc-*`, `red-*`, `bg-white`) or per-element `dark:` color overrides.
- **Don't** add shadows to in-page blocks.
- **Don't** use sliders for monetary amounts.
- **Don't** use a charting library; charts are hand-written SVG.
- **Don't** color the category name itself.
