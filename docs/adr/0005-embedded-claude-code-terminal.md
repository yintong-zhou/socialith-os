# ADR 0005: Embedded Claude Code terminal

- **Status:** Accepted by the project owner on 2026-12-20, with the dependencies below. [ADR 0007](0007-app-driven-claude-code-runs.md) allows app-driven `claude -p` runs outside the terminal, for the personal pilot.
- **Date:** 2026-12-20
- **Linear:** [YIN-56](https://linear.app/yintong/issue/YIN-56/embedded-agent-terminal-and-persistent-sessions)
- **Supersedes:** in [ADR 0003](0003-local-agent-integration.md), the "Claude Code fallback" decision and the "Terminal hosting, as in Orca" alternative. The Codex decisions in ADR 0003 are unchanged.

## Context

The owner wants to use a Claude subscription (Pro, Max, Team) inside SocialithOS, as Codex already does through App Server. Today Claude Code is only an external MCP client that the user launches in their own terminal ([MCP_SPEC](../MCP_SPEC.md#3-connect-a-client)).

Anthropic's [legal and compliance page](https://code.claude.com/docs/en/legal-and-compliance) (read on 2026-12-20) says:

- Products "should use API key authentication through Claude Console or a supported cloud provider".
- Anthropic "does not permit third-party developers to offer Claude.ai login into their own applications, or to route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users".
- Developers "may not collect, store, or intermediate Claude.ai credentials or session tokens".
- The exception: the policy does not "prevent an end user from signing in to the unmodified Claude Code binary with their own Claude subscription".

The [subscription usage article](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan) says `claude -p`, the Agent SDK and third-party app usage draw from plan limits. It does not say whether that usage is permitted.

A structured adapter (`claude -p --output-format stream-json`) would have the app compose and send requests on the user's plan. This ADR takes the path closest to the exception: the user drives the unmodified interactive CLI in a terminal hosted by the app.

## Decision

### Commercial and authentication path

- **Unmodified binary, driven by the user.** Main launches the user-installed `claude` executable in interactive mode. The PTY receives only the user's keystrokes and resize events from the terminal view. The app never generates or injects prompts. It never uses `-p`, `--print`, stream-json, the Agent SDK or `--remote-control`.
- **Credentials stay in the CLI.** The app never reads, stores, logs or relays Claude credentials or tokens, and never runs `setup-token`. The user signs in with the official CLI in their own terminal, using a command the app shows, as for Codex: `$env:CLAUDE_CONFIG_DIR = '<dir>'; & '<claude.exe>' auth login --claudeai`. Signing in through `/login` inside the embedded terminal would pass the authorization code through renderer IPC, so the page does not offer it.
- **Subscription only, never a silent paid switch.** Before starting a session, main runs `claude auth status --json` with the session environment. It starts the session only if `loggedIn` is true, `authMethod` is `claude.ai` and `apiProvider` is `firstParty`. The environment allowlist excludes `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL` and the Bedrock, Vertex and Foundry variables. An inherited key would otherwise switch the session to paid API billing.
- **Personal pilot only.** The feature is for the owner's own use in the pilot. Before any public build offers it, the owner gets written confirmation from Anthropic that this use fits the exception. Until then, packaged builds hide the Claude terminal unless the owner starts the app with `SOCIALITH_CLAUDE_TERMINAL=1`; main also refuses its IPC calls. No automated check covers this gate yet. This mirrors the gate ADR 0003 sets for the ChatGPT plan path.

### PTY hosting

- **Dependencies (approved 2026-12-20):** `node-pty` 1.1.0 (MIT) in main only, loaded on first use so a native load failure disables only the terminal; `@xterm/xterm` 6.0.0 and `@xterm/addon-fit` 0.11.0 (MIT) in the renderer. All three licenses are allowed by [LICENSING.md](../LICENSING.md) section 6.
- **Process.** Main spawns the executable directly with an argument list and no shell, through node-pty with the bundled ConPTY DLL (see Verification). The executable path comes from a native file dialog in main and is saved in `claude-settings.json` in the app data folder, next to the Codex `agent-settings.json`. The terminal cannot run a general shell.
- **Environment.** The Codex adapter's platform allowlist plus `CLAUDE_CONFIG_DIR` and the MCP token variable. Nothing else.
- **Isolation.** `CLAUDE_CONFIG_DIR` points to `claude-home` in the app data folder. This keeps the user's usual plugins, hooks, MCP servers, global `CLAUDE.md` and memory out of the session. The isolation was verified on 2026-12-20 with Claude Code 2.1.353: a fresh directory reported `loggedIn: false` and its own `projectsDirectory`. Arguments: `--restricted`, which removes command-running tools and WebFetch, confines file tools to the working directory and refuses `bypassPermissions`. `--strict-mcp-config --mcp-config <json>` loads only the SocialithOS server. `--permission-mode manual` keeps a person answering every permission prompt, even where an organization turns auto mode on. `--settings` selects the `dark-ansi` or `light-ansi` theme to match the app (see the CSP note below). `--bare` is excluded because it ignores the claude.ai login.
- **Working directory.** One fixed directory per workspace: `claude-sessions/<workspaceId>` in the app data folder. Claude Code keys sessions by working directory, so `--continue` and `--resume` only see that workspace's sessions (T12).
- **Lifecycle.** One active session at a time in the pilot. A session starts on explicit user action. Main kills the PTY and its process tree when the user ends it, the page or window closes, the workspace changes, or the app quits.
- **IPC.** Typed channels per [SECURITY](../SECURITY.md) T5. They carry start, input, resize, end and output events, all bound to the session ID main issued. Main validates input size and resize bounds. Output goes only to the page that started the session.

### MCP access

A terminal has no turns, so the grant is per session instead of per turn. Like every client grant, it expires after one hour; a longer session continues without tools until the user starts a new one. Before start, the operator selects MCP tools and confirms them in a native dialog, as for Codex messages. Main opens a loopback listener bound to the workspace and issues one client grant for those tools. The bearer token goes in the child environment, never in argv (process listings show argv) and never in a file. The grant and listener close when the PTY exits. Tool calls are audited in `agent_audit_events` under that client ID. With no tools selected, no listener opens.

### Transcripts and persistent sessions

- SocialithOS does not store terminal output or input. Scrollback lives only in the renderer's memory.
- Claude Code stores its own transcripts in `claude-home`. `--no-session-persistence` works only with `--print`, so interactive sessions are always saved there. This is user-owned local data outside the repository.
- Resume uses Claude's own store: the page can start a session with `--continue`. SocialithOS builds no session history of its own in this ADR.
- There is no workspace deletion yet. When it is added, it must remove the workspace's working directory. Removing its transcripts from `claude-home` uses `claude purge` and stays a separate, explicit action.

## Verification

Verified on Windows on 2026-12-20 with Claude Code 2.1.353, Electron 45.8.1 and a Claude Team subscription. No check sent a prompt: they used the folder trust dialog, `/status` and the MCP handshake only. The session checks borrowed the operator's signed-in `~/.claude` as the dedicated profile, through a directory junction. A first sign-in into a fresh `claude-home` with `auth login --claudeai` is still a manual step for the owner.

| Item | Result |
| --- | --- |
| `--restricted` keeps the claude.ai login and loads `--mcp-config` servers. | Yes. `/status` reported "Claude Team account" and "MCP servers: 1 connected" with a session grant. Auto mode reported "Disabled" under `--permission-mode manual`. |
| Inline `--mcp-config` expands `${VAR}` in headers. | Yes. A loopback probe received `Bearer <token from the environment>`. |
| xterm.js 6 under the production CSP. | xterm writes layout and theme rules into `<style>` elements, which `style-src 'self'` blocks. The terminal view copies them into constructed stylesheets (`document.adoptedStyleSheets`), which CSP does not govern. The blocked elements still log CSP errors. xterm also draws 24-bit colors with inline `style` attributes, which stay blocked: the ANSI theme keeps Claude Code on the palette, which xterm draws with classes. The first-run folder trust dialog renders before settings load and loses its 24-bit colors only. The CSP is unchanged (T1). |
| node-pty in Electron 45, CI and packaging. | node-pty 1.1.0 ships N-API prebuilds with ConPTY for win32-x64 and arm64, so it needs no rebuild: `allowBuilds` denies its install scripts and `npmRebuild: false` stops electron-builder from calling node-gyp. `asarUnpack` keeps its files on disk. The packaged `app.asar`, run with the development Electron binary because the fuses block automation of the packaged exe, loaded `conpty.node` from `app.asar.unpacked`. |
| No `claude.exe` left behind. | Ending the session and quitting the app mid-session each left no session process. |
| No second app instance on kill. | With Windows' own ConPTY, node-pty's `kill()` forks `conpty_console_list_agent` through `child_process.fork`, which runs `process.execPath` as Node. The packaged app's `runAsNode` fuse is off, so that fork would start a second app instance. The terminal therefore uses the bundled ConPTY (`useConptyDll`, marked experimental by node-pty), whose `kill()` does not fork. Before the change, each end and quit showed the agent processes. After it, none appeared, on the dev build and on the packaged `app.asar`. With the bundled ConPTY, keys sent by automation within milliseconds of the trust dialog appearing were twice lost; with a human-scale pause it passed every run. |

## Consequences

- The owner can use a Claude subscription inside the app without the app intermediating credentials or requests.
- Interaction stays a terminal. Drafts and other application actions go only through granted MCP tools. Streamed structured events, used for the Codex chat, are not available for Claude.
- Three dependencies are added. node-pty needs no Windows CI build step because its prebuilds are used.
- Each session leaves the folder trust answer and the transcripts in the SocialithOS Claude profile.

## Alternatives considered

| Option | Why not now |
| --- | --- |
| Structured adapter with `claude -p --output-format stream-json` on the subscription | The app would compose requests on the user's plan. This is the case the terms prohibit for third-party developers. |
| Same adapter with a Console API key | Permitted, but metered billing. It needs explicit opt-in and cost tracking (ADR 0003). It can be added later, separately. |
| Keep Claude Code as an external MCP client only | Compliant and already working. It does not meet the owner's request to use the subscription inside the app. It remains available. |
| General shell terminal that the user starts `claude` from | Wider attack surface (T10) and no control over environment or arguments. |
