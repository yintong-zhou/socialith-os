---
type: handoff
date: 2026-12-21
status: pronto per review
seq: 1
prev: nessuno
tags: [yin-51, yin-60, niche-validation, openrouter, strategy, mcp, claude-code]
---

# Handoff: niche validation on the Strategy page (YIN-51, with YIN-60 OpenRouter)

## Obiettivo

YIN-51 asks you to validate two niches before the two-account Instagram pilot. That means competitor research, brand and formats, and manual publishing until the API is ready. The owner wanted this as an in-app feature that uses the connected AIs: Codex, Claude Code and OpenRouter, either one model on its own or several agents together. That way the pilot's niche decisions live in the app's local data, and future case studies can trace them.

## A che punto siamo

- **Implemented, committed and pushed:**
  - Commit `98c4de4` on `zhouyintong96/yin-51-validate-two-niches-and-launch-parallel`.
  - The branch is stacked on YIN-64 (`92edb8c`), which is stacked on YIN-65.
  - The owner opens the PR. Do not run `gh pr create`.
- **Strategy page** (the module was a placeholder before):
  - **Niche brief per workspace:** niche, audience, positioning, voice, 3–6 pillars, 3–5 formats, plus an optional link to a YIN-65 comparison.
  - **Generate with AI:**
    - Single mode: Codex or OpenRouter.
    - Panel mode: Codex and OpenRouter in parallel, with field-by-field apply.
    - Optional critic.
    - The assessment is labeled "AI hypothesis, not evidence".
    - Suggestions are not saved until the operator saves.
  - **Compare niches:** two workspaces side by side, Go / No-go / Reset with a note. Only the operator can set the decision.
  - **Claude Code card:** a prompt to copy, plus the MCP tools `get_niche_brief` and `update_niche_brief`. These tools edit content only, never the decision.
- **OpenRouter (all YIN-60 criteria, but only on the Strategy page):**
  - The key is encrypted with `safeStorage`.
  - Native consent dialog in main that fails closed, with an 8,192 output-token cap.
  - Only the cost OpenRouter reports is shown.
  - Settings are in the Agent page.
- **Verified:**
  - `pnpm lint` (0 errors, 6 old chart warnings), `pnpm typecheck`, `pnpm test` (368 passed, 9 skipped) and `pnpm build`.
  - Visual check with mocked IPC, in EN and IT.
  - Independent security audit:
    - 0 critical and 0 high findings.
    - Both medium findings are fixed, and 4 of the 5 low ones.
    - The fifth low is only partly fixed: the assessment provenance comes from the renderer.
- **Not verified:**
  - a live OpenRouter call (costs credits);
  - a live Codex generation (uses quota);
  - the real native consent dialog in the running app, because the visual check mocked the handlers.
- **Linear:**
  - YIN-51 is In Progress, related to 60, 64 and 65. The comment `0c7daafe…` is corrected.
  - YIN-60 is in Backlog with a comment. It stays open because using OpenRouter in the Agent chat is not done.
- **Not started:**
  - the operational pilot (choose the niches, create the accounts, manual publishing);
  - the "published manually" log (the owner did not choose it).

## Cosa abbiamo provato che NON ha funzionato

- **Driving Claude Code from the app.** The owner asked for "Claude Code too". ADR 0005 and Anthropic's terms still forbid `-p`, the Agent SDK and composing requests on the plan, so Claude Code takes part only through user-granted MCP tools. Do not propose a structured Claude adapter.
- **Node string replace on new files assuming CRLF.** Files the subagents created are LF in the working tree, so a replace with `\r\n` fails (`missing …`). Use the Edit tool, or detect `\r\n` before replacing.
- **The consent dialog with "price unavailable".** The first version let an unlisted model, or a variable-price router such as `openrouter/auto`, through after a dialog with no price (audit M1). Main now refuses (`configuration_rejected`) whenever a model is not in the freshly fetched, priced list.
- **Keeping the stored assessment after content changes.** It ends up describing content that no longer exists (audit L7). Now a content change drops it unless the save brings a new one. In the renderer, any edit made after "Use this assessment" also detaches it.

