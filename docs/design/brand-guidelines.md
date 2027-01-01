# SocialithOS — Brand & UI Guidelines

## 1. Brand Foundation

- Name: **SocialithOS** (provisional until trademark clearance).
- Category: AI-powered social media operating system.
- Positioning: one workspace unifying research, strategy, content production, publishing, analytics, and community automation.
- Mission: eliminate operational fragmentation across the social content lifecycle.
- Brand promise: **From insight to impact, in one system.**
- Tagline: Your social operating system.
- Personality: intelligent, precise, modular, confident, calm.
  - Intelligent — suggests, never imposes; AI works in the open.
  - Precise — clear data, sharp hierarchy, no noise.
  - Modular — seven modules, one interface logic.
  - Confident — direct language, action verbs, no hype.
  - Calm — matte surfaces, generous space, steady rhythm.
- Audience: professional creators, social media managers, marketing teams, and agencies (hypothesis).
- Principle: AI accelerates work; humans retain visibility and control.

## 2. Art Direction — Calm Intelligence

- Premium, dark-first, professional technology aesthetic with full light-mode support.
- Use matte surfaces, subtle borders, tonal depth, generous spacing, and clear hierarchy.
- Use Iris violet for brand identity and primary actions; teal (`--success`) for data and contextual states.
- Avoid excessive gradients, neon, glow, glassmorphism, robotic or anthropomorphic AI imagery, and oversized rounding.
- Iris-to-indigo gradients are permitted only in marketing assets or the brand symbol.
- Keep the application shell neutral; let social content provide visual richness.
- Modules are identified by icon and label, never by a dedicated color. Do not introduce per-module colors.
- Graphic motif: interconnected modules and paths converging into a central hub.
  - Module nodes: chips on `--surface-raised` with a 16px Lucide icon and label.
  - Paths: 1.5px lines in `--border`, gently curved toward the hub; endpoint dots 6px in `--primary`.
  - Hub: circle on `--surface` with a `--border` outline and the symbol in Iris; optional dashed outer ring in `--border`.
  - Use in hero areas, onboarding, and empty states. Never animate the motif in a loop.

## 3. Logo System

- Wordmark: `SocialithOS`; preserve exact casing and do not separate OS (no weight or color split, no space).
- Wordmark typography: Geist Semibold (600), tracking -0.035em.
- Symbol (concept): three interconnected geometric modules surrounding a central negative-space hub.

### 3.1 Symbol construction (concept)

Drawn on a 120 × 120u artboard, centered at (60, 60).

| Element | Specification |
| ------- | ------------- |
| Modules | Three sectors of a ring from r 19u to r 46u |
| Paths | Three channels 10u wide, offset 11u from the center (pinwheel), repeated every 120° |
| Hub | Negative-space circle, Ø 38u |
| Corners | 2.4u radius on every module corner |
| Glyph area | Central 92u of the 120u artboard |

Reference SVG (single path, use `currentColor` or a token):

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" role="img" aria-label="SocialithOS">
  <path fill="currentColor" d="M76 49.07L76 20.47A2.4 2.4 0 0 1 79.41 18.3A46 46 0 0 1 97.8 86.21A2.4 2.4 0 0 1 94.63 86.92L75.27 75.74A2.4 2.4 0 0 1 74.62 72.13A19 19 0 0 0 76.34 50.3A2.4 2.4 0 0 1 76 49.07ZM61.46 79.32L86.23 93.62A2.4 2.4 0 0 1 86.41 97.66A46 46 0 0 1 18.4 79.63A2.4 2.4 0 0 1 19.37 76.53L38.73 65.35A2.4 2.4 0 0 1 42.18 66.6A19 19 0 0 0 60.23 79A2.4 2.4 0 0 1 61.46 79.32ZM42.54 51.61L17.77 65.91A2.4 2.4 0 0 1 14.18 64.04A46 46 0 0 1 63.8 14.16A2.4 2.4 0 0 1 66 16.55L66 38.9A2.4 2.4 0 0 1 63.2 41.27A19 19 0 0 0 43.43 50.7A2.4 2.4 0 0 1 42.54 51.61Z"/>
