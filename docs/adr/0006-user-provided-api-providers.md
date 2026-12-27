# ADR 0006: User-provided API providers (OpenRouter)

- **Status:** Accepted by the project owner on 2026-12-27
- **Date:** 2026-12-21. Scope extended on 2026-12-27.
- **Linear:** [YIN-60](https://linear.app/yintong/issue/YIN-60), [YIN-51](https://linear.app/yintong/issue/YIN-51)
- **Related:** [ADR 0003](0003-local-agent-integration.md) (Codex), [ADR 0005](0005-embedded-claude-code-terminal.md) (Claude Code terminal), [SECURITY](../SECURITY.md) T6.

## Context

Niche validation (YIN-51) needs structured JSON generation from models other than the Codex plan models. ADR 0003 allows metered APIs only with explicit opt-in and cost tracking. The owner chose OpenRouter: one user-owned API key gives access to many models, and the public model list reports prices.

OpenRouter documentation read on 2026-12-21:

- [Models API](https://openrouter.ai/docs/api/reference/list-available-models): `GET /api/v1/models` needs no key. The page gives the fields only in examples, so they were confirmed with one unauthenticated request on 2026-12-21 (484 models, 424 with `structured_outputs`). Each model has `supported_parameters`, `pricing.prompt` and `pricing.completion` (USD per token, decimal strings; routers report `-1`), `context_length` and `endpoints` (`:batch` variants do not serve chat completions).
- [Structured outputs](https://openrouter.ai/docs/guides/features/structured-outputs): `response_format: { type: 'json_schema', json_schema: { name, strict, schema } }`. Support is per endpoint; `provider.require_parameters: true` routes only to endpoints that honor it.
- [Usage accounting](https://openrouter.ai/docs/guides/guides/usage-accounting): every response includes `usage.cost`; `usage: { include: true }` is deprecated and has no effect. The page calls the unit credits; the [FAQ](https://openrouter.ai/docs/faq) says the base currency is US dollars.
- [Errors](https://openrouter.ai/docs/api/reference/errors-and-debugging): 401 invalid key, 402 no credits, 403 permission, guardrail or moderation block, 408 timeout, 429 rate limit, 502 and 503 provider failures. A 200 response can carry an `error` object and no `choices`.

## Decision

### Key storage

- The key is encrypted with Electron `safeStorage` and stored in `openrouter-key.bin` in the app data folder (`app.getPath('userData')`). The file is written to a temporary name, then renamed.
- Main refuses to save when `safeStorage.isEncryptionAvailable()` is false, or on Linux when `getSelectedStorageBackend()` is `basic_text` (a hardcoded password, not encryption).
- The key crosses IPC once, renderer to main, through a set-only channel. Main only ever returns `{ configured, encryptionAvailable }`. A clear channel deletes the file.
- Main decrypts the key immediately before each request. It never reaches the renderer, prompts, logs, MCP responses or the database.

### Requests

- All HTTP runs in main with Node's native `fetch`. No new dependency. The renderer CSP is unchanged.
- One user message, a strict `json_schema` response format and `provider.require_parameters: true`. No tools, no plugins, no streaming.
- No OpenRouter web search: the `web` plugin and `:online` model suffix are paid. Main rejects `:online` model IDs. Competitor research stays on Codex cached search.
- No attribution headers. `HTTP-Referer` would share app details, and the title headers do nothing without it.
- Errors are returned as statuses. Thrown errors, logs and results never include headers, the key or response bodies.
- The model list keeps only models that support `structured_outputs`, serve chat completions and report fixed prices.

### Cost and approval

- Before every paid run, main shows a native confirmation dialog with the model and its prices per million input and output tokens. The IPC layer builds it; the renderer cannot skip it.
- **The dialog fails closed.** Main fetches the model list again and refuses the run without a dialog when a requested model is not in that priced list (`model_unavailable`) or when the list cannot be fetched (`configuration_rejected`). A compromised renderer cannot pick an unlisted or variable-price router.
- **Each request caps output at 8,192 tokens** (`max_tokens`, reasoning included). The dialog states this cap, so one runaway or injected answer has a bounded cost. Requests use `redirect: 'error'`, so the bearer never follows a redirect.
- **The dialog counts the maximum number of requests:** one for each OpenRouter author, plus one critic run for each author brief when the critic is on OpenRouter. Every other feature makes one.
- **The dialog comes last.** For the content features, checks that need no model run before it, so the operator never confirms a charge that cannot happen.
- **Cancelling stops every remaining call.** The run is cancelled when the operator cancels, the page reloads or navigates, or the renderer crashes. A non-streaming request already sent may still be billed. Its cost is then reported as unavailable, never as zero.
- Cost is shown only when OpenRouter reports `usage.cost`. Otherwise the UI says "cost unavailable". A missing cost is never zero.

### Scope

- **Niche validation** (YIN-51) and **log troubleshooting** (YIN-66) came first. On 2026-12-27 the project owner chose to add **Content Studio**: content fields, scenes and slides, and plan proposals. Each of these runs makes one request.
- **Text only.** Images of a post are never sent to OpenRouter. The confirmation shows prices per token, and a model can charge for images separately.
- **Not the Agent chat.** Its component is not mounted. OpenRouter there would need streaming, a confirmation for each message and a decision on MCP tools.
- **Not Research.** It needs web search, which is paid on OpenRouter.

### Provider choice

- The operator picks Codex or OpenRouter for each run. There is never an automatic switch between them, in either direction.
- Claude Code is never driven by the app (ADR 0005). It participates only through MCP tools. *Superseded by [ADR 0007](0007-app-driven-claude-code-runs.md).*

## Alternatives considered

| Option | Why not now |
| --- | --- |
| OS keychain through a native module (`keytar` or similar) | A new native dependency. `safeStorage` already uses DPAPI, Keychain or libsecret and ships with Electron. |
| Direct provider APIs (OpenAI, Anthropic, Google) | One key and one adapter per provider. OpenRouter covers them with one key and reports cost. Direct adapters can be added later under this ADR's rules. |
| OpenRouter web search for competitor research | Paid per request and duplicates Codex cached search, which is already on the plan. |
| Requests from the renderer | The key would cross into the renderer and the CSP would need a new `connect-src`. |

## Consequences

- The app can run paid generations on the user's own OpenRouter account, with a confirmation and reported cost for each one.
- On Linux without a keyring, OpenRouter is unavailable.
- An OpenRouter key leaked from the user's machine spends their credits. OpenRouter key limits are the user's control; the app does not set them.
- Prices in the model list are per token. The confirmation must format per-million prices without floating-point noise.
