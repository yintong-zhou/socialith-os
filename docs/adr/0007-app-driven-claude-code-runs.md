# ADR 0007: App-driven Claude Code runs

- **Status:** Accepted by the project owner on 2026-12-22 for the personal pilot
- **Date:** 2026-12-22
- **Linear:** No issue yet. Follows [YIN-56](https://linear.app/yintong/issue/YIN-56) and [YIN-68](https://linear.app/yintong/issue/YIN-68).
- **Supersedes:** in [ADR 0005](0005-embedded-claude-code-terminal.md), the rule that the app never generates prompts and never uses `-p` or stream-json, for the runs described here only. In [ADR 0006](0006-user-provided-api-providers.md), the line "Claude Code is never driven by the app". The terminal decisions in ADR 0005 are unchanged.

## Context

The owner wants Claude models to work like Codex models: selectable in **Default models** and in each section, on the owner's Claude subscription. ADR 0005 rejected this path.

Anthropic's [legal and compliance page](https://code.claude.com/docs/en/legal-and-compliance), read again on 2026-12-22, says:

- Developers building products "should use API key authentication through Claude Console or a supported cloud provider".
- Anthropic "does not permit third-party developers to offer Claude.ai login into their own applications, or to route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users".
- This does not "prevent an end user from signing in to the unmodified Claude Code binary with their own Claude subscription, including where a platform hosts Claude Code".

The [subscription usage article](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan) says `claude -p` signed in with a plan draws from the plan's limits. Neither page says whether a person may use their own plan through an app they wrote for themselves.

The owner was shown two options: a Console API key, which is the documented path and is metered, or the subscription for the pilot only. The owner chose the subscription and accepted the risk.

## Decision

- **Personal pilot only.** Packaged builds refuse Claude model lists and runs unless the app starts with `SOCIALITH_CLAUDE_TERMINAL=1`, the same gate as the terminal. Main enforces it. Before a public build offers this, the owner needs written confirmation from Anthropic, or the feature moves to a Console API key under its own ADR.
- **Official CLI, own credentials.** Main starts the unmodified, user-installed `claude` in print mode with the dedicated `claude-home` profile. It never reads, stores or relays credentials. Before each process it runs `claude auth status --json` and continues only with a first-party subscription login. The environment allowlist drops every `ANTHROPIC_*` variable, and a run that reports an API key source is stopped.
- **Structured runs only.** A run returns one JSON answer for a schema and gets no MCP tools. There is no free-form chat: the terminal covers that.
- **Isolation.** `--safe-mode --restricted --strict-mcp-config --disable-slash-commands --no-session-persistence --permission-mode dontAsk`, a fixed system prompt and an empty working folder, `claude-turns`. `--tools ""` removes every built-in tool. Competitor research, and brand research since YIN-5, get `WebSearch` only. A run that starts with any other tool is stopped. The prompt goes to stdin, never to the arguments.
- **Models.** The list comes from the CLI's `initialize` answer, which runs no model. The app stores exact model IDs, not aliases such as `opus`, so a saved choice does not move to a new model by itself. A model or effort missing from the list ends the run as `model_unavailable` before the prompt is sent. `--fallback-model` is never used.
- **Provider choice.** Claude is available in Research, Content Studio, Strategy (single author and critic) and log troubleshooting. Codex stays the starting provider. There is never an automatic switch.
- **Its own slot.** One Claude run at a time, separate from the Codex slot. Cancel, timeout and closing the window kill the process. Leaving the page did too until 2026-12-23: now the run goes on ([AGENT_RUNTIME](../AGENT_RUNTIME.md#runs-and-page-changes)).
- **Cost.** Runs show "Claude plan quota". The CLI's `total_cost_usd` is a list-price estimate, not a charge, so the app does not show it. A reached plan limit is reported as `rate_limited`. Whether usage beyond the plan is billed depends on the usage settings of the user's Claude account.

## Verification

Verified on Windows on 2026-12-22 with Claude Code 2.1.355 and a Claude Team subscription, on the dedicated profile.

| Item | Result |
| --- | --- |
| Model list without inference | `initialize` returned 16 rows: a recommended default and 15 models with their effort levels. |
| One process for the list and the run | Yes. The user message follows the `initialize` answer on the same stdin. |
| Tools | `StructuredOutput` only, plus `WebSearch` when requested. No MCP server, skill or command. API key source `none`. |
| `$schema` in the JSON schema | Rejected by the CLI. The adapter removes the key. |
| Saved data | No transcript or project entry appeared in `claude-home`. |

## Consequences

- The app composes and sends requests on the owner's plan. If Anthropic enforces its terms against this use, the owner's Claude access is at risk.
- `initialize` and the stream-json messages are the interface of the Agent SDK, not a documented CLI contract. A Claude Code update can break the adapter. Messages it cannot read end as `protocol_error`.
- Claude research uses live web search. Codex research uses a cached index.
- Claude Code adds its own session details to a request, as Codex does. The log troubleshooting preview says so.

## Alternatives considered

| Option | Why not now |
| --- | --- |
| Console API key | The documented path, but metered. The owner preferred the plan for the pilot. It remains the path for public builds. |
| Claude models through OpenRouter | Already available in Strategy and log troubleshooting, and paid. |
| Claude Agent SDK | A new dependency that starts the same CLI. The adapter needs only a few of its messages. |
| Terminal and MCP only | Does not make Claude models selectable in the app. |
