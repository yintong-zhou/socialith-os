# Competitor repository benchmark

- **Status:** Accepted (YIN-22). The owner approved the reuse rules in section 5 on 2026-12-20.
- **Date:** 2026-12-20
- **Related:** YIN-40 (license and dependency audit, blocked by this issue). [SKILL_SPEC.md](SKILL_SPEC.md) section 5 already audits `instagram-agent-skill` and Orca, so they are not repeated here.

## 1. Method

- **Candidates.** Found with web search and GitHub search on 2026-12-20, then cut to projects that are maintained, licensed and relevant to Instagram, MCP or agent-driven content.
- **Sources.** The README and the manifest files (`package.json`, `composer.json`, `pyproject.toml`, `go.mod`, LICENSE, NOTICE) of each repository, read through the GitHub API at the commits listed in section 6. For pendpost, also the `approve_post` and `plan_create_post` tool definitions in `lib/mcp.mjs`.
- **Not done.** No repository was cloned, installed or run. Every cell describes what the project documents, not behaviour we observed. "Not verified" means the sources read do not say.
- **Activity.** Stars and last push are from the GitHub API on 2026-12-20. Stars indicate attention, not quality.

## 2. Comparison matrix

### 2.1 Schedulers (server applications)

| | Postiz | Postmill | Mixpost Lite | TryPost | OpenPost | BrightBean Studio |
| --- | --- | --- | --- | --- | --- | --- |
| Repository | [gitroomhq/postiz-app](https://github.com/gitroomhq/postiz-app) | [postmill-ai/postmill-app](https://github.com/postmill-ai/postmill-app) | [inovector/mixpost](https://github.com/inovector/mixpost) | [trypostit/trypost](https://github.com/trypostit/trypost) | [getopenpost/openpost](https://github.com/getopenpost/openpost) | [brightbeanxyz/brightbean-studio](https://github.com/brightbeanxyz/brightbean-studio) |
| License | AGPL-3.0, with contributor license agreements (CCLA, ICLA) | AGPL-3.0, fork of Postiz | AGPL-3.0-or-later. Versions 2.x and earlier were MIT. Pro and Enterprise are commercial. | AGPL-3.0 | AGPL-3.0-only | AGPL-3.0 |
| Stars, last push | 44.2k, 2026-12-18 | 378, 2026-12-20 | 4.0k, 2026-12-18 | 1.7k, 2026-12-20 | 1.2k, 2026-12-20 | 2.7k, 2026-12-20 |
| Stack | Next.js, NestJS, Temporal, Redis | Postiz base, Node SDK | Laravel (PHP 8.3), Vue | Laravel 13, Inertia, Vue, `laravel/mcp` | Go backend; web, mobile and CLI apps | Django 5, one worker process |
| Storage | Prisma with PostgreSQL | PostgreSQL, Redis | Server database (engine not verified) | Not verified; uses Redis | PostgreSQL | PostgreSQL; SQLite for local development |
| Deployment | Self-hosted server or Postiz Cloud | Self-hosted server | Self-hosted server (Docker) or Mixpost Cloud | Self-hosted server or TryPost Cloud | Self-hosted server or hosted | Self-hosted server, Railway, Render |
| Instagram | Yes. The README says the hosted service uses official OAuth flows and does not scrape. | Not verified | **Not in Lite.** Pro only. | Yes, with insights | Yes | Yes, through Facebook Login and Instagram Login, including DMs |
| MCP | Hosted MCP server and an agent CLI ([postiz-agent](https://github.com/gitroomhq/postiz-agent), AGPL-3.0) | Yes | Pro only | Yes, 80+ tools | Yes, plus API, SDK, CLI and n8n | Yes, plus REST, with rate caps and an audit log |
| Human approval | Not verified | Approve or reject drafts | Pro only | Team approvals. The README says agents follow "the same approvals". Whether an agent can approve was not verified. | Per-workspace approvals | Configurable stages and a client portal for approval |
| Analytics | Yes | Yes, plus best time to post | Basic in Lite | Followers, reach and engagement per channel and post | Growth and post comparison | Per-post and per-channel metrics, 7/30/90-day trends |
| AI | Your own OpenAI (and other) API keys when self-hosted; quotas in Cloud | Your own keys for 31 providers | Pro only | Built-in AI assistant (provider not verified) | AI writing; self-hosted setup (provider not verified) | Not verified |

### 2.2 Local-first and agent-native tools

| | pendpost | open-carrusel |
| --- | --- | --- |
| Repository | [pendpost/pendpost](https://github.com/pendpost/pendpost) | [soyenriquerocha/open-carrusel](https://github.com/soyenriquerocha/open-carrusel), redirected from `Hainrixz/open-carrusel` |
| License | MIT, copyright 2026 Nomadik GmbH | MIT, plus a NOTICE that asks for visible credit to the author and contains invisible zero-width characters (a watermark) |
| Stars, last push | 40, 2026-12-13. The README says it is early and maintained part-time. | 549, 2026-12-10 |
| Stack | One Node 22 process with no runtime dependencies. REST, MCP (stdio and streamable HTTP, 141 tools, 17 in the `core` toolset) and a React dashboard. One publish script per platform, run as a subprocess. | Next.js app; Puppeteer exports PNG slides |
| Storage | Local JSON files. Platform credentials in a `.env` file in the workspace folder. | Local JSON files with atomic writes |
| Deployment | `npx`, Docker, Claude Desktop bundle; binds to `127.0.0.1`. An optional paid 24/7 cloud service publishes while the computer is off. | Local; needs the Claude Code CLI for the chat |
| Instagram | Yes, through a Meta app (system user or long-lived Page token) | Carousel design and export only; no publishing |
| MCP | Yes. Each MCP tool also exists in the dashboard, and a test checks it. | No; the app shells out to the `claude` CLI |
| Human approval | Every post is `draft`, `approved` or `rejected`, and publishing fails closed. `approve_post` is an MCP tool that refuses approval by the actor who created the post. The actor is a free-text argument from the caller, for example `agent:claude`, and the actor `owner` is exempt. The owner can also turn on auto-approve. | Not applicable |
| Analytics | Read-only insights per platform | None |
| AI | Whatever MCP client the user connects; no embedded agent | Claude Code with the user's own sign-in |
| Notable | A Meta error 368 (action block) halts the Meta lane until a human resumes it. Captions pass a lint step with editable rules before publishing. | Same layout function for preview and export |

### 2.3 Instagram MCP servers

| | jlbadano/ig-mcp | adelaidasofia/instagram-mcp |
| --- | --- | --- |
| Repository | [jlbadano/ig-mcp](https://github.com/jlbadano/ig-mcp) | [adelaidasofia/instagram-mcp](https://github.com/adelaidasofia/instagram-mcp) |
| License | MIT | MIT |
| Stars, last push | 219, 2026-12-14 | 24, 2026-12-18 |
| Stack | Python, stdio MCP | Python MCP, 29 tools |
| Instagram | Official Graph API with Facebook Login or Instagram Login. Publishes feed posts, Reels, Stories and carousels. Insights, comments, hashtag search, business discovery, DMs, token exchange and refresh, publishing quota. | Official Graph API. Publishes images, videos, Reels, carousels and Stories, polls video containers, reports the publishing quota. Insights, comments, DMs after Meta App Review. |
| Accounts and secrets | One token from environment variables | Several accounts. Tokens in the macOS keychain, otherwise a `chmod 600` file. Tokens are scrubbed from every result and error. JSONL audit log. |
| Human approval | None documented; the publish tools post | None documented; the publish tools post |

## 3. Excluded

| Project | License | Why excluded |
| --- | --- | --- |
| [alsk1992/instagram-ai-agent](https://github.com/alsk1992/instagram-ai-agent) | MIT | Depends on `instagrapi`, an unofficial Instagram API client, and logs in with the account password. It posts, replies, follows back and sends DMs on autopilot. `AGENTS.md` forbids all of this. |
| Riona-AI-Agent | No license on the mirrors found | Search listings, not a README we read, describe it as automating posting, liking and commenting. No licensed upstream repository was found. |
| [SamurAIGPT/postiz-cheap](https://github.com/SamurAIGPT/postiz-cheap) | MIT | Despite the name, the README says it is not affiliated with Postiz. It connects accounts and publishes through MuAPI, a third-party aggregator, not through Meta directly. |

## 4. Gaps SocialithOS fills

These gaps come from the sources in section 1. A gap means the project does not document the capability, not that it lacks it.

- **Desktop, local-first.** The six schedulers are server applications with PostgreSQL, workers and Docker. Only pendpost and open-carrusel run locally, and neither ships a desktop application.
- **The user's own AI subscription, scoped to a workspace.** In the schedulers, "bring your own AI" means API keys (Postiz, Postmill) or an external MCP client (pendpost, TryPost, OpenPost, BrightBean). open-carrusel shells out to the user's signed-in `claude` CLI, but without tool grants or workspaces. None documents an integrated agent that runs on one workspace with tools granted per turn, as [ADR 0003](adr/0003-local-agent-integration.md) does with Codex.
- **An agent cannot approve its own action.** pendpost comes closest: `approve_post` refuses the actor who created the post. But that actor is a string the caller supplies, and `owner` is exempt, so the rule relies on the agent declaring itself honestly. The other projects with approvals do not document what an agent may do. SocialithOS asks the human in a window owned by the main process, which no agent can answer ([ARCHITECTURE.md](ARCHITECTURE.md) section 4).
- **Secrets.** pendpost and ig-mcp keep tokens in `.env` or environment variables. adelaidasofia uses a keychain on macOS only. `AGENTS.md` requires the OS keychain or approved secure storage on every platform.
- **Media hosting for Meta.** BrightBean's local storage mode serves uploads without authentication, because Meta must fetch them. SocialithOS uses an optional operator bucket with short-lived presigned URLs ([ADR 0004](adr/0004-publish-media-hosting.md)).
- **Learning from results.** All schedulers show analytics. None of the sources describes stored hypotheses, evidence and lessons, or separates actual, estimated and missing metrics.
- **Instagram-specific craft.** Postmill (a media suite with image, video and voice generation) and OpenPost (image and video editing) create general media. open-carrusel builds Instagram carousels but does not publish. None documents Instagram writing checks such as hook scores, beat sheets and caption checks, combined with rendering, approval and publishing, as SocialithOS does for one platform first.

**Closest competitor: pendpost.** It has the same pitch (local-first, MCP-native, human approval, MIT). Its differences from SocialithOS are a browser dashboard instead of a desktop app, no embedded agent, approval identity declared by the caller instead of confirmed in a window the main process owns, tokens in `.env`, and many platforms instead of Instagram depth. Postiz has by far the largest audience, and its open-source edition has no gated features.

## 5. Reuse rules (approved 2026-12-20)

YIN-40 chose AGPL-3.0-only on 2026-12-20 ([LICENSING.md](LICENSING.md)). Rule 1 still applies: AGPL code is now license-compatible, but reusing it needs approval, because the owner could not relicense it.

1. **AGPL projects** (Postiz, postiz-agent, Postmill, Mixpost, TryPost, OpenPost, BrightBean): no code and no assets, including the platform icons that OpenPost also took from Postiz. Ideas and public documentation only, for example their Meta app setup guides for YIN-32. Revisited after YIN-40: see [LICENSING.md](LICENSING.md) section 6.
2. **pendpost (MIT): reimplement the patterns, do not copy code.**
   - Meta error 368 circuit breaker that only a human can reset.
   - A smaller default MCP toolset to save agent context.
   - A test that each application capability has both a UI and an MCP surface.
   - Publishing quota shown before publishing.
   Our services are typed TypeScript with Zod, and pendpost's are untyped `.mjs` files, so porting saves little. Copying a file needs a file audit and its MIT notice, as in [SKILL_SPEC.md](SKILL_SPEC.md) section 6.
3. **Instagram MCP servers (MIT): reference only, no dependency.** They run in Python with their own token storage and publish without approval, which breaks the approval invariant. Use them as a checklist of Graph API features for milestone 05: container polling, publishing quota, token refresh, and Facebook Login versus Instagram Login. Also adopt the idea of scrubbing tokens from every tool result and error.
4. **open-carrusel: ideas only.** Its NOTICE adds attribution demands beyond MIT and contains a hidden watermark. Its Puppeteer export also conflicts with the rule that application renderers build slides (SKILL_SPEC section 5.1, YIN-48).
5. **Excluded projects** (section 3): no reuse.
6. **Already decided:** `instagram-agent-skill` (MIT) is pinned with restrictions, and its scripts are ported to TypeScript. Orca (MIT) is a design reference only. See [SKILL_SPEC.md](SKILL_SPEC.md) section 5.

## 6. Commits reviewed

| Repository | Commit |
| --- | --- |
| gitroomhq/postiz-app | `ed3eeb6df205` |
| gitroomhq/postiz-agent | `1a6b7c2525df` |
| postmill-ai/postmill-app | `28dbf3bccfe7` |
| inovector/mixpost | `41f3dcc4b7d6` |
| trypostit/trypost | `ffd2837e142c` |
| getopenpost/openpost | `b02c7269843c` |
| brightbeanxyz/brightbean-studio | `24eebade404d` |
| pendpost/pendpost | `9e3233dc5b28` |
| soyenriquerocha/open-carrusel | `ee3c13719b06` |
| jlbadano/ig-mcp | `a42585bc77bd` |
| adelaidasofia/instagram-mcp | `b0a38b395f69` |
| alsk1992/instagram-ai-agent | `9f14b224e796` |
| SamurAIGPT/postiz-cheap | `38b2f82b0d0b` |