</svg>
```

### 3.2 Lockup, clear space, sizes

- `h` = height of the symbol's 120u artboard.
- Horizontal lockup: symbol left, wordmark right, gap `0.4h`; wordmark font size ≈ `0.67h` (e.g. symbol 96px → gap 38px, wordmark 64px).
- Minimum clear space: `0.5h` on every side.
- Minimum digital size: symbol 16px; full lockup 120px wide; favicon uses the symbol only.
- App icon: symbol at 60% of the tile on `--bg`, 1px `--border`, corner radius 20% of the tile.

### 3.3 Variants

| Variant | Background | Symbol | Wordmark |
| ------- | ---------- | ------ | -------- |
| Primary, dark | `#0B0D12` | Iris `#A78BFA` | `#F1F3FA` |
| Primary, light | `#F7F8FC` | `#6541CF` | `#151926` |
| Monochrome, dark | Any dark surface | `#F1F3FA` | `#F1F3FA` |
| Monochrome, light | Any light surface | `#151926` | `#151926` |
| Marketing only | Ink | Gradient `#C4B5FD` → `#A78BFA` → Indigo `#6366F1` (proposed), 135° | Neutral |

### 3.4 Don'ts

- Do not distort, rotate, or change the proportions of the symbol.
- Do not recolor arbitrarily; use only Iris, the approved gradient, or monochrome.
- Do not add shadows, glow, outlines, or effects.
- Do not alter casing or split the name (`Socialith OS`, `SOCIALITHOS`, `Socialithos`).
- The logo remains a concept: validate originality, optical balance, and final vector artwork before release.

## 4. Color Tokens

Use semantic tokens instead of hardcoded colors in components. Dark is the initial demo theme.

| CSS token          | Dark      | Light     | Role                        |
| ------------------ | --------- | --------- | --------------------------- |
| `--bg`             | `#0B0D12` | `#F7F8FC` | Canvas                      |
| `--surface`        | `#11151D` | `#FFFFFF` | Cards, sidebar              |
| `--surface-raised` | `#181D28` | `#F0F2F7` | Menus, hover, tooltips      |
| `--border`         | `#2A3040` | `#DCE0EA` | Decorative dividers         |
| `--border-control` | `#626D83` | `#778196` | Functional borders          |
| `--text`           | `#F1F3FA` | `#151926` | Primary text                |
| `--text-secondary` | `#A2ABBF` | `#515C72` | Descriptions                |
| `--text-muted`     | `#818CA3` | `#626D83` | Supporting text             |
| `--primary`        | `#A78BFA` | `#6541CF` | Actions, links              |
| `--primary-hover`  | `#B9A5FF` | `#5432B9` | Action hover                |
| `--on-primary`     | `#151027` | `#FFFFFF` | Action text                 |
| `--primary-soft`   | `#29213F` | `#EEE8FF` | Selected background         |
| `--focus`          | `#C4B5FD` | `#6541CF` | Focus ring                  |
| `--success`        | `#49D6A5` | `#087A55` | Success, growth, teal data  |
| `--warning`        | `#F4C66A` | `#875800` | Attention, review           |
| `--danger`         | `#FF8496` | `#B42340` | Errors, destructive actions |
| `--info`           | `#79B8FF` | `#215DB0` | Information, scheduled      |

- Core brand colors: Iris `#A78BFA`, Ink `#0B0D12`, Porcelain `#F1F3FA`.
- Approximate distribution: 85% neutrals, 10% surface hierarchy, 5% accents.
- Always use `--on-primary` for text on primary buttons.
- Never use color alone to convey meaning. Use text and icons for statuses, and markers for chart series.

### 4.1 Status mapping

| Status | Token | Icon (Lucide) |
| ------ | ----- | ------------- |
| Draft | Neutral: `--surface-raised` background, `--border` outline, `--text-secondary` text | `pencil-line` |
| Changes requested | `--warning` | `message-square-warning` |
| In review | `--warning` | `circle-alert` |
| Approved | `--success` | `check` |
| Scheduled | `--info` | `clock` |
| Published | `--success` | `check` |
| Failed | `--danger` | `circle-x` |

- Overdue is a mark beside the badge, not a status: `--danger` text with `clock-alert`. Only an approved post whose time has passed has it.
- In a thin space the label of a badge is cut and its tooltip has the full text.
- Badge tint, derived from the status token (no new tokens):
  - Dark: background 12%, border 30% — `color-mix(in srgb, var(--success) 12%, transparent)`.
  - Light: background 8%, border 25%.

