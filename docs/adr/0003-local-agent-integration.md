# ADR 0003: Local agent integration

- **Status:** Accepted by the project owner. The "Claude Code fallback" decision and the "Terminal hosting" alternative are superseded by [ADR 0005](0005-embedded-claude-code-terminal.md).
- **Date:** 2026-12-18
- **Linear:** [YIN-16](https://linear.app/yintong/issue/YIN-16/spike-codex-and-claude-code-subscription-access), [YIN-17](https://linear.app/yintong/issue/YIN-17/evaluate-embedded-ai-integration-and-fallback), [YIN-27](https://linear.app/yintong/issue/YIN-27/implement-supported-local-agent-adapters)

## Context

SocialithOS needs to stream responses from a locally installed agent, cancel a turn and enforce a deadline. The agent and external MCP clients use the same workspace-scoped services over the loopback transport in [ADR 0002](0002-mcp-transport.md). [SECURITY.md](../SECURITY.md) describes the subprocess boundary.

## Decision

- **Integrated Codex:** run the user-installed Codex App Server over stdio in the Electron main process. Use a dedicated Codex home for the pilot, authenticate through the official CLI with OS keyring storage and check the account and effective configuration before inference. Validate the public distribution path for ChatGPT plan usage against OpenAI’s [Sign in with ChatGPT guidance](https://developers.openai.com/siwc/token-sharing-open-source/codex-app-server) before offering that path publicly.
- **Claude Code fallback** (superseded by ADR 0005, which embeds the unmodified CLI in a terminal; the external MCP client remains available)**:** document the external, user-launched CLI as an MCP client using [MCP_SPEC.md](../MCP_SPEC.md). Assess a structured Claude Code adapter once the intended commercial and authentication path is confirmed. Anthropic documents streaming from the official CLI and separately defines conditions for running it in another product. Its subscription usage guidance describes metering. [CLI streaming](https://code.claude.com/docs/en/headless), [product and authentication terms](https://code.claude.com/docs/en/legal-and-compliance), [subscription usage](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan).
- **Lifecycle:** start a session on explicit user action in a working directory controlled by the app. Launch the official binary directly with an argument list. Keep provider credentials in the CLI and pass only the environment entries required for the selected mode. Stream assistant text and lifecycle status. Use `turn/interrupt` on cancellation or deadline expiry, wait for terminal status for a bounded interval and clean up the owned process. Keep transcripts out of SocialithOS persistence for this pilot.
- **Tool access:** use an ephemeral thread and read-only sandbox with manual review policy and requests for approval disabled. Keep shell, hooks, plugins, and browser and computer tools disabled. When the caller passes an operator-approved tool list, open a loopback listener bound to the turn's workspace and issue a per-turn client grant for exactly those tools (YIN-28). Close the listener with the turn.

## Evidence

| Candidate | Verified locally on Windows | Pending |
| --- | --- | --- |
| Codex App Server | Codex CLI 0.178.0 accepted `initialize`, `config/read`, and `account/read` over stdio. The smoke test with a fresh Codex home stopped at the sign-in check. A direct MCP tool call read the synthetic workspace in a read-only ephemeral thread without starting a model turn. On 2026-12-18, Codex CLI 0.179.0 on a ChatGPT Team profile ran one model turn: it streamed a reply containing the synthetic workspace name, and the audit trail recorded a successful `get_workspace` call by the per-turn grant. On 2026-12-20, Codex CLI 0.179.0 ran from the desktop Agent area (YIN-46): a live turn streamed text and created a draft through `create_draft` under one audited client grant. Cancelling mid-stream and quitting the app mid-turn each left no App Server process. | Timeout with a live turn (covered by mock tests only). |
| Claude Code | Claude Code 2.1.348 reported a Claude sign-in through `claude auth status`. YIN-26 also recorded an external MCP connection check with `claude mcp list`. | A model-driven external MCP call against a synthetic workspace, plus review of the authentication and commercial path if embedded. |

## Alternatives considered

| Integration | Fit for SocialithOS | Authentication and billing |
| --- | --- | --- |
| Codex App Server | Native stdio gives the desktop runtime direct access to streamed events, turn interruption and approval requests. [App Server protocol](https://learn.chatgpt.com/docs/app-server). | Official CLI-managed ChatGPT sign-in for the pilot. Review public plan sharing before distribution. [OpenAI integration guide](https://developers.openai.com/blog/codex-as-a-platform). |
| Codex SDK or `codex exec --json` | Suitable for internal tools and bounded jobs. App Server gives the desktop app the underlying session lifecycle directly. [Codex SDK](https://learn.chatgpt.com/docs/codex-sdk), [non-interactive mode](https://learn.chatgpt.com/docs/non-interactive-mode). | Billing follows the selected authentication path. OpenAI API billing is separate from signed-in ChatGPT use. [OpenAI billing](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform). |
| Terminal hosting, as in Orca | A PTY preserves the native CLI interaction. It adds terminal rendering, input handling and permissions configuration. The pilot uses App Server for structured Codex sessions and a user-launched terminal for Claude Code. [Orca agent configuration](https://api.onorca.dev/docs/agents/supported). | The operator signs in through the installed CLI. Provider conditions still apply to hosting or distributing the CLI in a product. |
| Claude Agent SDK or direct provider APIs | The SDK provides structured Claude events. Direct APIs provide model calls with application-managed tool handling. Revisit either with an approved commercial and authentication path. [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview). | API-key or supported cloud-provider usage is metered on that provider. An API adapter would require explicit opt-in and separate cost tracking. [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing), [Anthropic terms](https://code.claude.com/docs/en/legal-and-compliance), [OpenAI billing](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform). |

## Verification for YIN-27

The [runtime guide](../AGENT_RUNTIME.md) describes the mock suite and its opt-in smoke test with the installed CLI. An additional smoke test with inference remains pending. Grants and audit are tracked in YIN-28. The desktop entry point is described in the runtime guide's [Desktop AI agents](../AGENT_RUNTIME.md#desktop-ai-agents-settings) (YIN-46).