## Problemi incontrati e come li abbiamo risolti

- **OpenRouter strict json_schema:** every object needs `additionalProperties: false` and every property must be in `required`. Otherwise you get a 400, which maps to `provider_error` and looks like an outage. The output schemas use `z.strictObject` without optional fields, and one test walks the schemas.
- **`safeStorage.isEncryptionAvailable()`** returns false on Windows before `app.whenReady()`. The secret store is created in `index.ts` after `whenReady`.
- **Per-token prices `* 1e6`** produce float noise. `perMillion` in `shared/ai-provider.ts` uses `toPrecision(12)`.
- **Cancelling runs:**
  - `sessions.cancel` matches only the running turn, so each Codex run in the suggestion gets its own `randomUUID()` turn.
  - The IPC maps the renderer's `requestId` to the current turn.
  - OpenRouter gets the run's `AbortSignal`.
  - `onPageLost` (from `agent-ipc.ts`) cancels on reload, navigation or a renderer crash, not only on `destroyed`.
- **Duplicate `requestId`:** the ID is reserved in the map before the dialog. A cancel during the dialog is honored.

## Decisioni prese

- **Stack on YIN-64, not on `main`.** It needs `structured`, `model/list` and the competitors code. Rejected: waiting for the 65 and 64 merges. The old YIN-51 branch (an old `main` with no commits of its own) was moved to HEAD.
- **Feature home is the `strategy` module** (it was a placeholder). Rejected: a tab in Research.
- **"Multi-agent" means Single, Panel and an optional critic,** run in sequence by `suggestNicheBrief`. Rejected: a generic orchestration engine, which belongs to YIN-37.
- **Panel uses distinct providers,** because Codex has one session slot. The critic runs once for each completed author, so with OpenRouter that is up to 3 paid requests.
- **OpenRouter:**
  - `safeStorage` with `openrouter-key.bin` and native `fetch`. No new dependency.
  - The key is set-only over IPC and read again before every request.
  - No `:online` (paid web search) and no attribution headers.
  - `redirect: 'error'`.
  - Rejected: keytar, and calling from the renderer.
- **HTTP 403 → `provider_error`,** because it also covers moderation and guardrails. Rejected: `authentication_required`.
- **The decision note is kept** when the decision resets. `comparisonId` is not an MCP input; it is operator-only.
- **ADR 0006 is Proposed.** It needs the owner's explicit acceptance; approving the plan is not enough.
- **The renderer loads with `useEffect`,** as Research does. There is no QueryClient.

## File toccati

All paths are under `apps/desktop/` (commit `98c4de4`) unless stated otherwise.

- `drizzle/20261221162310_niche_briefs/`: migration for the `niche_briefs` table.
- `src/shared/ai-provider.ts`: provider types, `perMillion`, `SecretSaveResult`.
- `src/shared/niche.ts`: brief, assessment and suggestion schemas. Blocks control characters, bidi and tag characters.
- `src/main/agents/structured-runner.ts`: the `StructuredRunner` contract.
- `src/main/agents/openrouter.ts` (+ test): model list, strict structured run, `MAX_OUTPUT_TOKENS = 8192`.
- `src/main/agents/secret-store.ts` (+ test): `safeStorage` store; refuses `basic_text`.
- `src/main/services/niche-validation.ts` (+ test): get, save, decision, compare, prompts with a trim loop, `suggestNicheBrief`, `codexRunner`.
- `src/main/strategy-ipc.ts` (+ test): Strategy and OpenRouter channels, fail-closed consent, cancellation. The test covers rejection, no key, declined and duplicate.
- `src/main/agent-ipc.ts`: `registerAgent` returns `sessions`.
- `src/main/index.ts`: secret store and `registerStrategy` wiring.
- `src/main/mcp/server.ts`, `src/shared/mcp.ts` (+ `mcp.test.ts`): the two MCP tools.
- `src/main/storage/schema.ts`: `nicheBriefs`.
- `src/main/services/drafts.ts`: exports `requireWorkspace`.
- `src/shared/ipc.ts`, `src/preload/index.ts`: the new channels.
- `src/renderer/src/features/strategy/*`: page, AI panel, compare view, assessment view, draft helpers (+ test).
- `src/renderer/src/features/agent/openrouter-settings.tsx`, `agent-page.tsx`: OpenRouter card.
- `src/renderer/src/app.tsx`: Strategy route.
- `src/renderer/src/i18n/en.ts`, `it.ts`: `strategy` and `openRouter` blocks, plus the 2 MCP tool labels.
- Repo `docs/`:
  - `adr/0006-user-provided-api-providers.md`
  - `AGENT_RUNTIME.md` (Niche validation and OpenRouter sections)
  - `DATABASE.md`
  - `MCP_SPEC.md`
  - `SECURITY.md` (T6)