### 4.2 Chart series

- Order: 1 `--primary`, 2 `--success`, 3 `--info`, 4 `--warning`, 5 `--danger`.
- Markers, in the same order: circle, square, triangle, diamond, cross.
- More than five series: group the rest as "Other" in `--text-muted`.

### 4.3 Verified contrast (WCAG 2.x)

| Pair | Dark | Light |
| ---- | ---- | ----- |
| `--text` on `--bg` | 17.5:1 | 16.5:1 |
| `--text-secondary` on `--bg` | 8.4:1 | 6.3:1 |
| `--text-muted` on `--surface-raised` (worst case) | 5.0:1 | 4.7:1 |
| `--primary` on `--surface` (links) | 6.7:1 | 6.5:1 |
| `--on-primary` on `--primary` | 6.8:1 | 6.5:1 |
| `--text` on `--primary-soft` (selected) | 13.7:1 | 14.7:1 |
| Status badge text on its tint (worst case) | 6.5:1 | 4.8:1 |
| `--border-control` on `--surface` (non-text, min 3:1) | 3.5:1 | 3.9:1 |

All pairs meet AA. Re-test any new pair, in both themes and in every state, before shipping.

## 5. Typography

- Primary: Geist; fallback `Geist, Inter, system-ui, sans-serif`.
- Technical: Geist Mono; fallback `Geist Mono, ui-monospace, monospace`.
- Reserve monospace for code, IDs, logs, and technical output. Labels, buttons, and captions stay in Geist.
- Self-host licensed WOFF2 assets; use `font-display: swap`.
- Use tabular numerals for KPIs and tables, and sentence case for interface copy.

| Style             | Size / line height (px) | Weight | Tracking |
| ----------------- | ----------------------- | ------ | -------- |
| Hero (proposed) — covers and landing pages only | 56 / 60 | 650 | -0.04em |
| Marketing display | 48 / 56                 | 650    | -0.04em  |
| KPI               | 30 / 36                 | 600    | -0.03em  |
| Page title        | 28 / 36                 | 600    | -0.03em  |
| Section title     | 20 / 28                 | 600    | -0.02em  |
| Card title        | 16 / 24                 | 600    | -0.01em  |
| Body              | 14 / 22                 | 400    | 0        |
| Label / button    | 13 / 20                 | 500    | 0        |
| Caption           | 12 / 18                 | 400    | 0        |

- Maximum three weights per view (400, 500, 600). Build hierarchy with size and color, not bold.

## 6. Layout & Responsive Design

- Spacing scale (px): 4, 8, 12, 16, 20, 24, 32, 40, 48, 64.
- Desktop reference: 1440 x 1000px; sidebar 240px; topbar 64px; content padding 32px; gap 20px.
- Dashboard: 12-column grid; performance table (8), next actions (4), calendar (12).
- Radius: inputs/badges 6px; buttons 8px; cards 12px; dialogs 16px.
- Use 1px borders; reserve shadows for overlays.
- Elevation: level 0 `--bg`; level 1 `--surface` + `--border`; overlay `--surface-raised` + `--border` + overlay shadow.
- Overlay shadows: dark `0 12px 32px #00000040`; light `0 8px 24px #15192612`.
- Dialog scrim: `--bg` at 72% opacity.
- Desktop >=1200px: full shell; tablet 768–1199px: navigation rail and two-column grid.
- Mobile <768px: navigation drawer, single-column cards, simplified topbar.
- Keep desktop navigation stable; main content scrolls independently.
- Avoid page-level horizontal overflow at 320 CSS px; manage wide tables locally.
- Page content is at most 1440px wide and centered. The `page-width` utility sets this limit, in the shell: a page fills the space it gets. Inside it, short forms, prose, previews and empty states may be narrower.
- The Settings menu is navigation: it stays at the left edge at every window width and while its section scrolls, and the limit applies only to the section beside it. In a narrow page it goes above the section.
- Pages and cards are CSS containers: use container variants (`@md:`, `@3xl:`), because the sidebar and the columns make the window width misleading. Only the shell and the dialogs use window breakpoints.
- Tables of records become stacked rows in a narrow card. Tables that compare columns keep their columns; if they must scroll sideways, the first column stays in place.
- The month grid becomes the list when the page is narrower than 672px.

