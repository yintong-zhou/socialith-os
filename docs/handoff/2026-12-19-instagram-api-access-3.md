---
type: handoff
date: 2026-12-19
status: paused on Meta registration, draft PR with passing CI
seq: 3
prev: 2026-12-19-instagram-api-access.md
tags: [socialithos, yin-32, yin-33, yin-35, instagram, meta-api]
---

# Handoff · Instagram API validation

## Obiettivo

Validate account access, permissions and token refresh on a dedicated Instagram Business test account. The result unblocks the publishing adapter (YIN-33) and insights ingestion (YIN-35).

## A che punto siamo

- [YIN-32](https://linear.app/yintong/issue/YIN-32/validate-meta-api-permissions-and-oauth) is Todo and paused at the owner's request. Meta developer registration blocks the live runbook. The test account flow is still pending.
- [PR #11](https://github.com/yintong-zhou/socialith-os/pull/11) is open as a draft. Head `e7d3283` includes the merge from `origin/main`, GitHub reports no conflicts, and CI passed.
- [PR #8](https://github.com/yintong-zhou/socialith-os/pull/8), [PR #9](https://github.com/yintong-zhou/socialith-os/pull/9) and [PR #10](https://github.com/yintong-zhou/socialith-os/pull/10) are merged. Research, Content Studio, editorial approval and their handoffs are on `origin/main` at `7669d63`.

## Cosa abbiamo provato che NON ha funzionato

- Meta's registration flow returned “already added” at phone verification. Opening the apps dashboard redirected to its home page. The [previous handoff](2026-12-19-instagram-api-access.md) records the attempts.
- The GitHub connector was disconnected. The authenticated `gh` CLI worked for PR creation and verification.

## Problemi incontrati e come li abbiamo risolti

- YIN-31 and YIN-32 changed adjacent rows in the security threat table. The merge keeps the implemented manual approval checks from `main` in T15 and the proposed Instagram Login details from YIN-32 in T16. The PR diff against `main` contains documentation changes.

## Decisioni prese

- Keep PR #11 in draft while the account validation is paused. CI verifies the code and documentation baseline. The live runbook supplies the account evidence.
- Continue with the dedicated test account so the pilot accounts retain their existing account configuration. The owner approves any real test publication separately.

## File toccati

- [SECURITY.md](../SECURITY.md) records the resolved T15 and T16 rows and the YIN-32 media hosting threat.
- [INSTAGRAM_API.md](../INSTAGRAM_API.md) contains the proposed API path and the runbook in section 5.

## Dove vogliamo andare

1. When the owner resumes Meta work, inspect the registration screen with them and verify that the apps dashboard loads.
2. Run the read-only account, publishing quota and insights checks on the dedicated test account. Run the refresh check at least 24 hours after token generation. Record the observed results without credentials.
3. Keep the publication test pending until the owner approves it. Resume YIN-33 and YIN-35 when YIN-32's validation has been recorded.

## Da sapere prima di toccare qualcosa

- Use `D:\DEVS\socialith-os-yin-32` for PR #11. The separate `D:\DEVS\socialith-os` checkout is at `2e4a5e5`, two commits behind `origin/main`. Fast-forward it before starting new work there.
- The optional `.tmp/ig-check.ps1` helper stays local. Use the runbook if the helper is unavailable. Keep tokens out of files, chat and logs.
