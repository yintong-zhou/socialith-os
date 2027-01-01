# Skill specification

Status: audit, pinned registry and TypeScript ports of the caption checks and the hook score implemented (YIN-47). No third-party script ever runs; see section 6.

A third-party skill is untrusted until it is audited and pinned ([SECURITY.md](SECURITY.md) T11, boundary B7 in [ARCHITECTURE.md](ARCHITECTURE.md)). This document defines what a skill is, how it is pinned, how it is audited, and records the audits.

## 1. Skill format

A skill is a directory with a `SKILL.md` file, following the Agent Skills layout used by Claude Code and Codex.

- `SKILL.md` starts with a YAML frontmatter block holding `name` (lowercase words joined by hyphens, at most 64 characters) and `description` (1 to 1024 characters). The body is Markdown instructions.
- The directory can also hold data files (JSON, Markdown) and scripts.
- SocialithOS reads only a subset of YAML: `key: value` lines and folded `key: >-` or `key: >` blocks. Any other syntax is rejected. This keeps a YAML parser out of the dependency tree, and the audited sources need nothing more.

Skill instructions are data. They can never grant a permission, approve an action, or widen a workspace scope.

## 2. Registry

[`skills/registry.json`](../skills/registry.json) pins every approved source. The schema and the verifier are in [`apps/desktop/src/main/skills/registry.ts`](../apps/desktop/src/main/skills/registry.ts).

| Field | Meaning |
| --- | --- |
| `sources[].repository`, `commit` | Upstream repository and the full 40-character commit that was audited. |
| `sources[].license`, `licenseFile`, `licenseSha256` | SPDX identifier and the hash of the license file at that commit. |
| `sources[].auditedOn` | Date of the audit. |
| `skills[].files` | sha256 of every file in the skill directory. A file that is not listed is drift. |
| `skills[].verdict`, `restrictions` | `allowed`, `restricted` or `rejected`. A restricted skill must list its restrictions. |
| `skills[].requires` | Other skills of the same source that it reads files or code from. |
| `skills[].scripts` | Runtime, imports, files read and written, network and subprocess use, and whether a JSON output mode exists. |

`verifySource(root, source)` compares a local copy with the pin. It reports a changed license, a missing or changed file, a file that is not pinned, and a frontmatter name that differs from the entry. An empty result means the copy matches.

Each pinned source is vendored under `skills/<source id>/`, with its license and only the pinned skill directories. `.gitattributes` marks these files `-text` so that a Windows checkout keeps the exact bytes. A test verifies every vendored source against the registry on every run, and other tests use a synthetic skill. `turbo.json` lists `skills/**` as a global dependency, so a changed vendored file invalidates the cached test result. To also compare with a fresh download of the pinned commit, extract it and run:

```powershell
$env:SOCIALITH_TEST_SKILL_SOURCE = '<path to the extracted checkout>'
pnpm.cmd --filter @socialith/desktop exec vitest run src/main/skills
```

### Settings page and switch