## 7. Iconography & Motion

- Use Lucide outline icons, stroke 1.75–2px; navigation 20px, inline 16px, badges 14px. Never filled.
- Module icons:

| Area | Lucide icon |
| ---- | ----------- |
| Overview | `layout-dashboard` |
| Research | `search` |
| Strategy | `target` |
| Content Studio | `pencil-line` |
| Publishing | `send` |
| Analytics | `chart-line` |
| Community | `users` |
| Automation | `workflow` |
| Settings | `settings-2` |
| Settings › Profile | `user-round` |
| Settings › AI providers | `bot` |
| Settings › Skills | `puzzle` |
| Settings › MCP access | `plug` |
| AI suggestions | `sparkles` |
| Information note | `info` |

- Use authorized platform logos; do not redraw social network trademarks as generic icons. Where no logo asset is available, use the platform name as text.
- Transitions: 120–180ms; panels: 200–240ms; easing `cubic-bezier(.2,.8,.2,1)`.
- Respect `prefers-reduced-motion`; avoid continuous decorative animation.

## 8. Components & States

| Component        | Specification                                                              |
| ---------------- | -------------------------------------------------------------------------- |
| Primary button   | Primary fill, on-primary text, 40px height, 16px horizontal padding, 8px radius |
| Secondary button | `--surface-raised` fill, `--border-control` border, 40px height            |
| Ghost button     | Transparent, raised hover surface, accessible name                         |
| Danger button    | `--danger` text, 10% tint fill, 40% tint border                            |
| Icon button      | 40 × 40px, 16–20px icon, `aria-label` required                            |
| Input / select   | 40px height, 6px radius, persistent label above, functional border, explicit errors |
| Card             | Surface, decorative border, 12px radius, 20px padding                      |
| Navigation       | Icon 20px + label, 40px row, 8px radius; active: `--primary-soft` background, `--primary` icon, `aria-current` |
| Table            | 48px rows, 40px header row, 12px headers, right-aligned numeric values     |
| Badge            | Subtle semantic background, 14px icon, explicit status label, 6px radius   |
| KPI card         | Label (13/20, secondary), value (KPI style, tabular), delta chip + comparison caption |
| Chart            | Subtle grid, labeled axes and units, markers, tooltip, accessible table alternative |
| Scrollbar        | 12px lane, rounded 6px thumb in `--border-control` (`--text-muted` on hover), transparent track, no arrows (select lists: thin system bar in the same colors, with small arrows) |
| Checkbox         | 16px, 4px radius, functional border; checked: `--primary` fill, `--on-primary` mark |
| Date and time    | Native typing; app calendar popover (`DateTimeInput`), never the system picker |
| Tooltip          | `data-tooltip` (or `title` on `Button`), never a native `title`; 400ms on hover, immediate on keyboard focus |
| Information note | `InfoNote`: 24 × 24px round button with a 16px `info` icon beside a heading or a label, never inside it; a click opens a popover of 1 to 3 short sentences, Esc or a click outside closes it |
| Validation       | App bubble under the first failing field: `--danger` border and icon, message in the app language |
| Confirmation     | Modal window owned by main (ADR 0008): icon, title, question, full detail, Cancel focused first; danger button only for destructive actions |
| Dialog / drawer  | Title, context, confirm/cancel, focus management, 16px radius, overlay shadow |
| Toast            | `--surface-raised`, overlay shadow, icon + what happened, when, where + Undo |

### 8.1 States

- Implement applicable default, hover, focus-visible, active, disabled, loading, empty, error, and success states.
- Primary button:
  - Hover: `--primary-hover`.
  - Focus-visible: 2px `--focus` ring with 2px offset.
  - Active: inset shadow `inset 0 2px 4px` at 35% of `--on-primary`.
  - Disabled: `--surface-raised` fill, `--border-control` text.
  - Loading: `loader-circle` icon, progressive label ("Scheduling…"), `aria-busy="true"`.
- Inputs:
  - Focus: `--primary` border + focus ring.
  - Error: `--danger` border, `aria-invalid`, message below with icon that says how to fix it.
  - Disabled: `--surface-raised` fill, `--border` border, muted text.
