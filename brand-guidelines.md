# SocialithOS — Brand & UI Guidelines

> Version 0.2 | Draft | Creative direction pending approval.  
> Scope: brand identity, web application, design system, and AI-assisted development.

## 1. Brand Foundation

- Name: **SocialithOS** (provisional until trademark clearance).
- Category: AI-powered social media operating system.
- Positioning: one workspace unifying research, strategy, content production, publishing, analytics, and community automation.
- Mission: eliminate operational fragmentation across the social content lifecycle.
- Brand promise: **From insight to impact, in one system.**
- Tagline: Your social operating system.
- Personality: intelligent, precise, modular, confident, calm.
- Audience: professional creators, social media managers, marketing teams, and agencies (hypothesis).
- Principle: AI accelerates work; humans retain visibility and control.

## 2. Art Direction — Calm Intelligence

- Premium, dark-first, professional technology aesthetic with full light-mode support.
- Use matte surfaces, subtle borders, tonal depth, generous spacing, and clear hierarchy.
- Use Iris violet for brand identity and primary actions; teal for data and contextual states.
- Avoid excessive gradients, neon, glow, glassmorphism, robotic imagery, and oversized rounding.
- Iris-to-indigo gradients are permitted only in marketing assets or the brand symbol.
- Keep the application shell neutral; let social content provide visual richness.
- Graphic motif: interconnected modules and paths converging into a central hub.

## 3. Logo System

- Wordmark: `SocialithOS`; preserve exact casing and do not separate OS.
- Symbol: three interconnected geometric modules surrounding a central negative-space hub.
- Wordmark typography: Geist Semibold, initial tracking -0.035em.
- Horizontal lockup: symbol left, wordmark right, gap 0.4 times symbol height.
- Minimum clear space: 0.5 times symbol height on every side.
- Minimum digital size: symbol 16px; full lockup 120px; favicon uses symbol only.
- Variants: light/dark monochrome and Iris symbol with neutral wordmark.
- Do not distort, recolor arbitrarily, add shadows, or alter casing.
- Logo remains a concept; validate originality, optical balance, and vector artwork before release.

## 4. Color Tokens

Use semantic tokens instead of hardcoded colors in components. Dark is the initial demo theme.


| CSS token          | Dark      | Light     | Role                        |
| ------------------ | --------- | --------- | --------------------------- |
| `--bg`             | `#0B0D12` | `#F7F8FC` | Canvas                      |
| `--surface`        | `#11151D` | `#FFFFFF` | Cards, sidebar              |
| `--surface-raised` | `#181D28` | `#F0F2F7` | Menus, hover                |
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
| `--success`        | `#49D6A5` | `#087A55` | Success, growth             |
| `--warning`        | `#F4C66A` | `#875800` | Attention, review           |
| `--danger`         | `#FF8496` | `#B42340` | Errors, destructive actions |
| `--info`           | `#79B8FF` | `#215DB0` | Information                 |


- Core brand colors: Iris `#A78BFA`, Ink `#0B0D12`, Porcelain `#F1F3FA`.
- Approximate distribution: 85% neutrals, 10% surface hierarchy, 5% accents.
- Chart series: primary, success, info, warning, danger; add labels or markers.
- Never use color alone to convey meaning. Use text and icons for statuses.
- Always use `--on-primary` for text on primary buttons.

## 5. Typography

- Primary: Geist; fallback `Geist, Inter, system-ui, sans-serif`.
- Technical: Geist Mono; fallback `Geist Mono, ui-monospace, monospace`.
- Reserve monospace for code, IDs, logs, and technical output.
- Self-host licensed WOFF2 assets; use `font-display: swap`.
- Use tabular numerals for KPIs and sentence case for interface copy.


| Style             | Size / line height (px) | Weight | Tracking |
| ----------------- | ----------------------- | ------ | -------- |
| Marketing display | 48 / 56                 | 650    | -0.04em  |
| Page title        | 28 / 36                 | 600    | -0.03em  |
| Section title     | 20 / 28                 | 600    | -0.02em  |
| Card title        | 16 / 24                 | 600    | -0.01em  |
| KPI               | 30 / 36                 | 600    | -0.03em  |
| Body              | 14 / 22                 | 400    | 0        |
| Label / button    | 13 / 20                 | 500    | 0        |
| Caption           | 12 / 18                 | 400    | 0        |


## 6. Layout & Responsive Design

- Spacing scale (px): 4, 8, 12, 16, 20, 24, 32, 40, 48, 64.
- Desktop reference: 1440 x 1000px; sidebar 240px; topbar 64px; content padding 32px; gap 20px.
- Dashboard: 12-column grid; four KPI cards (3 columns each), chart (8), AI queue (4), calendar (12).
- Radius: inputs/badges 6px; buttons 8px; cards 12px; dialogs 16px.
- Use 1px borders; reserve shadows for overlays.
- Overlay shadows: dark `0 12px 32px #00000040`; light `0 8px 24px #15192612`.
- Desktop >=1200px: full shell; tablet 768–1199px: navigation rail and two-column grid.
- Mobile &lt;768px: navigation drawer, single-column cards, simplified topbar.
- Keep desktop navigation stable; main content scrolls independently.
- Avoid page-level horizontal overflow at 320 CSS px; manage wide tables locally.

