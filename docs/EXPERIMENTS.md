# SocialithOS: Pilot Baseline and Experiment Protocol

- **Status:** Draft for review (YIN-38). It holds definitions and empty templates only. No baseline has been recorded yet.
- **Date:** 2026-12-22
- **Inputs:** [PRD](PRD.md) (sections 7 to 9), [ARCHITECTURE](ARCHITECTURE.md) (section 3), [INSTAGRAM_API](INSTAGRAM_API.md) (section 2.7), [DATABASE](DATABASE.md), `AGENTS.md`.
- **Unblocks:** YIN-39 (run the pilot and write an evidence-backed go/no-go report).

This is the manual for one person running the pilot on two Instagram accounts, called **A** and **B** here. SocialithOS stores posts published by hand and their 24 h, 72 h and 7-day metrics in **Analytics** (YIN-49). It does not store experiments, time, costs, stories or weekly account figures yet, so those are recorded in the sheets below. Keep the post sheets too: the app has no backup in its interface yet, and a missed snapshot cannot be read again.

On 2026-12-22 the owner accepted these defaults for YIN-49: the snapshot windows, 4 posts per variant, the 28-day limit, leaving boosted posts out of comparisons, and tentative lessons. The other items marked **[Proposed]** are still open.

Items marked **[Proposed]** are working defaults chosen in this document, not requirements. The owner can change them before the baseline starts. After that, a change starts a new series and is noted in the weekly report.

**The routine in short**

