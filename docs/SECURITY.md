# SocialithOS: Threat Model

- **Status:** Draft for review (YIN-19)
- **Date:** 2026-12-18
- **Inputs:** [ARCHITECTURE.md](ARCHITECTURE.md) (trust boundaries B1 to B8), [ADR 0001](adr/0001-electron-desktop-shell.md), [ADR 0002](adr/0002-mcp-transport.md), [MCP_SPEC.md](MCP_SPEC.md), `AGENTS.md` (security and data rules).

## 1. Method and status vocabulary

Threats are listed per trust boundary using the STRIDE categories: **S**poofing, **T**ampering, **R**epudiation, **I**nformation disclosure, **D**enial of service, **E**levation of privilege.

Every mitigation has one of three states. Nothing is called mitigated unless the code exists.

| Status | Meaning |
| --- | --- |
| **Implemented** | The code exists today. The file is named. |
| **Planned** | Not built. The issue that owns it is named. |
| **Accepted risk** | Not mitigated by design. The reason is written down. |

## 2. What we protect

1. **Credentials and tokens** for social accounts and AI providers.
2. **Workspace data**: drafts, assets, metrics, history. User data stays local and private.
3. **Approval integrity**: nothing public happens without a valid human approval.
4. **Account standing**: a wrong, duplicate or spammy publication harms a real account.
5. **Metric honesty**: results are never fabricated or silently zero.

## 3. Untrusted inputs

- Anything rendered in the renderer.
- Research content, comments and DMs from external sources, also when the operator types or pastes them, such as the opening line of a Reel.
- Output from AI models, including the web addresses in it, and what those sites answer.
- Tool calls from any MCP client.
- Third-party skills and their files.
- Other local processes and web pages able to reach the loopback interface.
- npm dependencies.
- Media files imported or generated for rendering.

## 4. Current baseline

What exists in `apps/desktop` today, verified in the code:

- **Implemented** (`src/main/index.ts`): `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`; new windows denied with `setWindowOpenHandler`; navigation away from the loaded page blocked in `will-navigate`.
- **Implemented** (`src/main/index.ts`): permission requests and permission checks are denied by default on both sessions, the app page and the confirmation window.
- **Implemented** (`src/main/confirm.ts`, `src/preload/confirm.ts`, `src/renderer/confirm.html`): a human confirmation is an app-styled modal window that main opens and owns ([ADR 0008](adr/0008-app-styled-confirmation-window.md)). It has its own in-memory partition, a preload with three calls and IPC handlers registered on that window alone, so the app page can neither read the request nor answer it. Closing it, a crash, a failed load or a second request while one is open refuse. `src/main/confirm.test.ts` covers these cases.
- **Implemented** (`src/main/index.ts`, `src/main/renderer-file.ts`): the production renderer is served from `app://renderer` instead of `file://`, so it has a real origin. The protocol handler only serves files inside the renderer build. `src/main/renderer-file.test.ts` covers encoded traversal (`%2f`, `%5c`), other hosts and malformed escapes.
- **Implemented** (`src/renderer/index.html`): Content Security Policy with `default-src 'self'`, `script-src 'self'` and `style-src 'self'`. Dev exception: in development only, `electron.vite.config.ts` adds `'unsafe-inline'` to `style-src`, because the Vite dev server injects CSS as `<style>` tags. The production build keeps the strict policy, and `src/renderer/csp.test.ts` fails if `'unsafe-inline'` returns.
- **Implemented** (CI and lockfile): `pnpm install --frozen-lockfile` runs in CI, and the lockfile passes pnpm's supply-chain policies.
- **Implemented** (`src/preload/index.ts`, `src/shared/ipc.ts`, `src/main/ipc.ts`): a sandboxed CommonJS preload exposes only `window.socialith`, with one named function per channel. Main accepts a call only from the top frame of `app://renderer`, or of the Vite dev server in development, and validates the arguments with a Zod tuple. The renderer gets back only a generic error message. `src/main/ipc.test.ts` covers the sender check, argument validation and error hiding. Section 6 lists the rules.
- **Implemented** (`electron-builder.yml`): `pnpm package` builds an unsigned Windows NSIS installer and flips the Electron fuses in the executable:
  - off: `RunAsNode`, `NODE_OPTIONS`, the `--inspect` arguments and the extra `file://` privileges;
  - on: embedded asar integrity, loading the app only from `app.asar`, and cookie encryption. Cookie encryption is one-way: turning it off later corrupts the cookie store.

  `pnpm check:package` (`scripts/check-package.mjs`, Windows, not in CI because it starts the app) verifies the packaged build:
  - the fuse wire in the executable matches `electron-builder.yml`;
  - `ELECTRON_RUN_AS_NODE` and `--inspect` are ignored, while the unfused dev binary honours both;
  - a flipped byte or a repacked `app.asar` stops the app from starting, while the untouched copy starts;
  - a loose `resources/app` folder is not loaded.

  `NODE_OPTIONS` is checked only in the fuse wire: packaged Electron apps already ignore `--require`, with or without the fuse. On 2026-12-18 every check passed, and a build without fuses failed all of them. The installer was also installed, started and uninstalled cleanly by hand.