**Settings › Skills** ([YIN-79](https://linear.app/yintong/issue/YIN-79)) has two lists.

- **Used by SocialithOS** is this registry: source, commit, license, audit date, verdict, restrictions, description, content stages and current use. Stages and use are in [skills.ts](../apps/desktop/src/shared/skills.ts), and a test fails when a pinned skill has no entry or a restriction has no Italian text.
  - **Audit check.** The page compares the license and `SKILL.md` with the pin each time it opens. The packaged app ships only those files, so `verifySource` stays a check for the repository. A copy that differs is marked, its description is hidden, and MCP refuses its instructions.
  - **Switch.** Skills are on by default. Off means that no AI gets the skill's instructions through `get_skill_instructions` or its rules in a prompt, in every workspace and also in a session that is already open. The TypeScript checks of section 6 are app code and stay on, in Content Studio and as MCP tools such as `lint_caption`. The switches are stored in `disabled_skills` ([DATABASE.md](DATABASE.md)).
- **Installed in your accounts** shows the names and descriptions found in the operator's Claude and Codex folders. AI runs start with them off: Codex with `skills.include_instructions=false`, which matters because `~/.agents/skills` does not depend on `CODEX_HOME`, and Claude Code with `--safe-mode` and `--disable-slash-commands`. The Claude Code terminal has no such option. It only has its own profile, apart from the folders listed here ([ADR 0005](adr/0005-embedded-claude-code-terminal.md)). To use a skill in the app, audit it with section 4 and pin it here. What main may read is in [SECURITY.md](SECURITY.md#skill-folders-of-the-operators-accounts).

## 3. Updating a pin

A new commit is a new audit. It also makes the test of the prompt rules fail: read each new `SKILL.md` against its set in [rules.ts](../apps/desktop/src/main/skills/rules.ts), change the rules if needed, and only then the commit they name. Fetch the tarball for the exact commit into an empty directory under `.tmp/`, review the diff against the pinned commit with the checklist in section 4, update the entry and its hashes, and run the check above. Never pin a branch name or a tag alone.

## 4. Audit checklist

1. **Provenance.** Repository, owner, exact commit, and whether the copy in use matches it.
2. **License.** SPDX identifier and compatibility with redistribution. A license change requires approval.
3. **Dependencies.** Runtimes and packages a script needs. A new runtime or package requires approval.
4. **Code.** Read every script in full without running it. Record network access, subprocesses, dynamic code loading, and files read and written.
5. **Instructions.** Read every `SKILL.md` against the product invariants in `AGENTS.md`: official Meta APIs and authorized research sources only, no scraping, no fake engagement, no automated outreach, human approval for public actions, workspace isolation, and honest metrics.
6. **Verdict.** One per skill, with restrictions that the runtime must enforce or that the operator must follow.

## 5. Audits

### 5.1 instagram-agent-skill

| Item | Finding |
| --- | --- |
| Repository | [Jakeschincariol/instagram-agent-skill](https://github.com/Jakeschincariol/instagram-agent-skill) |
| Commit | `d03c56bb598be770c60b201f94237e5d1a4268a6` (2026-09-13, plugin version 1.0.0), the head of `main` on 2026-12-20 |
| License | MIT, copyright 2026 Jake Schincariol |
| Contents | 13 skills, 6 Python scripts, 3 JSON data files, a voice template |
| Runtime | `python3`, standard library only (`argparse`, `json`, `os`, `re`, `statistics`, `sys`, `textwrap`, `unicodedata`) |
| Network and subprocess | None in any script |
| Locally synced copy | The plugin copy in `~/.claude/plugins/synced/` has the same scripts and data. All 13 `SKILL.md` files differ only because the sync rewrote the folded `description` onto one line. The bodies are identical. |

**Scripts.** Each script reads a file argument or stdin and offers `--json` output. `humanize.py -o` and `swipe.py --out` write to a path the caller chooses, and `swipe.py` creates parent directories. `swipe.py` imports `hookscore.py` from `../ig-reel` by changing `sys.path`, so `ig-viral` depends on the pinned `ig-reel` files. `hooks.json` holds regular expressions that `swipe.py` compiles.

**Findings that apply to several skills.**

- Skills share state through files in `~/.claude/instagram/` (`voice.md`, `swipe.md`, `plan.md`, `log.md`). One global folder would mix the two pilot accounts and would store third-party handles outside the workspace. That state must live in the active workspace.
- Comment, reply and DM skills write drafts and tell the user to post by hand. They forbid automation and scraping. This matches the product invariants.
- `ig-viral` step 2 tells the agent to drive the user's browser on Instagram, or to use `yt-dlp` on YouTube. Agent-driven browsing is automated collection, and `AGENTS.md` allows only official Meta APIs and authorized research sources. `yt-dlp` is an unapproved dependency.

| Skill | Verdict | Restrictions |
| --- | --- | --- |
| ig-audit | restricted | Operator-supplied insights only. A missing metric stays missing, never zero. Workspace state. |
| ig-caption | restricted | Scripts never run; TypeScript ports replace them. |
| ig-carousel | restricted | Slide files are built by the application renderers (YIN-48), not ad-hoc headless Chrome, and only after the operator approves the copy. |
| ig-comment | restricted | Drafts only, posted by a human. Engagement log in the workspace. |
| ig-dm | restricted | Drafts only, sent by a human. No automated or scheduled outreach to people who did not interact first. |
| ig-human | restricted | Scripts never run; TypeScript ports replace them. |
| ig-plan | restricted | Workspace state. A plan is a draft; scheduling goes through the application. |
| ig-profile | allowed | |
| ig-reel | restricted | Scripts never run; TypeScript ports replace them. Workspace state. |
| ig-reply | restricted | Drafts only, posted by a human. |
| ig-repurpose | restricted | Pasted text or the operator's own files. A URL is fetched only through approved research sources, and its text is untrusted data. |
| ig-story | allowed | |
| ig-viral | restricted | Skip step 2: no agent-driven browsing of Instagram and no `yt-dlp`. Rank only rows the operator captured or pasted. Scripts never run; TypeScript ports replace them. Workspace state. |

No skill is rejected. All 13 `SKILL.md` files, `caption.py`, `hookscore.py`, `beats.py`, `humanize.py` and `detect.py` were read in full. `swipe.py` was screened first and read in full on 2027-01-01, before its ranking was ported (YIN-86). `slop.json` was reviewed line by line on 2026-12-20, with the findings in §6. `hooks.json` and `rubric.json` were not reviewed line by line. Two notes do not change a verdict:

- `ig-caption` states that Instagram capped hashtags at five per post on 18 December 2025, and `caption.py` enforces that limit. The claim is unverified here.
- `ig-human` rewrites stock phrasing and typography. It tells the agent never to call text undetectable, and it removes no disclosure label. Keep it that way.

### 5.2 Orca

| Item | Finding |
| --- | --- |
| Repository | [stablyai/orca](https://github.com/stablyai/orca). `https://onorca.dev/`, linked from `AGENTS.md`, redirects permanently to `https://orca.dev/`, which links this repository. |
| Pin | Release `v1.4.316`, commit `2c4d6387ff75d332e5c5189f6b1e575cd877dfef` (2026-12-20) |
| License | MIT |
| Role | Design reference only. Orca is a desktop environment that runs local coding agents with the user's own subscriptions, in chat or in a terminal. That is relevant to YIN-46 and YIN-27. Its bundled skills (`orca-cli`, `orchestration`, `orca-linear` and others) operate Orca itself and are not content skills. |
| Integration | None. No code, skill or package from Orca is used. |

Copying Orca code later, for example terminal or session handling for YIN-46, needs a new audit of the copied files and must keep the MIT notice.

## 6. Decision: instructions as data, checks as TypeScript

Approved by the owner on 2026-12-20. Python subprocesses were rejected: every user would need `python3`, and the app would gain a new subprocess boundary.

- **Scripts never run.** Each deterministic check a skill relies on is ported to TypeScript as a pure function with Zod input and output schemas. The UI calls it directly, and MCP exposes the same function as a read-only tool. Each ported source file carries the upstream copyright and MIT notice. The bundler strips that comment, so the packaged app's third-party notices file (YIN-40, YIN-41) must list instagram-agent-skill.
- **Instructions are data.** The read-only MCP tool `get_skill_instructions` uses the source ID and skill name in the registry. It checks the SHA-256 of the bytes it reads before returning the Markdown, upstream commit, verdict and restrictions. Missing or changed Markdown, unknown entries and rejected skills fail closed. The installed app ships the registry, upstream licenses and Markdown inside `app.asar`. The tool serves data from the audited copy and cannot grant any permission.
- **Results stay honest.** The ported heuristics are tuned for English; only the plain writing check has Italian rules. The UI says so, and a verdict describes the text, not its reach.

| Upstream script | Port | Status |
| --- | --- | --- |
| `ig-caption/caption.py` | `apps/desktop/src/shared/caption-lint.ts`: Content Studio caption checks and the `lint_caption` MCP tool | Done |
| `ig-reel/hookscore.py` | `apps/desktop/src/shared/hook-score.ts`: the Content Studio hook score on the first script line of a Reel, and the `score_hooks` MCP tool | Done |
| `ig-reel/beats.py` | `apps/desktop/src/shared/beat-sheet.ts`: the Content Studio beat sheet on the whole script of a Reel, at 165 words a minute with no target length, and the `time_script` MCP tool | Done |
| `ig-human/humanize.py`, `slop.json` | `apps/desktop/src/shared/humanize.ts`: the Content Studio plain writing check on the caption and the script, and the `humanize_text` MCP tool. It returns suggested text only; using it fills the field, and saving makes a normal draft revision, so approval invalidation and the audit trail still apply. | Done |
| `ig-human/detect.py` | `apps/desktop/src/shared/writing-checks.ts`: the Content Studio writing checks on the caption and the script, and the `check_writing` MCP tool. Framed as writing checks, never as an AI detector. | Done |
| `ig-viral/swipe.py` | `apps/desktop/src/shared/reels.ts`: the ranking in Research › Reels by views over the usual views of the account (YIN-86). Differences: a Reel without usual views is listed apart, where upstream falls back to the followers; `1.2M` and `11,2 mila` are read, where upstream keeps only the digits; a figure that could mean two things is refused. Not ported: the hook formulas of `hooks.json` and the output file. No MCP tool: the rows hold handles of third parties. | Done |

### Skills in the prompts

Prompts follow the editorial rules of the pinned skills, condensed in our own words ([YIN-80](https://linear.app/yintong/issue/YIN-80)). The table is `STAGE_SKILLS` in [skills.ts](../apps/desktop/src/shared/skills.ts). It is fixed: no AI picks a skill.

| Stage | Skills, in order | Run today |
| --- | --- | --- |
| Content ideas | `ig-plan` | Idea proposals without a period |
| Content ideas of a recent period | `ig-viral`, `ig-plan` | Idea proposals with a period |
| Editorial plan | `ig-plan` | Plan proposal |
| Title, description, hashtags | `ig-caption`, `ig-human` | Content fields |
| Carousel slides | `ig-carousel`, `ig-human` | Scenes and slides ([YIN-81](https://linear.app/yintong/issue/YIN-81)) |
| Reel scenes and script | `ig-reel`, `ig-human` | Scenes and slides (YIN-81) |

- **Rules.** Each set is in [rules.ts](../apps/desktop/src/main/skills/rules.ts) with the skill and the commit it was written from. A test fails when the pinned commit changes, until the set is reviewed (section 3). No skill file is loaded into a prompt, `ig-viral` step 2 stays barred and `hooks.json` is not used. From `ig-viral` the prompt takes how to judge a source (a figure against what the account usually gets, and the size of the sample) and what to take from it (the structure, never the wording). The signals come from a web search, not from Instagram. The only ranking is the one of the Reels the operator collects, and code does it. When the operator picks some of them for a run, the rule to take the structure and never the wording is in the prompt whatever skills are on.
- **One run.** The skills of a stage apply in one prompt, in order. `ig-human` is not a second AI call.
- **Format and language.** The first line of a caption is the hook and opens on the most surprising fact of the brief, except for a Reel, whose video already has a hook. The plain writing rules exist for English and for Italian.
- **Left out on purpose.** The posting quotas of `ig-plan`, because the cadence comes from the brief, and every claim about reach. Upstream's `{{your number}}` placeholders, because the renderer would print them.
- **The renderer sets the frame.** It shows a Reel scene for three seconds, or longer with a voice, and draws at most four, and at most eight slides, not ten. So `ig-reel` splits in two: rules for the text on screen, and rules for the script that the operator films. The spoken text of each scene ([ADR 0010](adr/0010-reel-voice-over.md)) follows only the first set, because the length in the second is for a whole filmed Reel.
- **Off means editorial rules only.** What the app checks in an answer, the ban on invented facts and the ban on promises of reach stay in the prompt whatever skills are on.
- **Seen before, recorded after.** Each panel lists the skills of its run with the switch of **Settings › Skills**, which applies to every workspace. Main reads the switches once when the run starts, writes the prompt with them and records the same names in `run_history`.

Porting notes: Python counts code points and treats `\b`, `\w` and `\d` as Unicode, while JavaScript does not. The ports count with `Array.from` and use Unicode property classes, and the tests cover accented words and emoji. Review `hooks.json` line by line before a port ships it as data. `hookscore.py` does not read `hooks.json`; only `swipe.py` compiles its patterns, so that review waits until a hook formula classifier is scoped.

The hook score keeps two upstream quirks for parity, as the owner confirmed on 2026-12-20, and its tests pin them. Weak openers match by prefix, so "Someone" counts as "so" and "Your" as "yo". The proper-noun test for the payload word can never match, so a name is never the payload. Fixing either one is a deliberate deviation from upstream and must update the tests and this note.

The beat sheet keeps upstream behaviour for parity too, and its tests pin it. `beats.py` reads no data file.

- Words are ASCII tokens, as in the hook score, so Italian scripts are undercounted: "è" is not a word, and "Caffè2" counts as two.
- Labels and flags compare the rounded start and duration. The port rounds like Python's `round`, with exact ties to even.
- A capitalized first word is never concrete, but a sentence start inside a merged beat is.
- "$18,000" counts as two concrete markers.
- A run of abstract beats is noted once and names only its first three beats.
- A one-beat script is both hook and call to action, and it always loops.

In Content Studio the plain writing check also reads the title and the description that the AI wrote, before they reach the draft, and the text of every scene and slide in the render form. There it appears only when it finds something. It never changes a field without a click.

The humanizer deviates from upstream, as the owner approved on 2026-12-20, because upstream rewrote text in ways that damage it. The lexicon is a typed constant in `humanize.ts`, not loaded from JSON, and its tests pin each deviation.

- **Emoji stay whole.** Upstream deletes every zero-width joiner, tag character and other format character, which splits ZWJ emoji (a family becomes three people) and subdivision flags. The port keeps those characters inside ZWJ sequences and well-formed subdivision flags and deletes them everywhere else, so hidden tag text is still removed.
- **Calls to action are reported, not deleted.** Upstream deletes "save this for later", "follow for more", "hit follow for more", "share this with someone who needs it", "let me know in the comments", "drop a comment below", "what are your thoughts?", "tag someone who needs this" and "double tap if", so a cleaned caption can fail the caption check's one call to action. The `followBait` structure now also matches the phrases it missed, and "what are your thoughts?" is reported by `engagementBait`.
- **Swaps that change meaning are removed:** landscape, journey, harness, foster, arsenal, ecosystem, tapestry, north star, empower, unlock, vital, bespoke, stunning and iconic. So are "underscore" and "underscores" (the `_` character) and "hack" (the verb, as in "hack my account").
- **Swaps that break grammar are removed or fixed.**
  - "no-brainer" and "must-have" are removed ("a obvious", "a worth having").
  - "secret sauce" becomes "method", not "the actual method".
  - "most importantly" becomes "above all" and "most notably" becomes "especially", instead of "most," and "most".
  - Phrases keep the article in agreement: "a crucial", "a captivating", "an invaluable", "an ultimate guide", "a myriad of", "a plethora of" and "a synergy".
  - "skyrocket" becomes "grow", not "raise", which needs an object.
  - A deleted sentence opener no longer leaves "great. , it": the cleanup drops the orphaned comma.
- **Italian words are left alone.** "innovative", "elevate", "curate" and "facilitate" are also Italian words, and drafts have no language field to tell them apart, so they are removed.
- **Clean text comes back unchanged.** Upstream runs its comma cleanups, its punctuation and spacing cleanup and its capital restoration on every text, so "Thanks,\nJake" loses its comma, "." spacer lines disappear and "vs. the" becomes "vs. The". The port runs the comma cleanups only after a dash was replaced, the other cleanup only after a dash or a lexicon swap, and the capital restoration only after a lexicon deletion.
- **Italian rules are our own** (YIN-80), in `ITALIAN_LEXICON` and `ITALIAN_STRUCTURES`. They run on every text, because no entry can appear in English, so no draft needs a language field.
  - A swap replaces a whole phrase, keeps gender and number, or deletes a sentence opener: "al fine di" becomes "per", "un game changer" becomes "un punto di svolta". What could break a sentence is left alone, such as "innovativo" (agreement), "cruciale" ("di cruciale importanza") and "non è un segreto che" (it can take the subjunctive).
  - The structure ids are the same as in English, so the writing checks count them too.
  - The capital restoration also handles accented letters, because a sentence can start with "è".
  - An English loanword in an Italian text can still be swapped by the English lexicon.
- **"you're welcome" is kept,** because the skill also covers replies and DMs.
- **Structure fixes are app strings in EN and IT.** The hashtag wall starts past the caption check's limit of 5, not at 5, and its fix no longer mentions LinkedIn. The model self-reference fix says to keep any AI-use disclosure, instead of "Delete the sentence".
- **Output and parity.** The report uses ids and counts, not English sentences. The suggestion is trimmed without the newline the CLI appends. Line anchors and `\s` follow JavaScript, which differs from Python only for rare separators such as a lone `\r` or U+0085. Kept from upstream: when a deletion triggers the capital restoration, it capitalizes every lower-case sentence start, including one after "...".

The writing checks only score, so they keep upstream behaviour for parity, and their tests pin it. They deviate only where the framing or an approved humanizer change requires it.

- **Framing.** Upstream calls itself an AI detection panel with a "human score" and PASS, REVIEW or FLAGGED. The port names five writing checks (sentence variety, specifics, stock phrases, typography, voice) with the caption checks' `ready`, `review` or `fix` verdict. The UI says the checks describe how the text reads, not who or what wrote it.
- **The stock phrase list stays upstream's,** counted term by term on the raw text, so "delve into" also counts as "delve" and terms the humanizer no longer swaps still count. "what are your thoughts?" only matches before a word character, as Python's `\b` does.
- **Typography ignores format characters inside emoji sequences,** as the humanizer does. Upstream counts every one at weight 4, so one family emoji in a short caption scored 0.
- **Voice counts the port's structure patterns,** so the hashtag wall starts past 5 and the wider call-to-action pattern applies.
- **Short texts.** Under 25 words, specifics and voice score a neutral 50; under 4 sentences of 3 or more words, sentence variety does. A 50 keeps the verdict from ever being `ready`, so the output marks those checks `tooShort`, and the UI shows a dash instead of their score and no verdict until every check can measure.
- **Kept from upstream:**
  - words are `[A-Za-z']`, so "don’t" with a curly apostrophe is not a contraction, and its apostrophe also counts in typography;
  - "$18,000" counts as two number markers;
  - a repeated name counts once.
- Python's `statistics` module sums exactly, while the port sums in floating point, so an unrounded score can differ in its last digit.

The Codex adapter keeps `skills.include_instructions=false` (SECURITY.md T10). A client can read skill instructions through MCP only with an explicit grant for `get_skill_instructions`. Existing grants keep their original tool lists. Restrictions accompany the Markdown as data. Available operations remain subject to the application's grants and approvals.

## 7. Not covered yet

- Runtime enforcement of restrictions that depend on capabilities outside the application.
- Search terms in the Content Studio checks. `lint_caption` accepts them; the UI does not ask for them yet.
- Speaking rate and target length in the Content Studio beat sheet. `time_script` accepts them; the UI uses 165 words a minute and no target.
- Workspace-scoped storage for skill state.
- A repeatable re-pin script. Section 3 is a manual procedure for now.
