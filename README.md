<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/design/logo/svg/socialithos-lockup-on-dark.svg">
  <img src="docs/design/logo/svg/socialithos-lockup-on-light.svg" alt="SocialithOS" width="360">
</picture>

### Your social operating system

**Bring your own AI. Own your data. Grow smarter.**

[Why SocialithOS](#why-socialithos) · [What it can become](#what-it-can-become) · [Status](#status) · [Getting started](#getting-started) · [Design system](docs/design/brand-guidelines.md)

</div>

SocialithOS is an open-source, local-first desktop app for running social media accounts, starting with Instagram. Research, strategy, content production, publishing, analytics and community work happen in one workspace on your own machine. The AI is whichever one you already use, and nothing goes public until a person approves it.

> [!IMPORTANT]
> SocialithOS is at an early stage. Today the repository contains the desktop shell and the Overview screen, running on synthetic sample data. There are no account connections, AI features or publishing yet. The rest of this page describes where the project is headed, and the [Status](#status) section separates the two.

![SocialithOS Overview screen in dark mode, showing KPIs, a performance chart, the AI action center and upcoming content, all labeled as sample data](docs/images/overview-dark.png)

## Why SocialithOS

Running social accounts seriously means stitching together a trend tool, a notes app, an editor, a scheduler, an analytics dashboard and an inbox. Context gets lost between tools, AI assistants sit outside the workflow, and nobody can say which decision actually moved the numbers.

SocialithOS approaches this in three ways:

- **One lifecycle, one interface.** Seven modules are designed around shared data and one interface logic, from the first idea to the measured result.
- **Your AI, not ours.** You connect the assistant you already pay for, and over time API keys and local models as well. SocialithOS orchestrates it; it doesn't resell it.
- **A loop that learns.** Results feed back into the next draft as stored evidence and lessons, not as guesses.

The project is built by using it. It is dogfooded on two owned Instagram profiles from the start, with manual publishing until the integration is ready, and their real results, including failures, will be published as case studies.

## What it can become

### Seven modules, one system

| Module | What it is for |
| --- | --- |
| **Research** | Trends, competitors, audiences and insights from authorized sources, with outlier scoring to find what is worth learning from |
| **Strategy** | Goals, content pillars, campaigns and briefs, backed by brand memory |
| **Content Studio** | Ideation, original Reel and carousel templates, assets, versioning, review and approval |
| **Publishing** | Calendar, scheduling, queues and delivery through the official Meta APIs, with retries and logs |
| **Analytics** | Snapshots at 24 hours, 72 hours and 7 days, breakdowns and reports that keep actual, estimated and missing data distinct |
| **Community** | Inbox, sentiment and suggested replies that a person approves before they are sent |
| **Automation** | Workflows across modules, with triggers, run history, audit logs and handoff to a person |

### The closed loop

The MVP is defined by one complete cycle, run on two accounts:

```text
research → draft → render → approve → publish → measure → next draft
```

Each pass stores what was observed, the hypothesis, the evidence and the lesson. The next drafts start from that history instead of from a blank page.

### AI-native, not AI-locked

- **Bring your own AI**, in planned order:
  1. Codex and Claude Code sessions embedded in the app, through their official CLIs;
  2. your own API keys;
  3. local models through Ollama or LM Studio.
- **MCP-native.** Every application capability is planned as a typed MCP tool. The UI, external agents and automated workflows call the same application services, within the same permissions.
- **Agents propose, people approve.** An agent cannot approve its own sensitive action, and editing approved content invalidates the approval.

### Local-first, cloud optional

Workspaces, assets and history live on your machine, with credentials in the OS keychain. A cloud edition is planned later for always-on scheduling, sync and team features, while the local edition remains the core of the project.

## Principles

These are product commitments, not features to unlock later:

- **Your data stays yours.** Storage is local by default, accounts live in isolated workspaces, and cloud use is optional.
- **Human approval for anything public.** Publishing and messaging require an approval that the application enforces.
- **Honest numbers.** Metrics, costs and growth are never fabricated. Missing data is not zero, and comparisons between organic posts are not presented as A/B tests.
- **Official channels only.** Only official APIs and supported authentication are used. There is no scraping, fake engagement, follow/unfollow bots or spam, and subscription tokens are never extracted.
- **Original content.** The goal is to create content, not to automate reposting.

## Status

What works today:

- [x] Desktop app shell with a 240px sidebar, an icon rail below 1200px, and a topbar
- [x] Overview screen with KPIs, a dual-axis performance chart with a table view, the AI action center and upcoming content, all on synthetic data
- [x] Dark theme by default plus a light theme, and the interface in English and Italian
- [x] Design tokens taken from the brand guidelines, with an automated WCAG contrast test
- [x] Renderer sandboxed, with context isolation, no Node integration, a restrictive Content Security Policy, and navigation and new windows blocked

Planned milestones (provisional):

| Milestone | Unlocks |
| --- | --- |
| Discovery & architecture | Validated scope, technical spikes, Meta permissions, name clearance |
| Local-first foundation *(in progress)* | Persistent multi-account desktop app with storage, keychain, CI and backups |
| AI & MCP integration | Embedded AI sessions, MCP tools, permissions and an audit trail |
| Content factory | Research, skills registry, original templates, rendering and approval |
| Instagram publishing | Official OAuth, scheduling, retries; first approved post published |
| Analytics & automation | Insights, the learning loop and compliant comment and DM workflows |
| Open-source launch | Windows and macOS installers, documentation and case studies |
| SaaS & monetization | Hosted edition, sync and a paid pilot, validated with real demand first |

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org) 22.12 or later
- [pnpm](https://pnpm.io) 12: `npm install -g pnpm@12.29.0`

### Run the app

```bash
git clone https://github.com/yintong-zhou/socialith-os.git
cd socialith-os
pnpm install
pnpm dev
```

> [!NOTE]
> On the first `pnpm dev`, Electron downloads its runtime binary, so the first launch takes longer than the next ones.

### Connect an MCP client (optional)

The app can run a local MCP server, so that Claude Code or Codex can read one workspace and write drafts in it. The server is off by default and is turned on with environment variables. [docs/MCP_SPEC.md](docs/MCP_SPEC.md) explains the setup and lists the tools.

### Scripts

Run them from the repository root. The dev command starts the desktop package directly to avoid a Turbo startup crash observed in Windows terminals; the other workspace checks run through Turborepo.

| Command | What it does |
| --- | --- |
| `pnpm dev` | Starts the desktop app with hot reload |
| `pnpm build` | Builds the main process and the renderer into `apps/desktop/out` |
| `pnpm lint` | Runs ESLint |
| `pnpm typecheck` | Runs TypeScript in strict mode on the main process and the renderer |
| `pnpm test` | Runs Vitest, including the design token contrast test |
| `pnpm package` | Builds the unsigned Windows installer into `apps/desktop/dist`, with the Electron fuses set |
| `pnpm check:package` | Windows only: checks the fuses and tamper protection of the packaged app. Run `pnpm package` first, and close the app before |

## Project structure

```text
apps/desktop/          Electron app: main process and React renderer
  src/main/            Window creation, security settings and local storage (src/main/storage)
  src/main/services/   Application services, starting with drafts (used by MCP)
  src/main/mcp/        Local MCP server, off by default (docs/MCP_SPEC.md)
  drizzle/             Generated SQLite migrations (docs/DATABASE.md)
  src/renderer/src/    UI: components, features, i18n, design tokens
docs/design/           Brand guidelines, logo kit and reference mockups
directives/            Operational SOPs for agents
execution/             Deterministic utility scripts
packages/              Shared domain packages, created as the need arises
```

## Design

The interface follows the **Calm Intelligence** direction: matte surfaces, Iris violet for actions, generous space and AI that works in the open. The [brand guidelines](docs/design/brand-guidelines.md) are the visual source of truth, covering tokens, typography, components, accessibility and voice. The [logo kit](docs/design/logo/README.md) explains which asset to use where.

> [!NOTE]
> "SocialithOS" is a working name, pending trademark clearance. The logo is a concept that still needs final validation.

## Built with

[Electron](https://www.electronjs.org) · [electron-vite](https://electron-vite.org) · [React](https://react.dev) · [TypeScript](https://www.typescriptlang.org) · [Tailwind CSS](https://tailwindcss.com) · [Bklit UI](https://bklit.com) · [Motion](https://motion.dev) · [Lucide](https://lucide.dev) · [Geist](https://vercel.com/font) · [Vitest](https://vitest.dev) · [Turborepo](https://turborepo.com) · [pnpm](https://pnpm.io)

## License

Copyright (C) 2026 Yintong Zhou. SocialithOS is free software under the [GNU Affero General Public License v3.0 only](LICENSE). Contributions are accepted under the Contributor License Agreement in [CONTRIBUTING.md](CONTRIBUTING.md). [docs/LICENSING.md](docs/LICENSING.md) explains the choice and lists the licenses of the shipped dependencies.