- **Implemented** (`src/main/storage/`, [DATABASE.md](DATABASE.md)): local SQLite storage.
  - Every workspace table has a `workspace_id` foreign key, and asset files live under a separate folder per workspace. Ids are checked before they become path segments.
  - Restore verifies the whole backup before it replaces any data. It checks file hashes, paths, SQLite integrity, known migrations, foreign keys and a file for every asset row. Each check has a test in `src/main/storage/storage.test.ts`.
  - The same file covers workspace isolation (T12). Development uses its own data folder (`SocialithOS Dev`).
- **Implemented** (`src/main/mcp/server.ts`, `src/main/mcp/http.ts`, `src/main/services/drafts.ts`, [MCP_SPEC.md](MCP_SPEC.md)): a local MCP server over Streamable HTTP in the main process ([ADR 0002](adr/0002-mcp-transport.md)).
  - Off by default. Start it for one workspace in Settings or explicitly set `SOCIALITH_MCP_WORKSPACE` and `SOCIALITH_MCP_TOKEN` for environment startup.
  - It listens on `127.0.0.1` only. Each request must have a loopback `Host`, no `Origin` header, the path `/mcp`, the bearer token (compared in constant time) and a body of at most 1 MiB. The SDK limits tool argument elements before schema validation.
  - Tools read the workspace and its assets, and create, revise and archive drafts. No tool takes a workspace id. No tool approves, schedules, publishes or messages.
  - Errors other than safe service messages reach the client as `Request failed`. A startup error is logged and the app runs without MCP.
  - Composite foreign keys keep each draft, its versions and their assets in one workspace ([DATABASE.md](DATABASE.md) §4).
  - `src/main/mcp/mcp.test.ts` runs an in-process SDK client against the server.

## 5. Threats and mitigations

