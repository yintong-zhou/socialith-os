<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/design/logo/svg/socialithos-lockup-on-dark.svg">
  <img src="docs/design/logo/svg/socialithos-lockup-on-light.svg" alt="SocialithOS" width="360">
</picture>

### Your social operating system

**Bring your own AI. Own your data. Grow smarter.**

[Why SocialithOS](#why-socialithos) · [What works today](#what-works-today) · [Getting started](#getting-started) · [Roadmap](#roadmap) · [Design system](docs/design/brand-guidelines.md)

</div>

SocialithOS is an open-source, local-first desktop app for running social media accounts, starting with Instagram. Research, strategy, content production, approval and results live in one workspace on your own machine. The AI is whichever one you already use, and nothing goes public until a person approves it.

> [!IMPORTANT]
> SocialithOS is at an early stage and runs from source. You can take a post from idea to approved package, but the app is not connected to Instagram yet: you publish by hand and type in the results. No social account is needed for any of it. [What works today](#what-works-today) lists what exists and what does not.

![The editorial plan in SocialithOS: a month calendar in dark mode with approved posts, posts in review and empty slots still to fill](docs/images/editorial-plan-dark.png)

<p align="center"><sub>The editorial plan of a demo workspace. All screenshots use made-up data.</sub></p>

## Why SocialithOS

Running social accounts seriously means stitching together a trend tool, a notes app, an editor, a scheduler, an analytics dashboard and an inbox. Context gets lost between tools, AI assistants sit outside the workflow, and nobody can say which decision actually moved the numbers.

SocialithOS approaches this in three ways:

- **One lifecycle, one interface.** Seven modules share the same data and the same interface logic, from the first idea to the measured result.
- **Your AI, not ours.** You use the subscription or API key you already pay for. SocialithOS orchestrates it; it doesn't resell it.
- **A loop that learns.** The goal is for results to feed the next draft as stored evidence and lessons, not as guesses.

The project is built by using it, on two Instagram profiles we own. Their real results, including failures, will be published as case studies.

## What works today

| Module | What you can do now | Still to come |
| --- | --- | --- |
| **Research** | Keep a backlog of ideas with their sources. Ask the AI for content ideas, for competitors in your niche, or to check a product name | Outlier scoring |
| **Strategy** | Write a niche brief with pillars and recurring formats, with AI proposals and a go/no-go decision that stays yours. Plan posts on a calendar, or let the AI propose a week or a month | Goals and campaigns |
| **Content Studio** | Write drafts with version history, a phone preview and checks on hooks, captions and wording. Generate text, scenes and slides with AI. Render original Reels and carousels, with an optional AI voice-over | More templates |
| **Publishing** | Review and approve an exact version, see every post by month or by status, and export the approved package or copy its caption to post by hand | Delivery through the official Meta APIs, scheduling, retries |
| **Analytics** | Record what you published and its numbers after 24 hours, 72 hours and 7 days. Overview shows medians per post, what needs you next and what is coming up | Insights from the Instagram API, reports, stored lessons |
| **Community** | Nothing yet: the page is a placeholder | Inbox and suggested replies that a person approves |
| **Automation** | Nothing yet: the page is a placeholder | Workflows with triggers, run history and handoff to a person |

Around the modules there are separate workspaces for each brand, an activity list that follows every AI run, a local log viewer, an optional app password, dark and light themes, and the interface in English and Italian.

![The Overview in SocialithOS: median engagement, reach and rates of five demo posts, each marked with its sample size and whether it is estimated, next to the list of next actions](docs/images/overview-dark.png)

Known gaps:

- Backup and restore are written and tested, but have no button yet.
- Development and tests run on Windows. macOS and Linux are untested.

### The closed loop

The MVP is defined by one complete cycle, run on two accounts:

```text
research → draft → render → approve → publish → measure → next draft
```

Today the publishing and measuring steps are manual. Storing hypotheses and lessons, and feeding them into the next draft, is still to be built.

## Principles

These are product commitments, not features to unlock later:

- **Your data stays yours.** Storage is local by default, workspaces are isolated from each other, and cloud use is optional.
- **Human approval for anything public.** The application enforces the approval. An agent cannot approve its own work, and editing approved content cancels the approval.
- **Honest numbers.** Metrics, costs and growth are never fabricated. Missing data is not zero, and comparisons between organic posts are not presented as A/B tests.
- **Official channels only.** Only official APIs and supported authentication are used. There is no scraping, fake engagement, follow/unfollow bots or spam, and subscription tokens are never extracted.
- **Original content.** The goal is to create content, not to automate reposting.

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

The app asks for a display name. Then create a workspace, because most pages need one. AI is optional. When run from source, it keeps its data in `%APPDATA%\SocialithOS Dev`, outside the repository.

### Connect your AI

Open **Settings › AI providers** and set up the ones you want:

| Provider | What you need | Used for |
| --- | --- | --- |
| **Codex** | The official CLI and a ChatGPT plan | Everything the AI does in the app, except the voice |
| **Claude Code** | The official CLI and a Claude plan | The same as Codex, except the two-author mode in Strategy |
| **OpenRouter** | Your API key. Paid by use | Text, scenes, plans, niche briefs and log advice. No web research and no images |
| **ElevenLabs** | Your API key. Paid by use | The voice-over of a Reel |

- Codex and Claude Code sign in once more inside the app, in a profile separate from your usual one.
- Before every paid run, a window shows what it is for, its price or an estimate, and waits for your answer. One run in Strategy can make several requests, and the window states the maximum.
- API keys are encrypted with the keychain of your operating system and never shown again.
- The AI only suggests. Nothing is saved, approved or published until you do it.

[docs/AGENT_RUNTIME.md](docs/AGENT_RUNTIME.md) describes what each feature sends to the AI. Local models are planned.

### Render Reels and carousels (optional)

Rendering runs on your machine. Both formats need a local Chromium:

```bash
pnpm --filter @socialith/desktop exec playwright install chromium --only-shell
```

Reels also need [FFmpeg](https://ffmpeg.org) with `libx264`. Give its full path to the app when you start it, for example in PowerShell:

```powershell
$env:SOCIALITH_RENDER_FFMPEG = 'C:\Tools\ffmpeg\bin\ffmpeg.exe'
pnpm dev
```

### Connect an MCP client (optional)

The app can run a local MCP server, so that Claude Code, Codex or another client can read one workspace, write drafts in it and read its results. It is off by default. Turn it on in **Settings › MCP access**, where you choose the tools each client gets. No tool can approve or publish. [docs/MCP_SPEC.md](docs/MCP_SPEC.md) explains the setup and lists the tools.

### Scripts

Run them from the repository root. The dev command starts the desktop package directly to avoid a Turbo startup crash observed in Windows terminals; the other workspace checks run through Turborepo.

| Command | What it does |
| --- | --- |
| `pnpm dev` | Starts the desktop app with hot reload |
| `pnpm build` | Builds the app into `apps/desktop/out` |
| `pnpm lint` | Runs ESLint |
| `pnpm typecheck` | Runs TypeScript in strict mode on the main process and the renderer |
| `pnpm test` | Runs Vitest. No test calls a real provider unless you opt in |
| `pnpm package` | Builds the unsigned Windows installer into `apps/desktop/dist`, with the Electron fuses set. Claude Code runs are off in it by default |
| `pnpm check:package` | Windows only: checks the fuses and tamper protection of the packaged app. Run `pnpm package` first, and close the app before |

## Project structure

```text
apps/desktop/          The Electron app
  src/main/            Main process: IPC, windows and security settings
    services/          Application services, shared by the UI and MCP
    agents/            Codex, Claude Code, OpenRouter and ElevenLabs adapters
    mcp/               Local MCP server, off by default
    rendering/         Reel and carousel templates and rendering
    storage/           SQLite database, assets, backup
  src/preload/         The only bridge between the renderer and the main process
  src/renderer/src/    React UI: features, components, i18n, design tokens
  src/shared/          Types, schemas and rules used on both sides
  drizzle/             Generated SQLite migrations
docs/                  Specifications, decisions (docs/adr) and brand guidelines
skills/                Audited third-party agent skills, pinned by hash
```

Good places to start: [architecture](docs/ARCHITECTURE.md), [threat model](docs/SECURITY.md), [database](docs/DATABASE.md) and the [decision records](docs/adr/).

## Roadmap

The order is provisional.

| Milestone | Unlocks | State |
| --- | --- | --- |
| Discovery & architecture | Validated scope, technical spikes, Meta permissions, name clearance | In progress |
| Local-first foundation | Persistent desktop app with storage, keychain and CI | Done |
| AI & MCP integration | AI runs in the app, MCP tools, permissions and an audit trail | Done |
| Content factory | Research, skills registry, original templates, rendering and approval | In progress |
| Instagram publishing | Official sign-in, scheduling, retries; first approved post published | Not started |
| Analytics & automation | Insights, the learning loop and compliant comment and DM workflows | Started, with manual metrics |
| Open-source launch | Windows and macOS installers, documentation and case studies | In progress |
| SaaS & monetization | Hosted edition, sync and a paid pilot, validated with real demand first. The local edition stays the core | Not started |

## Design

The interface follows the **Calm Intelligence** direction: matte surfaces, Iris violet for actions, generous space and AI that works in the open. The [brand guidelines](docs/design/brand-guidelines.md) are the visual source of truth, covering tokens, typography, components, accessibility and voice. The [logo kit](docs/design/logo/README.md) explains which asset to use where.

> [!NOTE]
> "SocialithOS" is a working name, pending trademark clearance. The logo is a concept that still needs final validation.

## Built with

[Electron](https://www.electronjs.org) · [electron-vite](https://electron-vite.org) · [React](https://react.dev) · [TypeScript](https://www.typescriptlang.org) · [Tailwind CSS](https://tailwindcss.com) · [SQLite](https://sqlite.org) · [Drizzle ORM](https://orm.drizzle.team) · [Zod](https://zod.dev) · [Model Context Protocol](https://modelcontextprotocol.io) · [Playwright](https://playwright.dev) · [Bklit UI](https://bklit.com) · [Motion](https://motion.dev) · [anime.js](https://animejs.com) · [Lucide](https://lucide.dev) · [Geist](https://vercel.com/font) · [Vitest](https://vitest.dev) · [Turborepo](https://turborepo.com) · [pnpm](https://pnpm.io)

## License

Copyright (C) 2026 Yintong Zhou. SocialithOS is free software under the [GNU Affero General Public License v3.0 only](LICENSE). Contributions are accepted under the Contributor License Agreement in [CONTRIBUTING.md](CONTRIBUTING.md). [docs/LICENSING.md](docs/LICENSING.md) explains the choice and lists the licenses of the shipped dependencies.
