# SocialithOS: Product Requirements (MVP)

- **Status:** Approved by the owner on 2026-12-18; the open questions in section 9 remain
- **Date:** 2026-12-18
- **Sources:** Linear project SocialithOS (vision, MVP gate, validation, constraints), `AGENTS.md`, `README.md`.

Where a statement is not backed by those sources it is marked **[Assumption]** (to confirm) or **[TBD]** (the owner must set a value).

## 1. Problem and vision

Running social accounts seriously means stitching together a trend tool, notes, an editor, a scheduler, analytics and an inbox. Context gets lost between tools, AI assistants sit outside the workflow, and nobody can say which decision moved the numbers.

SocialithOS is an open-source, local-first desktop app that runs the whole lifecycle in one workspace on the user's machine, starting with Instagram. The user brings their own AI, owns their data, and approves anything public.

## 2. Personas

**Primary: the owner-operator.** One person who runs several owned social accounts, starting with two Instagram profiles, and already pays for an AI assistant (Codex or Claude Code). They want one workspace per brand, repeatable production and honest results. This is also the first real user: the project is dogfooded on two owned profiles.

**Future, not validated:** small teams or agencies, and creators in other niches. Not in the MVP. Whether they exist as a market is tested by YIN-51 (validate two niches) and YIN-43 (willingness to pay). **[Assumption]** that more personas will be needed after the pilot.

## 3. Jobs to be done

1. Find what is working in a niche from authorized sources, and decide what to make next.
2. Turn an idea into an original Reel or carousel with the help of the user's own AI.
3. Review and approve each piece before it goes public.
4. Publish on schedule through official channels and know it really went out.
5. Measure the result and carry the lesson into the next draft.

## 4. MVP scope

In scope (from `AGENTS.md`): desktop app, multi-account workspaces, bring-your-own AI, MCP, research, skills, content creation, approval, publishing, basic analytics and persistent learning.

### The MVP gate

Complete the full cycle on **two accounts**:

```text
research → draft → render → approve → publish → measure → next draft
```

Until Meta approval is in place, publishing is manual. The full API loop depends on that approval. The internal MVP date (W8–10) is provisional.

## 5. Workflows

| Workflow | Summary | Rules |
| --- | --- | --- |
| Workspace | One isolated workspace per brand, with its own assets, history and credentials. Social accounts are optional: a workspace works without any, and can hold several. It can be renamed and deleted. | Every account operation is scoped to an authorized workspace. |
| Create | Research and idea backlog, then draft, render and versioning. | Original content only. |
| Approve | A person reviews and approves each piece. | The application enforces approval. An agent cannot approve its own action. Editing approved content invalidates the approval. |
| Publish | Plan of slots, by hand or proposed by AI from the niche brief for one week or month and confirmed by the operator, calendar and scheduler, delivery through official Meta APIs, retries and logs. | Success is reported only after external confirmation. Retries are bounded and duplicates prevented. The local scheduler cannot run while the machine is off. |
| Measure | Insight snapshots at 24 h, 72 h and 7 days, dashboard and reports. | Actual, estimated, synthetic and missing data stay distinct. Missing is not zero. |
| Learn | Observations, hypotheses, evidence and lessons stored separately and reused in new drafts. | No causal claims from organic comparisons; they are not randomized A/B tests. |
| AI and MCP | Integrated Codex and Claude Code sessions plus external MCP clients, using the same application services and permissions as the UI. | Official CLIs and supported authentication only. Subscription tokens are never extracted. |

## 6. Non-goals

Not in the MVP:

- visual workflow builder, full DM workflow builder, marketplace;
- multi-tenant SaaS, billing, hosted edition;
- mobile app and platforms other than Instagram.

Never, at any stage:

- scraping or unauthorized data sources, fake engagement, follow/unfollow bots, spam messaging;
- reposting automation;
- extracting subscription tokens or bypassing provider restrictions;
- silently switching to paid APIs;
- fabricating metrics, costs or growth results.

## 7. Success criteria

### MVP gate (pass or fail)

- The full cycle in section 4 is completed on two accounts.
- At least one approved test post is published and confirmed externally.
- Every public action in the pilot went through an application-enforced approval.

### 90-day validation targets (aspirational, from the project plan)

| Measure | Target |
| --- | --- |
| Original posts | 180 to 360 |
| Experiments | 20 |
| Formats tried | 10 |

### Tracked metrics

Time per post, cost per post, approval rate, publishing reliability, reach, shares, saves and follower conversion. Definitions, the baseline sheet and the weekly report are in [EXPERIMENTS.md](EXPERIMENTS.md).

**[TBD]** The thresholds for these metrics (for example an acceptable approval rate or publishing reliability) are not defined yet. They are set from the baseline recorded in YIN-38, not guessed here.

## 8. Constraints and risks

- Official Meta APIs and authorized competitor data only. API eligibility and Meta approval are not guaranteed.
- Provider terms for using existing AI subscriptions in embedded sessions are unverified (YIN-16, YIN-3).
- Media hosting: an optional, operator-owned bucket with short-lived presigned URLs ([ADR 0004](adr/0004-publish-media-hosting.md)). Without one, publishing stays manual.
- License: AGPL-3.0-only with a contributor license agreement ([LICENSING.md](LICENSING.md)). Open: SocialithOS trademark and domain clearance.
- Local-first means no always-on scheduling until the optional cloud edition exists.
- Real results, including failures, will be published as case studies, so the pilot must record honest baselines.

## 9. Open questions for the owner

1. Are the two accounts in the same niche or in two different ones? This affects workspace defaults and the comparison between them.
2. Does the MVP need a secondary persona, or is the owner-operator enough until the pilot ends?
3. What are the acceptable thresholds for approval rate and publishing reliability?
4. Is manual publishing acceptable for the whole MVP if Meta approval is late, or is the API loop a hard gate?
5. YIN-2 (Define product vision and MVP) and YIN-14 share the same acceptance. Should one of them be closed as a duplicate?