| ID | Boundary | STRIDE | Threat | Mitigation | Status | Owner |
| --- | --- | --- | --- | --- | --- | --- |
| T1 | B1 | E | Script injected in the renderer reaches Node or the filesystem. | Context isolation, no Node integration, sandbox, CSP without `'unsafe-inline'` in the production build. The Claude Code terminal copies the `<style>` elements xterm.js creates inside its own container into constructed stylesheets, which CSP does not govern. Only xterm creates elements there; PTY output is drawn as text and cannot create elements (ADR 0005). | Implemented | YIN-25, YIN-56 |
| T2 | B1 | T | The renderer navigates away or opens a window to hostile content. | Window opening denied, navigation blocked. External links go through `openExternal`, which accepts only https URLs without credentials (`externalUrl` in `src/main/ipc.ts`). | Implemented | YIN-25 |
| T3 | B1 | E | A page requests camera, notifications or other permissions and Electron approves by default. | Deny-by-default permission request and check handlers on the session. | Implemented | YIN-25 |
| T4 | B1 | T, E | The packaged Electron runtime is abused (`RunAsNode`, `NODE_OPTIONS`, inspect flags, a modified asar). | Electron fuses set at packaging (`electron-builder.yml`, section 4). Keep Electron on a supported major (ADR 0001). | Implemented | YIN-25 |
| T5 | B1 | E, T | The renderer calls a privileged operation, or sends malformed input. | One typed, allowlisted IPC channel per operation. Validate the sender and every message with Zod in main. See section 6. | Implemented | YIN-25 |
| T6 | B1, B3, B4 | I | A secret leaks to the renderer, logs, prompts or MCP responses. | Secrets live in the OS keychain and are read in main at the moment of use. MCP credentials are supplied through the startup environment or copied by main after confirmation. The listener keeps credential hashes in memory. Renderer and MCP responses contain no bearer credentials. The OpenRouter key is encrypted with Electron `safeStorage` in `openrouter-key.bin`; main refuses to save it without OS encryption (or with the Linux `basic_text` backend), receives it through a set-only channel, returns only whether it is configured, and keeps it out of errors and results (ADR 0006). The ElevenLabs key follows the same rules in `elevenlabs-key.bin` (ADR 0010). Only the code of a provider error is read, never its message. The local application log has no free-text field ([section 6](#local-application-log)). | MCP controls and OpenRouter key store implemented; other credential stores planned | YIN-32, YIN-16, YIN-24, YIN-26, YIN-28, YIN-60 |
| T7 | B4 | S, E, I | The loopback API or MCP server is reached by a web page (DNS rebinding, CSRF) or by another local process. | Transport chosen in ADR 0002: Streamable HTTP in main, off by default. Bound to 127.0.0.1. A non-loopback `Host` and any `Origin` header are refused (403). Only `/mcp` is served (404). A bearer token of at least 32 characters is required, compared in constant time (401). Bodies are capped at 1 MiB (413). Integrated sessions add a per-session token (YIN-27, YIN-46). The planned loopback API must apply the same checks. | Implemented | YIN-26 |
| T8 | B4, B5 | E, R | An agent approves its own action, or publishes without a valid approval. | The desktop approval handler requires a human confirmation in a window owned by main before recording the decision. The manual publication export checks the current approval. MCP exposes draft edits and has no approval, restore or publication action. An edit must name the version it replaces and is refused if a newer one exists. A package exported without an approval check has a `review-only-` folder name. Restoring an archived draft is an operator action in Publishing: it keeps the approval, because the content cannot change while archived, and every use of that approval checks its fingerprint again. Automated dispatch also requires a check for its actual target. | Implemented for manual package handoff; API dispatch planned | YIN-31, YIN-33, YIN-34 |
| T9 | B4, B5, B7 | E, T | Prompt injection through research content, comments, DMs or a skill steers an agent toward a public or destructive action. | MCP returns stored text as data. It requires a per-client grant for every operation and audits allowed and denied calls. The strongest existing write archives a draft. Public action approval is tracked in YIN-31. Content Studio generation quotes the draft, the niche brief, the planned slot and the linked idea as data, in a turn without workspace tools or web search. Images of the post are sent only when the operator ticks the option for that draft, as reduced copies without metadata. The renderer enforces that choice: main checks the workspace, type and size of each image but cannot verify the click. The prompt treats text inside them as data. Its validated answer only fills a panel. A plan proposal quotes the niche brief, the idea titles with their post type and the slots of the week or month in the same kind of turn. Main leaves out every slot outside the period, the brief or the ideas sent, and the operator adds the rest. Brand research quotes the entered name and description as data in a web-search turn without tools or a workspace; its validated answer is only displayed, and the decision is the operator's. Idea proposals quote the niche brief, the existing idea titles and up to 10 rows of a comparison of the same workspace as data in a web-search turn without tools; main drops rows that fail its checks, and the operator saves each idea. They can also quote up to 10 Reels that the operator collected and picked: the opening line and the figures, as data. Main reads them from the workspace by ID, and the account, the link and the followers stay in the app. | MCP and generation controls implemented | YIN-26, YIN-28, YIN-31, YIN-71, YIN-72, YIN-5, YIN-74, YIN-86, YIN-87 |
| T10 | B5 | E | A local AI CLI process runs with the OS user's privileges and may access resources outside the app. | The Codex adapter launches the native CLI over stdio with a dedicated Codex home, an environment allowlist and an ephemeral read-only thread. It checks the provider, authentication mode, disabled tools (image generation is one of them) and MCP configuration before submitting input. Only a turn made for it from Content Studio has the image tool on, with every other tool off and no MCP or web search ([ADR 0011](adr/0011-ai-images-with-codex.md)). Its result counts only as an image item, and is refused when Codex read a local file for it. The copies that Codex saves for that turn are removed. Codex models also get its built-in `exec` tool, which the protocol does not report. Checked on 2027-01-01 with CLI 0.180.0, four models and a fake local model server: it runs JavaScript without files, network or environment variables, the read-only sandbox refuses every `apply_patch` write, and it accepts no remote image address. A turn gets a workspace-scoped MCP listener only when the caller passes an operator-approved tool list, issued as a per-turn audited grant. A turn without a workspace (brand research) can never get one: main refuses the tool list before it starts a process. The desktop AI agents section (Settings) takes the executable from a native dialog in main and asks for confirmation in a window owned by main before a turn gets tools. Sign-in checks run only `login status` / `auth status` and pass the status and plan tier to the renderer, never the email or organization. **Sign in** opens the official login command in a separate PowerShell window, built in main from saved settings; its IPC accepts only the agent name. The Claude Code terminal hosts the unmodified interactive CLI in a PTY, spawned without a shell, with a dedicated `CLAUDE_CONFIG_DIR`, the same environment allowlist, `--restricted` (no command-running tools or WebFetch, file tools confined to a per-workspace folder), `--strict-mcp-config` and manual permission mode. It starts only after `auth status` reports a first-party subscription login. The renderer sends only keystrokes and resizes; tools need main's confirmation and get a session grant that closes with the process. App-driven Claude Code runs (ADR 0007) use the same profile, sign-in check and environment allowlist, take the prompt on stdin and get no MCP tools and no built-in tool, except `WebSearch` for competitor research, brand research and idea proposals. A run that reports another tool or an API key is stopped. Claude Code can also run as an external MCP client. See ADR 0003, ADR 0005 and ADR 0007. | **Accepted risk** | YIN-46, YIN-27, YIN-56 |
| T11 | B7 | T, E | A third-party skill carries malicious instructions or code. | `skills/registry.json` pins each source to a commit and every file to a SHA-256, with the license, script permissions and a per-skill verdict ([SKILL_SPEC.md](SKILL_SPEC.md)). A test verifies the vendored copy against the pin on every run. Third-party scripts never run. MCP requires an explicit grant for `get_skill_instructions`, checks the Markdown bytes against the pin on each read and excludes rejected entries and the ones the operator turned off. The verdict and restrictions accompany the Markdown as data. The application still controls tool access and approvals. | Audit, pinning, ported checks, MCP instruction reads and the operator's switch implemented | YIN-47, YIN-40, YIN-79 |
| T12 | B2, B4 | I | Data crosses between workspaces. | The MCP server binds its grants to one workspace chosen in main. Queries use that workspace ID. Tool inputs have no workspace ID field. Composite foreign keys keep drafts, versions and assets in one workspace. | Implemented for MCP and draft storage | YIN-24, YIN-26, YIN-28 |
| T13 | B6 | T, D | A retry or a replay publishes the same post twice. | Idempotency key per job. The external identifier is stored before the publish call. The status is checked before any retry. Bounded retries. The exact Meta publish flow is verified, not assumed, in YIN-32 and YIN-33. | Planned | YIN-33, YIN-34 |
| T14 | B6 | R | The app reports success that did not happen, or a metric is invented or shown as zero. | Publication needs a recorded confirmation and its source. Metrics carry source and quality. A missing value is not zero. | Implemented for manual publications and metrics: a record needs an approved version and a permalink, and the database refuses a missing value stored as a number. API metrics (`src/main/services/instagram-insights.ts`): implemented and tested with synthetic fixtures, not verified live and not started by the app yet. The account of the token must match the account of the post, a metric Meta leaves out is stored as missing, and a failed, malformed or empty answer writes nothing. API publishing: planned | YIN-33, YIN-35, YIN-49 |
| T15 | B2 | T | Approved content is changed between approval and publication. | The manual handoff checks the workspace, current review, revision fingerprint and verified asset bytes. It checks the current approval again immediately before moving the validated package to its final folder. The API publish job must apply an equivalent check for its actual target. | Implemented for manual package handoff; API dispatch planned | YIN-31, YIN-33, YIN-34 |
| T16 | B6, B3 | S, I | An OAuth token is stolen or used beyond its purpose. | Tokens in the keychain. Least-privilege scopes. The pilot proposes Instagram Login with an operator-owned app and a dashboard-issued 60-day token, refreshed without an app secret, so no secret ships in the binary ([INSTAGRAM_API.md](INSTAGRAM_API.md)). Scopes are confirmed by the test account runbook. The insights client gets the token as an argument and sends it only to `graph.instagram.com`. Meta documents it there only as a query parameter, so the client follows no redirect or `next` address and reduces every error to a code. | Planned: token store, scopes and refresh. Implemented: token handling in the insights client | YIN-32, YIN-33, YIN-35, YIN-62 |
| T17 | build | T | A compromised or malicious npm package. | Frozen lockfile in CI and pnpm supply-chain policies are in place. License audit and CycloneDX SBOM (`pnpm run sbom`) in [LICENSING.md](LICENSING.md). Vulnerability audit still to do. | Partly Implemented; vulnerability audit Planned | YIN-40, YIN-42 |
| T18 | B2 | I | Another local user or malware reads the database or assets on disk. | Real data is kept outside the repository. No encryption at rest is planned. | **Accepted risk** (**[TBD]** revisit) | YIN-24 |
| T19 | B2 | D, E | Malformed media attacks a decoder during import or rendering. | Content Studio checks file signatures and extensions on import. Rendering accepts workspace JPEG/PNG backgrounds after byte size, hash and header dimension checks. A sandboxed Playwright Chromium instance with networking and service workers blocked decodes the background and flattens it at output size. Images for AI generation are the exception to decoding in a sandbox: Electron's `nativeImage` decodes a workspace JPEG/PNG in the main process, after the same hash check, a 32 MiB file limit and a 64 megapixel limit read from the header. The local FFmpeg process reads only generated frames from the app's temporary directory. A Reel voice-over ([ADR 0010](adr/0010-reel-voice-over.md)) is the exception: FFmpeg decodes a recording that comes from a provider. Main checks its size (4 MiB) and MP3 signature before it saves the recording as a workspace asset, and again before the render, together with its hash. FFmpeg reads it as MP3 only, from local files only. A page can name a recording of its workspace but cannot pass one. Audio files cannot be imported, and recordings are not listed, attached or shown to MCP clients. An image made by Codex is checked like an import, before it is stored: 16 MiB, PNG or JPEG signature, and 24 megapixels read from the header. Storing it decodes nothing. If the operator later sends it to an AI, as the image to change or as an image of the post, `nativeImage` decodes it like any other workspace image. | Implemented for studio previews, text templates, JPEG/PNG backgrounds and images for AI generation. The voice was tested with synthetic recordings only | YIN-30, YIN-48, YIN-76 |
| T20 | B4, B5 | R | Actions cannot be traced to an actor, or the log is altered. | The MCP audit records a trusted client ID, workspace, known action and outcome, and the draft ID of each draft write. Settings names that draft by its current caption. SQLite triggers prevent updates and deletes through the app database. Draft mutations and their success events commit together. | Implemented for MCP | YIN-28 |
| T21 | B9, B3 | I, E | A presigned media URL leaks, an uploaded file is left in the bucket, or the storage credential is stolen. | Only the approved version is uploaded, at publish time, under a random key. URLs last at most 1 hour and are never stored, logged, or sent to the renderer, prompts or MCP. The job deletes the object once the outcome is known; a 1-day bucket lifecycle rule is the backstop. Bucket-scoped credentials live in the keychain. See ADR 0004. | Planned | YIN-33 |
| T22 | B10, B5 | I, S | The app itself requests an address that an AI returned. It could point to the local network, or carry private text to a hostile site. | `src/main/services/source-check.ts` runs in main after an idea search. The renderer names only the run, and main uses the addresses it kept from that run, once. HTTPS on the default port only, no credentials, no IP address as host, and no query in the address that the AI wrote. Every address of a name must be public, and the connection uses the checked addresses, so DNS rebinding does not help. At most three redirects, each under the same rules. A GET without cookies, referrer or language, with the client name `link-check`; the page is not read. Ten seconds per address, four at a time. The answer only marks a row. Tests use a local server. What remains is in section 7. | Implemented | YIN-88 |

## 6. Rules for the preload and IPC

Every new channel follows these rules. Rules 1 to 3 and 5 are enforced by `src/preload/index.ts`, `src/shared/ipc.ts` and `createHandler` in `src/main/ipc.ts`. Rules 4 and 6 are checked when each operation is added.

1. The preload exposes a small, named API through `contextBridge`. It never exposes `ipcRenderer` itself, a generic `invoke(channel, ...)` or Node modules.
2. One IPC channel per operation. Channels are listed in one place, `src/shared/ipc.ts`, and are an allowlist.
3. Main validates every payload with a Zod schema before doing anything, and validates the sender frame.
4. Workspace operations carry a workspace id and are authorized in main, never decided in the renderer. The local profile is scoped to the desktop database. The app exposes it through the desktop IPC allowlist.
5. Responses contain data for display only: no secrets, no file handles, no raw errors with internals. Rejected calls and unexpected failures use generic diagnostics so frame URLs and raw error causes stay out of Electron logs. The local application log records only the channel name and error codes ([Local application log](#local-application-log)).
6. Anything that touches the filesystem, a subprocess or the network happens in main, through an application service.

The desktop profile stores a display name in the local database. After setup, the operator can create an optional security password in **Settings › Profile**. Changing or removing it there requires the current password. Password fields start masked and can be revealed on demand.

With a password set, each new desktop process starts locked and shows the sign-in screen before loading the profile. **Sign out** in Profile locks the running desktop session in main and reloads the renderer so the previous screen is discarded. While locked, main accepts only lock status and unlock requests from the trusted renderer. The same password signs the operator back into the existing profile. Main stores a salted scrypt verifier in `app-lock.json` in Electron's `userData` directory, outside the database. Password operations and sign-out are serialized. Failed checks are delayed.

The password protects interactive desktop access. SQLite and workspace files remain readable on disk to anyone with filesystem access. MCP follows its own authentication and workspace grants while the desktop is locked. The sign-in screen explains how to reset a forgotten password. Close SocialithOS, remove `app-lock.json` from its data directory, and reopen the app. A corrupt verifier also requires this reset. The database and workspace files are preserved.

### Run progress and history

Main pushes the state of AI runs and renders to the page on `runs:update` ([YIN-78](https://linear.app/yintong/issue/YIN-78)), and the page can list and cancel them.

- **On screen only:** search queries and page addresses come from the AI. Main strips control and format characters and cuts them to 300 characters. The renderer shows them as plain text, never as links. They stay in memory and go neither to the database nor to the log.
- **Stored:** kind, provider, model, names of the pinned skills used, outcome, start, duration and time per step ([run_history](DATABASE.md#4-schema)).
- **Scope:** the history is read for one workspace plus the local profile. The list of running work covers every workspace, because they share the CLI slots. It holds kinds and steps, and the searches of a run in progress.
- **While the desktop is locked** main sends no updates, and the list and cancel channels are refused like every other one. Signing out reloads the page, which ends the runs of Strategy and Logs. Renders and the other AI runs go on, and appear in the list again after the unlock.
- **Cancel** only stops work. It grants nothing, so it has no confirmation.

### Skill folders of the operator's accounts

**Settings › Skills** ([YIN-79](https://linear.app/yintong/issue/YIN-79)) lists the skills in the operator's usual Claude and Codex profiles. This is the only place where the app reads the content of those folders. The code is [installed.ts](../apps/desktop/src/main/skills/installed.ts).

- **Fixed folders** under the home directory. The renderer sends no path, and the environment variables of the CLIs are ignored.
  - Claude: `.claude/skills`, `.claude/plugins/cache` and `.claude/plugins/synced`.
  - Codex: `.agents/skills`, `.codex/skills`, `.codex/skills/.system` and `.codex/plugins/cache`.
- **What is read:** the first 16 KB of each `SKILL.md`, and from there only `name` and `description`. Other files are never opened, credentials and settings included.
- **Links:** both CLIs accept a linked skill folder, so main reads the `SKILL.md` of a linked folder even when it lies elsewhere. It never searches inside a link. The search depth is fixed, and hidden folders and `node_modules` are skipped.
- **What leaves main:** name, description and origin (personal, built-in or plugin). An unreadable skill is shown by the name of its folder. Paths, bodies and raw errors stay in main, and the log records only a failed call.
- **Untrusted text:** main strips control and format characters and cuts the text. The renderer shows it as plain text. It is never stored, sent to an AI or returned through MCP.
- **No use:** the list only informs. AI runs start with account skills off ([SKILL_SPEC.md](SKILL_SPEC.md#settings-page-and-switch)). An account skill needs an audit and a pin before the app can use it ([SKILL_SPEC.md](SKILL_SPEC.md)).

The page also shows the pinned registry. Only the operator can turn a pinned skill off or on, through an IPC channel that accepts a source and a skill name from the registry. No AI or MCP path changes it.

### Local application log

The app keeps a log of its own failures ([YIN-66](https://linear.app/yintong/issue/YIN-66)) in `logs/app.jsonl` in the app data folder, with one rotated file. The app writes at most 512 KB to each file. The log is outside the database, so it works when the database cannot open. Nothing uploads it.

- **Recorded:** time, severity, source and an event code from the closed list in `src/shared/logs.ts`. Optional details are the IPC channel name, a provider status, a known error class or code, the SQLite result code, and the type, reason and exit code of a process that stopped.
- **Never recorded:** error messages, stack traces, file paths, URLs, prompts, model answers, IPC arguments, keys, tokens, and account or workspace names. The schema has no field for them, and unknown error names and codes are dropped or stored as `Other`. Cancelled runs, declined confirmations and requests refused by the app lock are not recorded.
- **Limit:** at most 60 entries per minute, so a flood of failing IPC or MCP calls cannot quickly rotate the history away or keep main busy with disk writes. Entries above the limit are dropped without a trace, including real failures in the same minute. Only an uncaught exception and a stopped window or process are always recorded. An unhandled rejection counts towards the limit, because the app goes on after it and a caller might repeat it. A long flood still wins: it fills the 500 entries the viewer shows in about nine minutes, and replaces both files in about two hours.
- **Reading:** a file above 1 MB was not written by the app. Main does not load it, and the viewer reports the log as unreadable. A file with content but no valid entry is reported the same way.
- **Console:** in development only, main prints the raw reason of an unhandled rejection to the console. A packaged app prints only the error class and code.
- **Viewer:** **Settings › Logs** reads the log through the normal IPC checks. The renderer receives entries, never the file path.
- **Sent to an AI provider only when the operator asks.** The operator selects entries, sees the exact text with its provider and model, then presses **Send**. Main refuses to send a text that differs from the preview: the preview token is a hash of the text, provider, model and effort. The text goes to Codex on the operator's ChatGPT plan, to Claude Code on their Claude plan, or to OpenRouter, where a confirmation window owned by main also confirms the charge. For Codex and Claude Code, pressing **Send** is the only confirmation. No other log entry and no workspace data is included. The CLIs add their own instructions and session details, which can include the path of the working folder and so the OS user name, and for Claude Code the account email; the preview says so.
- **What the token does not prove:** it detects a changed text, not that anyone saw it. A compromised renderer could request a preview and send log entries to Codex or Claude Code without a click. Through this channel it could send only log entries, in the fixed prompt. The conversation channel, which main still serves, already lets it send any text to Codex without a dialog when no tools are selected. OpenRouter still needs main's confirmation window, which the renderer cannot skip or answer.
- **The answer is untrusted model output:** main validates and bounds it, and the renderer shows it as plain text with no links or actions.

As with the database (T18), the log is not encrypted at rest. Anyone who can read the app data folder can read it, and can edit it. The prompt therefore marks the entries as untrusted, and each line must still match the schema when it is read.

## 7. Accepted and residual risks

- **T22, source check:** the app contacts a site that an AI named, and nobody clicked. The model has read the strategy, the idea titles, the competitors and the picked Reel openings, and also untrusted pages. A hostile page could make it write some of that text into the path or the host name of an address, which the check would then send to that site. An address with a query is never contacted, but a path cannot be told from a normal one. No credential is ever in the prompt. The site also sees the operator's IP address and the time of the search.
- **T10:** an embedded AI CLI is as powerful as the user. This is inherent to running the user's own CLI. The user must understand it, and the UI should say so.
- **T10, image tool:** it accepts paths of local files as references. In an image turn, the text of the operator or writing inside the source image could lead the model to name one, and Codex would send that image to OpenAI. The prompt forbids it, the turn has no tool to look for files, and the app refuses the result. It can only see it after the fact.
- **T18:** local data is not encrypted at rest. Revisit if the product holds more sensitive data than draft content and metrics.
- **T7, MCP token:** the operator can place a token in the environment or MCP client configuration. `claude mcp add --header` stores it in plain text. A same-user process with the token can exercise the bound workspace's granted tools until revocation or expiry. For UI grants, the app places the bearer on the clipboard after confirmation and clears it after 60 seconds if the clipboard still holds it (`clearClipboardLater` in `src/main/mcp/settings.ts`). Copies already kept by Windows clipboard history or cloud clipboard sync stay there; the token works only on loopback and expires after 1 hour.
- **T7, endpoint identity:** on a shared machine, a process under another OS user may take the configured port before SocialithOS binds it. Plain HTTP gives the client no server identity check, so the unintended listener can receive the client's bearer token. A bind failure is logged and disables MCP in SocialithOS.
- **Judgment still needed:** an agent can still write a misleading or off-brand draft. The approval step is the control, and it relies on a person reading what they approve.
- **T4, debugging switch:** no fuse covers Chromium's `--remote-debugging-port`, so a local process that can start the app can still drive it over CDP. Decide whether the packaged app should refuse that switch.
- **T4, unsigned installer:** the Windows installer is not code-signed yet. SmartScreen warns, and a user cannot check who published a downloaded installer. Signing is needed before public distribution.
- **No cloud threat model yet.** B8 is not built. YIN-44 repeats this analysis for sync, tenancy and remote workers.

## 8. Review points

- Re-run this review when the first IPC channel, the local MCP server and the first publishing adapter land.
- 2026-12-18, first IPC channel (`openExternal`), review of B1 only:
  - T1, T2, T5: hold.
  - T6: the channel takes a URL and returns nothing, so no secret crosses B1.
  - Residual risk: script running in the renderer could open any https URL in the browser. The production CSP blocks script injection. Add a host allowlist if a phishing path ever matters.
- 2026-12-18, packaging (fuses and installer), review of B1 only:
  - T4: Implemented, verified as listed in section 4.
  - T6: moved out of YIN-25. The first stored secret is the OpenRouter key (YIN-60), encrypted with Electron `safeStorage` (ADR 0006). Instagram tokens (YIN-32, YIN-16) still need their store.
- 2026-12-18, local storage (YIN-24), review of B2 only:
  - T12: storage part implemented, as listed in section 4. The service and grant layer stays with YIN-28.
  - T18: unchanged. The database and assets are not encrypted at rest.
  - T4: the migrations are inside `app.asar`, so asar integrity covers them.
  - T6: no table has a secret column.
  - New input to check at the boundary: a backup folder chosen by the user. Restore verifies it fully before replacing any data. File-type checks on imported assets stay with YIN-30 (T19).
- 2026-12-18, local MCP server (YIN-26), review of B4:
  - T7: Implemented, with the transport chosen in ADR 0002 and the checks listed in section 4.
  - T6: the token comes from the user's environment. The app never stores, logs or returns it.
  - T8: no MCP tool approves, schedules, publishes or messages. Still Planned overall with YIN-28 and YIN-31.
  - T9: Partly Implemented. Grants and audit stay with YIN-28.
  - T12: the services part is implemented for drafts. Grants stay with YIN-28.
  - T20: MCP writes are not audited yet. The audit trail stays with YIN-28.
  - New input to check at the boundary: tool calls from any MCP client holding the token. Every input is validated before the service runs.
- 2026-12-18, MCP permissions and audit (YIN-28), review of B4:
  - T6 and T7: main copies a generated bearer after confirmation. The listener keeps a hash in memory and scopes the client grant to a workspace, tool list and one-hour expiry. The renderer receives only client and grant metadata.
  - T9 and T12: dispatch checks per-tool grants. Resource discovery and reads honor the same grants. A store reconnect invalidates credentials tied to the previous store connection.
  - T20: SQLite stores outcomes without request or response bodies. Tests cover denied calls, redaction, expiry, revocation and rollback when the audit insert fails.
- YIN-42 (security and privacy release review) checks every **Planned** row against the code.