- Outside the repo: `D:\DEVS\ai-brain\_raw\2026-12-21-openrouter-api-structured-outputs.md`, the research note on the OpenRouter API.
- Local only, git-ignored:
  - `.tmp/yin51/visual.mjs`: Playwright with mocked IPC;
  - `.tmp/yin51/out/`: screenshots.

## Dove vogliamo andare

1. **Wait for the owner's PR.**
   - Base: the YIN-64 branch, or `main` after 65 and 64 merge.
   - If 64 changes, rebase 51 onto it, re-run the four checks, then push with `--force-with-lease`. Ask first.
2. **Have the owner accept or amend ADR 0006,** then update its status in the file.
3. **Optionally, with the owner's OK,** do the free manual check of the real dialog:
   1. Save a dummy OpenRouter key.
   2. Pick a listed model and start a Single run.
   3. Check the prices per 1M tokens and the 8,192 cap.
   4. Click Cancel and expect `declined`.
   Then, with explicit OK, run one live generation each: OpenRouter (credits) and Codex (quota).
4. **Operational pilot (owner):**
   1. Choose the two niches (see `ai-brain/_raw/2026-12-20-socialithos-pilot-niche-candidates.md`).
   2. Create the two workspaces.
   3. Run "Find competitors", fill in and save the briefs, then decide go/no-go.
5. **YIN-60 remainder:** using OpenRouter in the Agent chat. Ask about scope before starting.
6. **Possible small follow-ups:**
   - search in the OpenRouter model list (up to 1,000 entries in a plain select);
   - a retry when the OpenRouter status check fails in the AI panel.

## Da sapere prima di toccare qualcosa

- **Branches and checkouts:**
  - The main checkout `D:\DEVS\socialith-os` is on the YIN-51 branch.
  - The `-yin56` and `-yin63` worktrees still exist and are still waiting to be rebased after 65 and 64 merge (see `2026-12-21-linear-new-issues-3.md`).
  - Local `main` is behind origin.
- **Line endings are mixed:**
  - Files that existed before are CRLF.
  - Files created in this session are LF in the working tree; Git converts them to CRLF the next time it touches them.
  - Use the Edit tool, or detect `\r\n` before a scripted replace.
- **Do not reintroduce a dialog with "price unavailable" or a key read once per run.** Both were audit findings, and regression tests cover them in `strategy-ipc.test.ts`.
- **Codex is single-slot.** A Codex run in Strategy while an Agent chat turn or a Content Studio generation is running returns `busy`. That is expected.
- **The AI assessment's provenance** (model, role, `costUsd`) comes from the operator's renderer and is not tied to a recorded run. This is a known limitation, documented in `DATABASE.md`.
- **No `python`** on this machine. Use `node`.
- **The owner opens PRs.** Commit and push only when asked.
- **The `docs/handoff/*` files stay untracked.** Do not commit them unless asked.