- Prefer one dominant CTA per section. Where the AI can do the step, that CTA is the AI action; the way by hand is secondary but always there. Provider, model and other expert choices go under "Advanced options".
- An information note explains how something works, or what a term means, with an example. What the operator must see before acting stays on the page: errors, warnings, costs, what is sent to the AI, disclaimers, the quality of data. No note where the label already says it all.
- Focus ring: 2px width and 2px offset; aim for 44px touch targets.
- Use skeletons for loading (`--surface-raised` blocks, 6px radius), never a full-page spinner. The shared one is `components/ui/skeleton.tsx`: it appears after 150 ms and stays still with reduced motion.
- Work the operator waits for (AI runs, renders) shows `RunProgress`: current step, elapsed time, steps with their duration, Cancel. A percentage only when the app counts real units, such as frames. Otherwise an indeterminate bar, and past durations labelled as an estimate.
- Empty states are actionable: icon, title, one sentence, primary action.
- Error messages are recoverable: name the cause, reassure about data, offer Retry.

## 9. Information Architecture

- Overview: global status, priority actions, and performance.
- Research: trends, competitors, audiences, and insights. Tabs: Ideas (proposals and backlog), Competitors, Reels (of other accounts, entered by hand and ranked), Product name.
- Strategy: goals, content pillars, campaigns, and briefs. Tabs: Strategy (the brief), Editorial plan, Compare niches (with two or more workspaces).
- Start path: until a workspace has a draft, Overview, Research and Strategy show the four steps to the first post (strategy, ideas, plan, first post) with one action for the current one.
- Content Studio: ideation, assets, editing, reviews, and approvals.
- Publishing: calendar, scheduling, queues, and distribution status.
- Analytics: KPIs, breakdowns, reports, and feedback loops.
- Community: inbox, sentiment, assisted replies, and moderation.
- Automation: cross-module workflows, triggers, execution history, and logs.
- Settings: workspaces, members, roles, integrations, and preferences.

## 10. Reference Screen — Overview

- Desktop dark mode; English interface; the canvas mockup is visual inspiration, not a pixel-perfect specification. It also has a light-theme toggle.
- Sidebar (240px): brand lockup, workspace switcher, Overview, "Modules" label, seven operational modules, Settings pinned to the bottom.
- Topbar (64px): `Workspace / Overview` breadcrumb, global search with `⌘K` hint, notifications, avatar.
- Header: `Overview`, `Your social operations, at a glance.`, `Create content` CTA.
- Performance (8 columns): real data of the active workspace, never sample figures (YIN-36). A table of medians per post at 7 days, with metrics as rows; rules in [EXPERIMENTS](../EXPERIMENTS.md), sections 2 and 5.
  - Filters: account (`All accounts` or one) and period (posts that reached 7 days in the last 7, 30 or 90 days, plus those still to read).
  - Columns: every account side by side, or the formats of the selected account. Reach and its rates are never combined across accounts.
  - Each value carries its count, the missing count and `estimated` where it applies; each column shows its last reading. A source badge says `Entered by hand`.
  - Without accounts (YIN-83) the only column is `All posts`, there is no account filter, and a note with `Manage accounts` says what a username adds and that nothing is connected.
  - Loading, error, no workspace, no posts recorded and no posts in the period are separate states.
- Start path (12 columns, above the performance): only until the workspace has a draft. The steps come from saved data (`shared/start-path.ts`), never from a stored progress. Meanwhile `Create content` is a secondary button.
- Next actions (4 columns): real data of the active workspace, never sample rows (YIN-71). Intro "What this workspace needs from you now. Nothing is published without your approval." At most one row per kind, with a count and the most urgent item:
  - Metric readings that are open, or the next one that opens today — `Open metrics`.
  - Approved posts planned for today or overdue — `Open calendar`.
  - Drafts waiting for review — `Review`.
  - Drafts with requested changes that no new version answers yet — `Edit draft`.
  - Loading, error, no workspace and nothing due are separate states. The last one says when something will appear there.
- Upcoming content (12 columns): real data of the active workspace, never sample rows (YIN-83). The next five slots and posts from now on, without what is published; columns Title, Schedule, Status; `Open calendar` link.
  - A title opens the review of the post, or the month of an empty slot in the editorial plan.
  - Loading, error, no workspace and nothing planned are separate states.
- Follow semantic status tokens, not incidental mockup colors. Do not imply implemented features or live data.