## 7. Iconography & Motion

- Use Lucide outline icons, stroke 1.75–2px; navigation 20px, inline 16px.
- Use authorized platform logos; do not redraw social network trademarks as generic icons.
- Transitions: 120–180ms; panels: 200–240ms; easing `cubic-bezier(.2,.8,.2,1)`.
- Respect `prefers-reduced-motion`; avoid continuous decorative animation.

## 8. Components & States


| Component        | Specification                                                              |
| ---------------- | -------------------------------------------------------------------------- |
| Primary button   | Primary fill, on-primary text, 40px height, 16px horizontal padding        |
| Secondary button | Neutral surface, functional border, 40px height                            |
| Ghost button     | Transparent, raised hover surface, accessible name                         |
| Input / select   | 40px height, persistent label, functional border, explicit errors          |
| Card             | Surface, decorative border, 12px radius, 20px padding                      |
| Navigation       | Icon + label, 36–40px row, primary-soft active state, `aria-current`       |
| Table            | 48px rows, 12px headers, right-aligned numeric values                      |
| Badge            | Subtle semantic background, explicit status label                          |
| Chart            | Subtle grid, labeled axes and units, tooltip, accessible table alternative |
| Dialog / drawer  | Title, context, confirm/cancel, focus management                           |


- Prefer one dominant CTA per section.
- Implement applicable default, hover, focus-visible, active, disabled, loading, empty, error, and success states.
- Focus ring: 2px width and 2px offset; aim for 44px touch targets.
- Use skeletons for loading, actionable empty states, and recoverable error messages.

## 9. Information Architecture

- Overview: global status, priority actions, and performance.
- Research: trends, competitors, audiences, and insights.
- Strategy: goals, content pillars, campaigns, and briefs.
- Content Studio: ideation, assets, editing, reviews, and approvals.
- Publishing: calendar, scheduling, queues, and distribution status.
- Analytics: KPIs, breakdowns, reports, and feedback loops.
- Community: inbox, sentiment, assisted replies, and moderation.
- Automation: cross-module workflows, triggers, execution history, and logs.
- Settings: workspaces, members, roles, integrations, and preferences.

## 10. Reference Screen — Overview

- Desktop dark mode; English interface; use the existing Overview mockup as visual inspiration, not a pixel-perfect specification.
- Sidebar: brand, workspace switcher, Overview, seven operational modules, Settings.
- Topbar: `Workspace / Overview`, global search, notifications, avatar.
- Header: `Overview`, `Your social operations, at a glance.`, date filter, `Create content` CTA.
- KPIs: Total reach 128.4K (+12.8%); Engagement rate 4.82% (+0.6 pp); Published posts 48 (+8); New followers 2,340 (+9.1%).
- Performance chart: Iris reach and teal engagement; label separate scales or provide a metric toggle.
- AI action center: review 3 drafts, explore 2 trends, approve 5 suggested replies.
- Upcoming content: platform, title, schedule, status, and `Open calendar` link.
- Status examples: Scheduled, In review, Draft. Follow semantic status tokens, not incidental mockup colors.
- All sample metrics and content are synthetic; do not imply implemented features or live data.

## 11. Voice, Trust & Accessibility

- Voice: direct, useful, confident, concise; use action verbs such as Create, Review, Schedule.
- Avoid unsupported claims, artificial urgency, anthropomorphic AI language, and unsourced metrics.
- AI outputs must expose provenance where available, status, editing, preview, and approval controls.
- External actions require appropriate permissions and workflow policies; confirm irreversible actions and maintain audit logs.
- Distinguish Draft, In review, Scheduled, Published, and Failed.
- Target WCAG 2.2 AA: normal text >=4.5:1; large text and applicable non-text controls >=3:1.
- Support keyboard navigation, visible focus, semantic landmarks, accessible names, screen readers, and 200% zoom.
- Localize dates, times, and numbers; test contrast in both themes and all relevant states.

## 12. Implementation Contract

- Proposed stack: React/Next.js, Tailwind CSS, shadcn/ui, Lucide, accessible chart library.
- Follow the existing repository architecture if it differs; do not change dependencies without approval.
- Centralize tokens in `globals.css` or `tokens.css`: `:root` for light, `[data-theme="dark"]` for dark.
- Default the demo to dark; respect explicit user theme preferences.
- Token hierarchy: primitive -&gt; semantic -&gt; component; avoid arbitrary feature-level values.
- Suggested paths: `components/ui/`, `components/layout/`, `components/patterns/`.
- Reuse shared components; do not introduce new visual tokens without updating this guide.
- Treat this file as the visual source of truth; resolve conflicts in favor of accessibility and approved requirements.