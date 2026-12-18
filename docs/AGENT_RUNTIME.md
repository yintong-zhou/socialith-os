# Local agent runtime

[ADR 0003](adr/0003-local-agent-integration.md) selects the official Codex App Server over stdio for the local pilot. Claude Code runs in the user's own terminal as a SocialithOS MCP client. [MCP client setup](MCP_SPEC.md#3-connect-a-client).

## Codex adapter

The main-process entry point is [runWorkspaceCodexTurn](../apps/desktop/src/main/agents/codex.ts). The caller supplies an authorized workspace ID, the absolute path to the user-installed native Codex binary, and a dedicated Codex home outside the repository. Use a separate home for this adapter so it can keep its own login and configuration. Let the official CLI complete ChatGPT sign-in in that home with OS keyring storage. SocialithOS checks the account type through App Server.

Each call opens its own process. Passing a prompt starts an ephemeral turn and streams assistant text to the caller. Omitting the prompt checks configuration and account status without starting a thread. Pass an AbortSignal to cancel. The deadline defaults to 120 seconds. Cancellation or timeout interrupts the turn when its ID is known. The adapter closes the process and applies a bounded shutdown grace period.

Pass `mcpTools` with the operator-approved tool names to give a turn MCP access to the authorized workspace. An empty list, the default, opens no listener. The adapter opens an IPv4 loopback listener on an assigned port, issues a client grant for exactly those tools and passes its bearer token through the child process environment. The endpoint, grant and token are scoped to this call. The grant and every tool call are recorded in `agent_audit_events` under the turn's client ID ([MCP_SPEC](MCP_SPEC.md)). SocialithOS validates the effective MCP configuration before sending input and closes the listener when the call ends.

YIN-46 owns the desktop entry points for chat and terminal sessions, including the operator's tool selection.

## Verification without inference

Windows PowerShell, with the native Codex CLI installed:

~~~powershell
$env:SOCIALITH_TEST_CODEX_BIN = (Get-Command codex.exe -CommandType Application).Source
$env:SOCIALITH_TEST_CLAUDE_BIN = (Get-Command claude.exe -CommandType Application | Select-Object -First 1).Source
pnpm --filter @socialith/desktop exec vitest run src/main/agents src/main/mcp
~~~

The native smoke tests use fresh CLI profiles, a synthetic SQLite workspace and temporary loopback MCP listeners. Supply each executable to opt into that provider's checks. The default suite covers protocol behavior with mocks, including streaming, cancellation, timeout, malformed output and unexpected exits.

## CLI compatibility matrix

The [YIN-16](https://linear.app/yintong/issue/YIN-16/spike-codex-and-claude-code-subscription-access) tests ran on Windows on 2026-12-18.

| Path | Local authentication | Supported invocation verified | Limits and consent |
| --- | --- | --- | --- |
| Codex CLI 0.178.0, integrated | The existing CLI sign-in reported ChatGPT. A fresh keyring-backed Codex home correctly reported that sign-in was required. | App Server over stdio accepted initialization, effective configuration and account inspection. A direct `mcpServer/tool/call` read the expected synthetic workspace from an ephemeral thread. | The operator signs in through the official CLI in the dedicated profile. Check included usage via `account/rateLimits/read` when testing against a subscription. Codex may use extra credits once the included allowance runs out. Production distribution still needs a review of the public app sign-in flow. [OpenAI rate card](https://help.openai.com/en/articles/12642688-chatgpt-rate-card-for-plus-and-pro-and-business), [public app sign-in](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites). |
| Claude Code 2.1.348, external MCP client | `claude auth status` reported a Claude sign-in. | `claude mcp list` reported a connection to the synthetic workspace MCP server over Streamable HTTP. | The operator signs in and authorizes the MCP connection in the Claude CLI. Anthropic documents plan limits for programmatic usage and separate conditions for offering Claude Code in a product. Review those conditions before embedding it. [Usage guidance](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan), [product and authentication terms](https://code.claude.com/docs/en/legal-and-compliance). |

Use `codex login status` and `claude auth status` to check the operator's usual profiles. Use the smoke command above to verify transport independently using isolated profiles. The Codex adapter stops before a turn if the profile lacks a ChatGPT login or the effective tool configuration differs. An absent MCP bearer is rejected with HTTP 401. Claude Code reports an unapproved project MCP server as pending approval. [Claude MCP setup](https://code.claude.com/docs/en/mcp).

The model-driven smoke test is opt-in because it consumes plan usage. Sign in the dedicated home first and check its included usage, then set `SOCIALITH_TEST_CODEX_LIVE_HOME` to that home and run the command above. The test passes only if the reply contains the synthetic workspace's random name and the audit trail records a successful `get_workspace` call by the turn's client grant. It passed on 2026-12-18 with Codex CLI 0.179.0 in about 10 seconds, within the included plan usage. The direct MCP read verifies the native transport and workspace boundary without consuming provider quota.