## 11. Voice, Trust & Accessibility

- Voice: direct, useful, confident, concise; use action verbs such as Create, Review, Schedule.
- Avoid unsupported claims, artificial urgency, anthropomorphic AI language, and unsourced metrics.
- AI outputs must expose provenance where available, status, editing, preview, and approval controls.
- External actions require appropriate permissions and workflow policies; confirm irreversible actions and maintain audit logs.
  - Example confirmation: "Publish now? This post goes live on Instagram immediately and can't be unpublished from SocialithOS. The action is saved in the audit log." — `Cancel` / `Publish now`.
- Distinguish Draft, In review, Scheduled, Published, and Failed.
- Target WCAG 2.2 AA: normal text >=4.5:1; large text and applicable non-text controls >=3:1.
- Support keyboard navigation, visible focus, semantic landmarks, accessible names, screen readers, and 200% zoom.
- Localize dates, times, and numbers; test contrast in both themes and all relevant states.

## 12. Implementation Contract

- Proposed stack: React/Next.js, Tailwind CSS, shadcn/ui, Lucide, accessible chart library.
- Follow the existing repository architecture if it differs; do not change dependencies without approval.
- Centralize tokens in `globals.css` or `tokens.css`: `:root` for light, `[data-theme="dark"]` for dark.
- Default the demo to dark; respect explicit user theme preferences.
- Token hierarchy: primitive -> semantic -> component; avoid arbitrary feature-level values.
- Suggested paths: `components/ui/`, `components/layout/`, `components/patterns/`.
- Reuse shared components; do not introduce new visual tokens without updating this guide.
- Treat this file as the visual source of truth; resolve conflicts in favor of accessibility and approved requirements.

### 12.1 Reference tokens

```css
:root {
  --bg: #F7F8FC;
  --surface: #FFFFFF;
  --surface-raised: #F0F2F7;
  --border: #DCE0EA;
  --border-control: #778196;
  --text: #151926;
  --text-secondary: #515C72;
  --text-muted: #626D83;
  --primary: #6541CF;
  --primary-hover: #5432B9;
  --on-primary: #FFFFFF;
  --primary-soft: #EEE8FF;
  --focus: #6541CF;
  --success: #087A55;
  --warning: #875800;
  --danger: #B42340;
  --info: #215DB0;
  --shadow-overlay: 0 8px 24px #15192612;

  --radius-input: 6px;
  --radius-button: 8px;
  --radius-card: 12px;
  --radius-dialog: 16px;

  --font-sans: Geist, Inter, system-ui, sans-serif;
  --font-mono: "Geist Mono", ui-monospace, monospace;

  --ease: cubic-bezier(.2, .8, .2, 1);
  --duration-fast: 150ms;
  --duration-panel: 220ms;
}

[data-theme="dark"] {
  --bg: #0B0D12;
  --surface: #11151D;
  --surface-raised: #181D28;
  --border: #2A3040;
  --border-control: #626D83;
  --text: #F1F3FA;
  --text-secondary: #A2ABBF;
  --text-muted: #818CA3;
  --primary: #A78BFA;
  --primary-hover: #B9A5FF;
  --on-primary: #151027;
  --primary-soft: #29213F;
  --focus: #C4B5FD;
  --success: #49D6A5;
  --warning: #F4C66A;
  --danger: #FF8496;
  --info: #79B8FF;
  --shadow-overlay: 0 12px 32px #00000040;
}

@media (prefers-reduced-motion: reduce) {
  :root { --duration-fast: 0ms; --duration-panel: 0ms; }
}
```

## 13. Open Decisions

- Approve the symbol concept, then commission originality checks, optical correction, and final vector artwork.
- Approve or reject the Hero type style (56 / 60).
- Approve the Indigo value `#6366F1` for the marketing gradient.
- Run full light-mode QA on every component and state.
- Confirm trademark clearance for the name.

## Changelog

- **0.3** — Symbol construction and reference SVG; lockup, clear space, variants, and don'ts made measurable; status mapping, badge tints, chart series order, and verified contrast table; Hero style (proposed); icon mapping; detailed component states; Overview copy and AI action center items; reference `tokens.css`; open decisions. Per-module colors explicitly excluded.
- **0.2** — Calm Intelligence direction, semantic tokens, typography, layout, components, information architecture, reference screen.