1. Settle the open points in [section 7](#7-open-points-for-the-owner) and create the data folder ([section 6](#6-where-the-real-data-lives)).
2. Record the baseline for each account ([section 3](#3-baseline)).
3. For every post: time the work, note the costs, and read the numbers at 24 h, 72 h and 7 days.
4. Run experiments one at a time per account ([section 4](#4-experiment-protocol)).
5. Fill in the report every week ([section 5](#5-weekly-report-template)).

## 1. Metrics

**Post** means one image, carousel or Reel whose publication was confirmed from outside the app. Stories are logged separately and never count as posts. **[Proposed]** Boosted posts are also logged but left out of every rate and comparison.

### 1.1 The metrics

"App" is the Instagram app: the insights of the post, or of the account. "API" is Meta's metric name, for when the API is connected. "Quality" applies to a value that is present; an absent value is always `missing` ([section 2](#2-data-rules)). "Snapshots" are 24 h, 72 h and 7 days after publication.

| Metric | Definition | Unit | Where it is read | When | Quality |
| --- | --- | --- | --- | --- | --- |
| **Time per post** | Active minutes on research, draft, media, review and publishing for one post. Excludes waiting (renders, AI answers you do not sit through) and time spent collecting metrics. | Whole minutes | Your stopwatch | End of each work session | `actual` if timed, `estimated` if remembered or split across a batch |
| **Cost per post** | Sum of the costs that providers reported for that post: metered AI requests, paid assets. Subscriptions and shared bills are not split across posts ([section 2.3](#23-money)). | Integer minor units plus currency | The cost shown by SocialithOS, or the provider's bill | When incurred; closed at 7 days | `actual` |
| **Approval rate** | Pieces whose **first** decision was "approved" ÷ pieces that got a first decision in the period × 100. | %, with both counts | **Review history** in the SocialithOS review dialog | Weekly | `actual` |
| **Publishing reliability** | Due posts confirmed within 24 h of their planned time ÷ posts due in the period × 100. "Due" means approved, with a planned time in the period that was not cancelled beforehand. The 24 h limit is **[Proposed]**. | %, with both counts, separately for manual and API publishing | Planned time: the SocialithOS calendar. Confirmation: for manual publishing, open the permalink while logged out | At publication; total weekly | `actual` |
| **Reach** | Unique accounts that saw the post at least once. | Accounts | App, post insights. API: `reach` [M] | Snapshots | `estimated`: Meta labels it as estimated [M] |
| **Likes** | Likes on the post. | Count | App, post insights. API: `likes` [M] | Snapshots | `actual` |
| **Comments** | Comments on the post, as counted by Instagram. | Count | App, post insights. API: `comments` [M] | Snapshots | `actual` |
| **Saves** | Times the post was saved. | Count | App, post insights. API: `saved` on a post [M], `saves` on the account [U] | Snapshots | `actual` |
| **Shares** | Times the post was shared. | Count | App, post insights. API: `shares` [M] | Snapshots | `actual` |
| **Engagement** | Likes + comments + saves + shares. If one part is missing, engagement is missing. | Count | Calculated | Snapshots | `actual` |
| **Engagement, save and share rates** | Engagement, saves or shares ÷ reach of the same post at the same snapshot × 100. | %, one decimal | Calculated | Snapshots | `estimated`, because reach is |
| **Follower conversion, per week** (main) | (Followers at the end − followers at the start) ÷ account reach in the week × 100. **Net** of unfollows, so it can be negative. | %, two decimals | Calculated from the next two rows | Weekly | `estimated` |
| **Followers** | Total followers of the account now. | Accounts | App, profile. API: `followers_count`, a [profile field](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started) | Weekly, same weekday and time | `actual` |
| **Account reach** | Unique accounts that saw any content in the last 7 days, including stories and ads. | Accounts | App, account insights. API: `reach` with `period=day` and a one-week range [U] | Weekly, same weekday and time | `estimated` [U] |
| **Follower conversion, per post** (extra) | Follows credited to the post ÷ reach of the post × 100. | %, two decimals | App, post insights, if shown. API: `follows`, listed for feed posts and stories, **not for Reels** [M] | Snapshots | `estimated` |

### 1.2 Notes

- **Approval rate uses the first decision only.** Changing just the planned time creates a new review, so counting every review would distort the rate. Report undecided pieces as a separate count.
- **Abandoned pieces** keep their minutes and costs, on their own line in the report. They are real work, but they do not belong to a published post.
- **Do not replace engagement with `total_interactions`.** Meta marks that metric "in development" [M].
- **Follower conversion per week is the main figure** because it also works for Reels. The per-post figure is an extra for images and carousels.

### 1.3 Sources and what is not verified

- **[M]** [Instagram Media Insights](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights) and **[U]** [Instagram Account Insights](https://developers.facebook.com/documentation/instagram-platform/api-reference/instagram-user/insights), both read on 2026-12-22.
- `viewers` and `active_follower_count` look like better choices, but Meta states that they are not available through Instagram Login, the path proposed in [INSTAGRAM_API](INSTAGRAM_API.md#1-proposed-path). `follower_count` counts new followers per day, not the total.

**Not verified:**

- No metric has been read from a real account through the API (see the [runbook](INSTAGRAM_API.md#5-test-account-runbook)).
- The labels in the Instagram app. They can differ from the API names and may change: for example, it may show "Viewers" instead of "Accounts reached". Before the baseline, write down the exact label you read for each metric and keep using that one.
- Whether the Instagram app shows follows for a single Reel. If it does, record them as `manual`.
- What `follows` measures per post. Meta's description talks about accounts following the profile and does not say how follows are credited to a post.
- Whether account `reach` over a one-week range removes duplicates across days. Until checked, read the seven-day figure in the Instagram app and never add up daily values.

## 2. Data rules

### 2.1 Every value has a source and a quality

| Source | Meaning |
| --- | --- |
| `api` | Returned by an official API. |
| `manual` | Read or measured by a person, including numbers copied from the Instagram app or a bill. |
| `synthetic` | Invented for a test or an example. Never mixed with real data. |

| Quality | Meaning |
| --- | --- |
| `actual` | Measured or counted. |
| `estimated` | Approximated, by you or by the platform. Say by whom if it is not the default in section 1. |
| `missing` | Not available. The cell stays **empty** and a reason is written down. Never `0`, never a guess. |

In the sheets below, minutes and costs are always `manual`. Elsewhere one source applies to the whole row, and the quality is the default from section 1 unless you note otherwise. An empty cell means `missing` and needs a reason. Useful reasons: `below 100 followers`, `not offered for Reels`, `snapshot missed`, `not shown yet`, `cost not reported`, `plan quota`, `reach is 0` (a rate cannot be calculated).

- A zero is valid only when the source shows zero. The API returns an empty set, not `0`, when data does not exist [M].
- **Exception, stories:** for stories created in Europe, Meta returns `0` for `replies` [M]. For an account run from Europe, record story replies as `missing`.
- Do not compare `manual` readings with `api` readings of the same metric. If the source changes during the pilot, start a new series.
- Every average states how many values it uses (`n`) and how many were missing.
- Reach counts unique accounts. **Never add reach** across posts, weeks or the two accounts.
- Correct a mistake by adding a dated note with the old value. Do not overwrite it silently.

### 2.2 Snapshots

| Snapshot | Read between **[Proposed]** | Use |
| --- | --- | --- |
| 24 h | 22 and 26 h after publication | Early signal only. Provisional: Meta data can lag by up to 48 h. |
| 72 h | 66 and 78 h | Trend check. |
| 7 days | 6.5 and 7.5 days | **The only snapshot used for conclusions.** |

- Write the real date and time of each reading. Outside the window, the snapshot is `missing` with the reason `snapshot missed`; keep the late number in the notes.
- A missed snapshot cannot be rebuilt. Media insights are lifetime totals, so reading an old post today gives today's total, not its 7-day value.
- Do not go back and "fix" a 24 h value after the lag has passed.

**Limits that affect small accounts** ([INSTAGRAM_API section 2.7](INSTAGRAM_API.md#27-insights-and-rate-limits)):

- Below 100 followers, the API does not return follower and demographic insights. The follower total on the profile is still visible, so note it by hand.
- Data can lag by up to 48 h.
- Story metrics exist for only 24 h, and stories with fewer than 5 viewers return an error. Read stories once, at 20 to 23 h **[Proposed]**. They have no 72 h or 7-day snapshot. Log them in the story table of the weekly report.
- With small numbers, one person changes a rate a lot. Always write the counts next to the percentage.

### 2.3 Money

- Store integer minor units plus a currency: EUR 12.50 is `1250 EUR`. Never add different currencies together or convert them silently.
- Record only what the provider reported. Do not calculate a cost from list prices or token counts.
- **Small AI costs:** a single request can cost less than one cent. Copy the reported decimal amount into the notes, add up the exact amounts for the post, and round once at the end. If a real cost rounds to `0`, write "below 1 minor unit".

| Situation | What to record |
| --- | --- |
| Every paid service reported a cost | The sum, `actual` |
| A paid request shows "cost unavailable" | Total empty, `missing`, reason `cost not reported`. Known parts go in the notes. |
| Only a subscription was used (for example Codex on a ChatGPT plan) | Empty, `missing`, reason `plan quota`. **Plan quota is not a zero cost.** |
| Metered services and a subscription | The metered sum, `actual`, with the note `plus plan quota` |
| No paid service and no subscription used | `0`, `actual` |

Subscriptions, storage and other shared bills go in the weekly report as they are billed. Your own working time is reported in minutes, not turned into money.

## 3. Baseline

**Why:** without it, nobody can tell whether a later result is unusual or just normal variation. The PRD also sets its missing thresholds from this baseline.

**How long [Proposed]:** 14 days of normal posting per account, covering each weekday twice, with at least 8 posts. Then wait until the last post reaches 7 days, so allow about **three weeks**. If there are fewer than 8 posts after 14 days, keep going until there are 8, up to 28 days, and then close with the real number.

**During the baseline:** work the way you would without an experiment. Do not boost posts or try new formats on purpose. A new account has no history, so the baseline describes its start; early growth is not a stable level. If an account already has posts, do not copy their current totals into the 24 h, 72 h or 7-day cells.

### 3.1 Timing the work

1. Use one stopwatch (a phone is enough). Start it when you begin a stage and stop it for breaks and waiting.
2. Write the minutes straight after the session, by stage: research, draft, media, review, publish.
3. For work shared by several posts, time the whole batch, divide it equally and mark each share `estimated`.
4. If you forgot the timer, write your best guess as `estimated`. If you cannot guess, leave it empty with a reason.
5. Track the minutes spent reading metrics and writing reports separately. They are a cost of the pilot, not of a post.

### 3.2 Account sheet (one per account)

```markdown
# Baseline: account [A/B]

- Niche:
- Account type (Business/Creator):
- Account created on:
- Baseline start / last post / closed on:
- Time zone:
- Usual posting rhythm before the pilot (or "new account"):
- Subscriptions in use (name, price in minor units, currency, period):
- Labels read in the Instagram app (reach / saves / shares / follows / followers):

| Reading | Date and time | Followers | Account reach, last 7 days | Source | Reason if empty |
| --- | --- | --- | --- | --- | --- |
| Start | | | | | |
| Week 1 | | | | | |
| Week 2 | | | | | |
| Close | | | | | |
```

### 3.3 Post sheet (one per post, during and after the baseline)

```markdown
# Post [A/B]-[number]

- Permalink:
- Media type (image/carousel/Reel) and content format:
- Topic:
- Planned time / published at / confirmed at:
- Publishing mode (manual/api) and how it was confirmed:
- First review decision (approved/changes requested) and number of reviews:
- Boosted (yes/no):
- Experiment and variant (or "baseline"):

| Minutes | Research | Draft | Media | Review | Publish | Total | Quality |
| --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | |

| Cost, minor units | Currency | Provider | Quality | Reason or note |
| --- | --- | --- | --- | --- |
| | | | | |

| Snapshot | Read at | Reach | Likes | Comments | Saves | Shares | Follows | Source | Reasons for empty cells, other notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 24 h | | | | | | | | | |
| 72 h | | | | | | | | | |
| 7 days | | | | | | | | | |
```

**Synthetic example** of one snapshot row for a Reel. These numbers are invented:

| Snapshot | Read at | Reach | Likes | Comments | Saves | Shares | Follows | Source | Reasons for empty cells, other notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 7 days | 2030-01-08 18:05 | 200 | 12 | 2 | 4 | 2 | | `synthetic` | Follows: not offered for Reels |

Engagement is 12 + 2 + 4 + 2 = 20, and the engagement rate is 20 ÷ 200 = 10.0%. Follower conversion for this post is `missing`, not 0%.

### 3.4 Baseline summary (one per account)

Fill it in when the last post has its 7-day snapshot. Use the median, because one unusual post distorts an average on so few posts.

```markdown
# Baseline summary: account [A/B]

| Metric | Median | Lowest | Highest | n | Missing |
| --- | --- | --- | --- | --- | --- |
| Time per post (minutes) | | | | | |
| Cost per post (minor units, currency) | | | | | |
| Reach at 7 days | | | | | |
| Engagement rate at 7 days | | | | | |
| Save rate at 7 days | | | | | |
| Share rate at 7 days | | | | | |
| Follower conversion per week | | | | | |

- Approval rate: [approved first time] / [decided]; undecided:
- Publishing reliability, manual: [confirmed] / [due]; api: [confirmed] / [due]
- Time and cost of abandoned pieces:
- Anything unusual in the period:
```

Keep separate rows for each media type if you posted more than one, because Reels and carousels may reach very different numbers of people.

## 4. Experiment protocol

These comparisons are **non-randomized**. Instagram decides who sees each post, and topic, day and season also differ. An experiment can show that one group of posts did better. It cannot show why, so never write that a change *caused* a result.

### 4.1 Rules

1. **Write the hypothesis first.** "On account A, carousels that open with a question will have a higher save rate than carousels that open with a statement."
2. **Change one variable.** Keep everything else as similar as you can, including media type, topic area and posting hours. If something else changed, write it down.
3. **Choose the comparison set.** Use posts from the same account, publishing the two variants alternately in the same weeks (control, variant, variant, control). Comparing with older baseline posts is a weaker fallback; say so if you use it. Never compare account A with account B as if they were two variants.
4. **Choose one primary metric before the first post.** All other metrics are secondary and can only suggest new hypotheses. Two limits apply:
   - per-post follower conversion cannot be primary if Reels are involved;
   - `time per post` and `cost per post` are valid primary metrics for a change in how you work.
5. **Set the smallest difference that matters** before the first post, using the spread seen in the baseline.
6. **Minimum number of posts [Proposed]:** 4 per variant, 8 in total, each with a 7-day value for the primary metric. If the primary metric is time or cost, use the final value of the post instead. This is what the pilot can afford, not a number that gives statistical confidence.
7. **One experiment at a time per account**, and each post belongs to only one experiment. The next one can start while the last posts of the previous one reach 7 days.

### 4.2 Stop rule

Stop when the first of these happens, and write down which one:

- both variants have the minimum number of posts with a 7-day value;
- the end date set in advance arrives (**[Proposed]** 28 days after the first post). With too few posts, the outcome is `inconclusive`;
- something makes the comparison invalid or unsafe: a policy warning, an account restriction, or a change you did not plan. The outcome is `stopped`.

Do not stop early because one variant looks better, and do not add posts because the result is disappointing.

### 4.3 Outcome wording

Compare the medians of the primary metric at 7 days (or the final values, for time and cost).

| Outcome | When | Wording to use |
| --- | --- | --- |
| `supported` | The difference is in the expected direction and at least as large as the one set in advance | "In this non-randomized comparison, [variant] had a [higher/lower] median [metric] than [control]: [x] against [y], n = [n] and [n]." |
| `not supported` | Enough posts, but the difference is smaller or goes the other way | "In this non-randomized comparison, we did not see the expected difference: [x] against [y], n = [n] and [n]." |
| `inconclusive` | Too few posts or too many missing values | "Not enough data to compare: [reason]." |
| `stopped` | Stopped for safety or validity | "Stopped on [date] because [reason]. No conclusion." |

Avoid "caused", "proved", "made", "thanks to", "boosted by" and "statistically significant". Report every experiment, including the ones that did not work.

### 4.4 Four separate records

Keep these apart, as in the [domain model](ARCHITECTURE.md#32-entities-and-invariants). Never edit one kind into another; link them by id.

| Record | What it holds | Synthetic example |
| --- | --- | --- |
| **Observation** | What was seen, with its date and source. No explanation. | O-1: "Three of the last five carousels had more saves than likes." |
| **Hypothesis** | A testable guess, written before the test. | H-1 (from O-1): "Checklists will have a higher save rate than tips." |
| **Evidence** | The numbers and snapshots of one experiment, with n, missing data and the outcome. | E-1 (tests H-1): "Median save rate 2.0% against 1.5%, n = 4 and 4, not randomized." |
| **Lesson** | What to do next, linked to its evidence, with a confidence note. | L-1 (from E-1): "Try checklists again next month. Tentative: one experiment." |

A lesson stays **tentative** until a second experiment points the same way **[Proposed]**. A later result that disagrees gets its own record; the old lesson is marked as replaced, not deleted.

### 4.5 Experiment sheet

```markdown
# Experiment [A/B]-E[number]: [short name]

**Before the first post** (written on: )
- Observation it comes from (id):
- Hypothesis (id and text):
- The one variable that changes:
- Control / variant:
- Kept the same:
- Comparison set (alternating posts / earlier posts):
- Primary metric, at 7 days:
- Smallest difference that matters:
- Minimum posts per variant:
- End date:

**Posts**
| Post | Variant | Published | Primary metric at 7 days | Quality or reason if missing |
| --- | --- | --- | --- | --- |
| | | | | |

**Result** (written on: )
- Stopped because:
- Control: median, lowest, highest, n, missing:
- Variant: median, lowest, highest, n, missing:
- Outcome (supported / not supported / inconclusive / stopped):
- Sentence, using the wording in section 4.3:
- Other things that changed or could explain it:
- Secondary metrics worth a new hypothesis:
- Evidence id / lesson id:

Non-randomized comparison. It does not show cause and effect.
```

### 4.6 Fit with the 90-day targets

The [PRD targets](PRD.md#7-success-criteria) are **aspirational**: 180 to 360 original posts, 20 experiments and 10 formats across the pilot. They are not pass or fail criteria.

- 180 posts in 90 days is 1 post per day on each account; 360 is 2 per day.
- 20 experiments × 8 posts = 160 posts, so the lower target leaves 20 posts for everything else.
- **The calendar is tighter than the post count.** Each experiment stays within one account, and a post needs 7 more days before it counts, so the last useful publishing day is about day 83. At 1 post per day on each account:
  - if the baseline is **outside** the 90 days, about 83 posts per account are usable: 10 experiments each, 20 in total, with almost no slack;
  - if the baseline is **inside** the 90 days, experiments start around day 21 and about 62 posts per account are usable: 7 experiments each, **about 14 in total**. Reaching 20 then needs more than 1 post per day.
- 10 formats does not mean 10 more experiments. An experiment can use the format as its one variable.

If the numbers do not fit, run fewer experiments. Do not lower the minimum number of posts, mix several variables or publish weaker content to reach a count. Report the count you reached.

## 5. Weekly report template

Write it on the same weekday every week. This week's posts do not have 7-day values yet, so the report separates **published this week** from **reached 7 days this week**. Only the second group supports conclusions.

In the combined column:

- add up posts, minutes, and costs in the same currency;
- for approval rate and reliability, add the counts and divide again. Do not average the two percentages;
- recalculate medians from all the posts of both accounts. Do not average the two medians;
- leave reach and reach-based rates per account.

```markdown
# Week [number]: [start date] to [end date]

Phase (baseline / experiments):
Report written on:

## Production
| | Account A | Account B | Combined |
| --- | --- | --- | --- |
| Posts published (image / carousel / Reel) | | | |
| Median time per post, minutes (n, missing) | | | |
| Total minutes on published posts | | | |
| Minutes on abandoned pieces | | | |
| Minutes on metrics and reports | | | |
| Median cost per post, minor units and currency (n, missing) | | | |
| Total reported cost, per currency | | | |
| Subscriptions and shared bills charged this week | | | |
| Approved first time / decided | | | |
| Pieces still undecided | | | |
| Confirmed / due, manual | | | |
| Confirmed / due, api | | | |

## Account results
| | Account A | Account B |
| --- | --- | --- |
| Followers at start / end | | |
| Account reach, 7 days | | |
| Follower conversion, net % | | |
| Source; reasons for empty cells | | |

## Published this week (early readings, no conclusions)
| Post | Published | Reach 24 h | Engagement 24 h | Reach 72 h | Engagement 72 h | Source |
| --- | --- | --- | --- | --- | --- | --- |
| | | | | | | |

## Stories (read once, before 24 h)
| Account | Published | Read at | Reach | Shares | Source | Reason if empty |
| --- | --- | --- | --- | --- | --- | --- |
| | | | | | | |

## Reached 7 days this week
| Post | Experiment and variant | Reach | Engagement rate | Saves (rate) | Shares (rate) | Follower conversion | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | |

## Experiments
| Id | Account | Status | Posts with a 7-day value / minimum | Outcome |
| --- | --- | --- | --- | --- |
| | | | | |

Running total: [posts] posts, [experiments] experiments closed, [formats] formats tried.

## Incidents
| When | Account | What happened | Effect on posts or data | Resolved? |
| --- | --- | --- | --- | --- |
| | | | | |
(Failed or late publication, lost approval, account warning, lost data, app problem. Write "none" if there were none.)

## Missing and estimated data
| Post or metric | Missing or estimated | Reason | Can it be avoided next week? |
| --- | --- | --- | --- |
| | | | |

## Learning
- New observations (ids):
- New hypotheses (ids):
- New evidence and lessons (ids):

## Decisions
| Decision | Based on (ids) | Decided by | Next check |
| --- | --- | --- | --- |
| | | | |

- Changes to definitions or defaults this week:
- Plan for next week:

Comparisons in this report are non-randomized. Missing values are not zeros.
```

The weekly reports, both baseline summaries and every experiment sheet are the evidence for the go/no-go report in YIN-39.

## 6. Where the real data lives

**Never in this repository**, including branches, issues, pull requests and test fixtures. The repository is public. This document contains only empty templates and examples marked synthetic.

- Copy the templates into a private folder of your own, outside any Git checkout. One subfolder per account keeps the two workspaces apart.
- Do not use SocialithOS's own data folder. SocialithOS manages it, and restoring a backup replaces its contents ([DATABASE section 6](DATABASE.md#6-backup-and-restore)). Its backup also would not include your files.
- Back the folder up. Missed or lost snapshots cannot be read again.
- Never write tokens, passwords or API keys in it. Do not record follower names, comments or messages; counts are enough.
- Do not upload the data to an AI service or share it without the owner's permission. A published case study uses figures the owner has reviewed and approved.

## 7. Open points for the owner

Nothing here has been filled in or guessed.

**Before the baseline**

1. **Do the two accounts share a niche?** (PRD section 9, question 1.) In different niches, results can only be read side by side. Even in the same niche, the accounts are not a control group for each other.
2. **Do the 90 days include the baseline?** It takes about three weeks and changes the arithmetic in [section 4.6](#46-fit-with-the-90-day-targets).
3. **What counts as a "format"?** SocialithOS has three media types (image, carousel, Reel), so the PRD target of 10 must mean content formats, such as a checklist or a tutorial. The list needs to be agreed before counting.
4. **Accept or change the [Proposed] defaults:** baseline length and minimum posts, snapshot windows, the 24 h reliability limit, 4 posts per variant, the 28-day limit, excluding boosted posts, and when a lesson stops being tentative.
5. **Where is the private data folder, and how is it backed up?**

**After the baseline**

6. **The baseline values** for each account.
7. **The thresholds the PRD leaves [TBD]** for the tracked metrics, including acceptable approval rate and publishing reliability (PRD section 7, and section 9, question 3).
8. **What result means "go" in YIN-39.** Decide it before looking at the experiment results.
