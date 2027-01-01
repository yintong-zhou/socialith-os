# Local agent runtime

[ADR 0003](adr/0003-local-agent-integration.md) selects the official Codex App Server over stdio for the local pilot. [ADR 0005](adr/0005-embedded-claude-code-terminal.md) embeds the unmodified Claude Code CLI in a terminal, on the user's own Claude subscription. [ADR 0007](adr/0007-app-driven-claude-code-runs.md) lets the app run Claude models on that subscription, for the personal pilot. Claude Code can also run in the user's own terminal as a SocialithOS MCP client. [MCP client setup](MCP_SPEC.md#3-connect-a-client).

## Codex adapter

The main-process entry point is [runWorkspaceCodexTurn](../apps/desktop/src/main/agents/codex.ts). The caller supplies an authorized workspace ID, the absolute path to the user-installed native Codex binary, and a dedicated Codex home outside the repository. Use a separate home for this adapter so it can keep its own login and configuration. Let the official CLI complete ChatGPT sign-in in that home with OS keyring storage. SocialithOS checks the account type through App Server.

Each call opens its own process. Passing a prompt starts an ephemeral turn and streams assistant text to the caller. Omitting the prompt checks configuration and account status without starting a thread. Pass an AbortSignal to cancel. The deadline defaults to 120 seconds. Cancellation or timeout interrupts the turn when its ID is known. The adapter closes the process and applies a bounded shutdown grace period.

Pass `mcpTools` with the operator-approved tool names to give a turn MCP access to the authorized workspace. An empty list, the default, opens no listener. The adapter opens an IPv4 loopback listener on an assigned port, issues a client grant for exactly those tools and passes its bearer token through the child process environment. The endpoint, grant and token are scoped to this call. The grant and every tool call are recorded in `agent_audit_events` under the turn's client ID ([MCP_SPEC](MCP_SPEC.md)). SocialithOS validates the effective MCP configuration before sending input and closes the listener when the call ends.

A turn with an explicit `model` first sends `model/list` on the same process. If the profile does not list that model, or the model does not support the requested `effort`, the turn ends as `model_unavailable` before a thread starts. The adapter never falls back to another model or effort. A turn without a model uses the Codex default and skips this check.

Pass `image` for a turn that may use the image tool, and no other ([ADR 0011](adr/0011-ai-images-with-codex.md)). It excludes `mcpTools`. See [AI images](#ai-images).

## Claude Code adapter

The main-process entry point is [runClaudeTurn](../apps/desktop/src/main/agents/claude-turn.ts) ([ADR 0007](adr/0007-app-driven-claude-code-runs.md)). It runs the official CLI in print mode on the dedicated `claude-home` profile and returns the same statuses as the Codex adapter, plus `rate_limited` when the plan's limit is reached.

- **Structured runs only.** Each call opens its own process and returns one answer for a JSON schema. MCP tools and free-form prompts are refused.
- **Start checks.** `claude auth status --json` must report a first-party subscription login. The run then has to report no API key and no tool beyond the structured answer and, for research, `WebSearch`.
- **Model list.** The CLI answers an `initialize` request with the models and effort levels of the account, without running a model. Omitting the prompt stops there. An explicit model or effort that is not listed ends the call as `model_unavailable` before the prompt is sent.
- **Slot and cancellation.** Codex and Claude Code each have one slot, so both can run at the same time. `registerAgent` sends a turn to the CLI named in its `provider` option. Cancel and timeout kill the process.
- **Packaged builds** answer `unavailable` unless the app starts with `SOCIALITH_CLAUDE_TERMINAL=1`.

## Runs and page changes

A run goes on when the operator opens another page, section, tab or workspace. The page that started it stays mounted, hidden, and shows the result when it is opened again. Only **Cancel**, closing the window or the deadline ends the run.

- **What is kept.** A page left with a run in progress, results not used yet or unsaved edits ([kept-pages.tsx](../apps/desktop/src/renderer/src/components/layout/kept-pages.tsx)). Every other page is unmounted and loads fresh data on the next visit. A kept page reads its saved data again when it is shown.
- **Where it lives.** In the window's memory only. Closing the app loses runs, unused results and unsaved edits.
- **One draft at a time.** Opening another draft in Content Studio still ends the run of the current one, so the app asks first.
- **Slots are unchanged.** Each CLI still runs one turn at a time. A second run, or a model list, answers `busy` while another page is using that CLI.
- **Plan proposal.** The dialog blocks the rest of the app, so **Continue in background** closes it and keeps the run.
- **Not kept.** Model lists that load in a page with nothing else in progress. They run no model and load again.

## Run progress and history

[YIN-78](https://linear.app/yintong/issue/YIN-78). Every AI run and every render goes through the tracker in main ([run-tracker.ts](../apps/desktop/src/main/services/run-tracker.ts)) under the id the renderer chose. It publishes the whole state of the run on each change, cancels it, and saves one row in [run_history](DATABASE.md#4-schema) at the end. The types and the step codes are in [shared/activity.ts](../apps/desktop/src/shared/activity.ts); the texts are in the i18n catalogs. A failure of the tracker never fails the run.

| Provider | What the app can see |
| --- | --- |
| Codex | Start, each web search and opened page, the first words of the answer. |
| Claude Code | Start, each web search, the finished answer. Between two messages of the CLI there is no sign of life. |
| OpenRouter | The confirmation and the request. Nothing until the answer arrives. |
| ElevenLabs | The confirmation and the request. Nothing until the recording arrives, and no cancel after the request is sent. |
| Render | Every slide or frame, then encoding and saving. |

- **No percentage for AI runs.** No provider reports one. The panel shows elapsed time and, after three completed runs of the same kind and model, their median as an estimate. The wait for the operator's confirmation is left out of it.
- **Quiet runs.** After a minute without a sign of life the panel says so. It does not claim that the run is stuck.
- **Cancel** works in every phase, also before the CLI starts and while the paid confirmation is open. A run with several models returns what the others had already finished.
- **Outcomes.** `refused` means the work never began: a busy slot, a declined confirmation, a missing setup. It leaves no history.
- **Skills.** A run of a stage with skills records the ones its prompt followed. The panel and the Activity list show them.
- **Several models.** Each step carries its model. The history has one row for the whole run, without an estimate.
- **Not followed:** model lists, sign-in checks and the Claude Code terminal.

## Default models

**Settings › AI providers › Default models** ([YIN-67](https://linear.app/yintong/issue/YIN-67)) stores one default per provider: a model and an optional reasoning effort for Codex and for Claude Code, a model for OpenRouter. Without a saved default, Codex uses its own default model, the Claude Code picker starts on the model the CLI recommends, and the OpenRouter picker starts on the first model in its list. Main keeps them in `ai-defaults.json` in the app data folder ([ai-defaults.ts](../apps/desktop/src/main/services/ai-defaults.ts)), separate from `agent-settings.json`. A missing file or invalid content means no defaults; an invalid entry is dropped without affecting the others. Any other read error fails the request, so a run never silently uses another model and a save never overwrites the saved entries. The file holds no secrets.

**Models by section** ([YIN-68](https://linear.app/yintong/issue/YIN-68)), in the same card and file, optionally overrides the default for one section. `SECTION_PROVIDERS` in [shared/ai-defaults.ts](../apps/desktop/src/shared/ai-defaults.ts) is the only list of sections and of the providers each one supports. The schema built from it makes main refuse any other provider. `sectionChoice` in the same file resolves the effective choice for main and the renderer: the override, else the default of the section's first provider.

| Section | Providers | Where the choice applies |
| --- | --- | --- |
| Research | Codex, Claude Code | Main applies it to every competitor search, also the one of the [guided card](#guided-card) in Strategy, to [idea proposals](#idea-proposals) and to [brand research](#brand-research). The page shows the model in use and links to Settings. |
| Content Studio | Codex, Claude Code, OpenRouter | The picker starts from it, in Content Studio and in **Propose plan** ([Plan proposal](#plan-proposal)). |
| Strategy | Codex, Claude Code, OpenRouter | It sets the starting provider and model of the single author, and the suggestion of the [guided card](#guided-card) runs on it. Panel mode stays Codex and OpenRouter: there it sets the author on the same provider; the other author starts from its own provider default. The critic always starts from the provider defaults. |
| Log troubleshooting | Codex, Claude Code, OpenRouter | The advice panel in **Settings › Logs** starts from it. |

The conversation component is not mounted, so it has no section: its turns keep the Codex default.

- **Pickers** in Content Studio, **Propose plan**, Strategy and Logs change a single run. Only Settings saves a choice. An OpenRouter model can also be typed as its exact ID (`vendor/model:free`), here and in Settings. The field only picks a model of the loaded list: any other ID is refused and the choice stays, because main never runs a model without a known price. A saved model or effort that the loaded list does not offer stays selected, marked as not available, and generation is blocked until the operator chooses another one.
- **In Settings**, the Codex and Claude Code lists load only when the operator asks for them: they need a workspace and take the single session slot of their CLI, and leaving the section cancels them. The OpenRouter list loads on its own when the page opens and after the key changes, only while a key is saved. The section rows reuse those lists. Changing the model resets the effort.
- A saved choice never changes billing on its own. A Claude Code or OpenRouter default alone moves no section to that provider, a section uses it only when the operator chooses it there, and every paid run still needs main's confirmation window ([ADR 0008](adr/0008-app-styled-confirmation-window.md)).

## Competitor research

Research has four tabs: **Ideas**, **Competitors**, **Reels** and **Product name**. The first three belong to the active workspace. **Reels** uses no AI ([below](#collected-reels)). The others use the configured Codex executable and dedicated profile. **Find competitors**, in the Competitors tab, sends the entered niche and UI language in an ephemeral turn with no workspace tools. This turn enables Codex's [cached web search](https://learn.chatgpt.com/docs/config-file/config-basic) over its pre-indexed results. Browser and shell tools stay disabled. Research and chat share the session slot and cancellation mechanism. The research deadline is five minutes. The turn uses the [Research model, else the Codex default](#default-models). With a Claude Code model, the run uses Claude Code's live web search instead of the cached index.

The app requires a completed search event and validates the [structured answer](https://learn.chatgpt.com/docs/app-server) before saving up to 20 candidates to the selected workspace. A source URL that also appeared in an indexed open-page or find-in-page action, or in Claude Code's search results, is labeled in the table. The other links are labeled as suggestions from the AI. The AI can miscopy one, for example by correcting a typo in the address, and then the page does not open. The prompts of all web searches forbid it, but the app cannot repair it: Codex reports only the pages it opens, not its results. The operator checks whether the pages support the claims. Empty, failed and cancelled searches do not create a comparison.

## Idea proposals

**Propose ideas** in Research › Ideas ([YIN-74](https://linear.app/yintong/issue/YIN-74)) suggests up to 10 content ideas for the active workspace, in the same kind of turn as competitor research: Research model, web search, no workspace tools, shared session slot, five-minute deadline. The code is [propose-ideas.ts](../apps/desktop/src/main/services/propose-ideas.ts).

- **Period.** 7, 15 or 30 days, or no limit. The panel starts at 30 days. With a period the same turn also returns up to 5 signals: what dated web sources say is spreading in the niche, shown above the ideas. The prompt asks for things that happened within the period, for pages of different sites and for the market of the account, which the AI reads from the brief because the brief has no field for it. Without a period the run looks for ideas of any age, as before.
- **Competitors.** The operator can add a comparison saved in the same workspace, so that the ideas look for what those accounts cover little or for another angle. The panel starts from the one linked to the brief, else from the newest one on the same niche, else from none. Main refuses a comparison of another workspace before any turn starts.
- **Reels.** The operator can pick up to 10 [collected Reels](#collected-reels) that have a multiple; none is picked at the start. The AI is asked to build at least half of the titles on the structure of their openings, never the wording, and to name the opening that each title follows. The idea shows it. It is what the AI says, so main checks only that the opening is one of those sent. They are not a source: each idea still needs its own web page. Main refuses a Reel of another workspace, or one without a multiple, before any turn starts.
- **What is sent.** The renderer passes only the workspace, the period, the ID of the comparison, the IDs of the Reels and the language. Main reads the brief's niche, audience, positioning and pillars, and the titles of all existing ideas, archived ones too, newest first. From the comparison it sends up to 10 competitors, direct ones first, with name, relevance and shortened audience and offer; their evidence and source URLs stay in the app. From each picked Reel it sends the opening line, cut at 330 characters, the views, the usual views and the multiple; the account, the link, the followers and the date stay in the app. The opening goes as the operator wrote it, so a name inside it is sent too. With a period it adds the first and the last day. What does not fit the turn limit is left out: first the oldest titles, then the last competitors, never a picked Reel. The panel lists all this before the run. A missing or No-go brief blocks it.
- **What is accepted.** Each idea needs a one-line title, a pillar copied exactly from the brief, a known kind, evidence and an HTTPS source. Other rows are dropped, and so are titles already in the backlog, including the ones that were not sent. An answer without a search is rejected. With a period, every signal and every idea also needs the date of its source: main drops a row without a valid one and a row outside the period. If one of the two lists has no usable row, the other is still shown. The date is what the AI read on the page, so it is a claim to check, not a fact. Source labels work as in the competitor table, and the operator checks the pages.
- **Kinds.** Teach, opinion, proof, story and offer. The panel marks the last three as needing the operator's own facts, which the AI is told not to invent.
- **Post type.** The AI suggests image, carousel or Reel for each idea, with a one-line reason ([YIN-87](https://linear.app/yintong/issue/YIN-87)). The prompt asks it to choose by what the idea has to show, and never to say that a type performs better. It is a suggestion, not a measure. A missing or unknown type leaves the idea without one. The operator can change or clear it under **Edit**; the reason then disappears, because it was about the other type. The saved type is where the draft starts in Content Studio, unless a plan slot sets its own, and it goes into a [plan proposal](#plan-proposal).
- **Skills.** The prompt follows rules taken from `ig-plan`, and with a period also from `ig-viral`, unless the operator turned them off ([SKILL_SPEC.md](SKILL_SPEC.md#skills-in-the-prompts)).
- **Nothing is saved by AI.** Proposals and signals live in the panel's memory. Signals stay until another search completes, so a run that fails or is cancelled does not remove them. The operator edits, saves or discards each idea, and saving goes through the same call as an idea added by hand. The post type is saved with the idea. Its reason, the kind, the pillar, the source date and the opening that the title follows are not. `evidence` is asked to hold only what the source says, because [content generation](#content-fields) and later prompts read it.
- **Source check.** An AI can miswrite the address of a real page, also when the prompt asks it to copy the address ([YIN-88](https://linear.app/yintong/issue/YIN-88)). After a completed run the app asks each source site whether the page exists, and marks the idea or signal when the answer is 404 or 410. Any other outcome shows nothing, because many sites refuse automated requests: no mark does not mean that the page was found, and a page that exists can still say something else. The check never changes an address and never removes an idea. It runs after the results are shown, once per run, and the panel announces it before the search. The limits on these requests are in [SECURITY.md](SECURITY.md#5-threats-and-mitigations) (T22). The code is [source-check.ts](../apps/desktop/src/main/services/source-check.ts).
- **Known limits.** The source check misses a site that answers a wrong address with its home page or with a normal page that says "not found", and skips an address with a query. It does not cover saved ideas, competitors or brand research. The search reads web pages. It does not measure how posts perform on Instagram: it can only report that a source says something is spreading, and the prompt forbids estimates. Main checks the date of the page, not of the trend: the prompt asks to leave out reviews of a whole year, but one that the AI sends anyway passes. Variety of sources and market are also only asked for, not checked. The app ranks only the Reels that the operator collects by hand. Codex searches a cached index that can be days behind, so a short period may find little there; Claude Code searches live.
- **Product name is not used.** A brand check belongs to the local profile and compares names of products, not content, so it does not feed the ideas of a workspace.

## Collected Reels

Research › **Reels** ([YIN-86](https://linear.app/yintong/issue/YIN-86)) ranks Reels of other accounts by how far they beat the usual views of their own account. No AI takes part, and the app reads nothing from Instagram: the operator reads the figures there and types them, or pastes rows from a spreadsheet. The code is [reels.ts](../apps/desktop/src/shared/reels.ts), a port of `swipe.py` ([SKILL_SPEC.md](SKILL_SPEC.md#6-decision-instructions-as-data-checks-as-typescript)).

- **Multiple.** Views divided by the usual views, which are the median of the recent Reels of the account. 3 or more is a signal, less than 1.5 a normal day for that account. The comparison uses the exact value, and the page rounds it down to a tenth. A Reel without usual views is listed apart and has no multiple. Followers are context only.
- **Small samples.** The page always shows how many Reels and accounts the ranking rests on. Below 40 ranked Reels or 6 accounts it warns that they are too few to conclude anything.
- **Entry.** One Reel at a time, or up to 500 tab-separated rows, with or without a line of column names, which holds for the rows below it. When such a line lacks the account, the views or the opening, no row is read, because in the default order a figure could take the place of another. Columns with an unknown name are listed as left out. A preview names each row it cannot read and why, and leaves out a Reel that is already saved. A figure that could mean two things, such as `1.234,5`, is refused. Dates are `YYYY-MM-DD`.
- **Known limit.** The figures are what the operator entered, and the app cannot check them. One date covers them all: the last time one of them was entered or changed. Views keep growing after it.

## Brand research

Research › **Product name** ([YIN-5](https://linear.app/yintong/issue/YIN-5)) checks a candidate product name. It belongs to the local profile, so it works before any workspace exists. The operator enters the name and what the product does. Only those two texts and the UI language go to the AI, in the same kind of turn as competitor research: Research model, web search, no workspace tools, shared session slot, five-minute deadline. The code is [brand-research.ts](../apps/desktop/src/main/services/brand-research.ts).

- **No workspace.** The turn carries no workspace ID. Main refuses MCP tools in such a turn before it starts a process, and never picks a workspace on its own. The renderer's chat still needs one.
- **Answer.** Up to 20 competing products (open source, SaaS or other) and up to 20 similar names, each with an HTTPS source. Rows without a valid source are dropped. A search that finds nothing is saved too, because the operator still records the lookups and the decision. If every row of a list is invalid, nothing is saved.
- **Lookups are manual.** Domain, Instagram, GitHub and the trademark registers open in the browser, and the operator records *Not checked*, *No conflict found* or *Conflict found*. The registers block automated access ([TRADEMARK.md](legal/TRADEMARK.md)) and Instagram is not scraped.
- **Decision.** Keep or drop the name, with a note. It is operator-only: no AI or MCP path sets the lookups or the decision, and MCP cannot read a check. The page says that this is preliminary research, not a trademark clearance.
- **Known limit.** The model lists in Settings still need a workspace. Without one, brand research runs on the saved Research choice, else on the Codex default.

## Content fields

Content Studio's **Generate with AI** panel ([YIN-64](https://linear.app/yintong/issue/YIN-64/generate-titles-descriptions-and-hashtags-with-ai)) uses the same executables, profiles and session slots, or [OpenRouter](#openrouter). Opening the panel lists the models of Codex and Claude Code with one call each and no prompt, and those of OpenRouter when a key is saved, so the operator can pick a visible model and, when the model offers more than one, a reasoning effort. Listing models starts no thread and uses no plan quota.

**Generate all** and each field's **Regenerate** start an ephemeral turn with no workspace tools and web search disabled. The turn passes the chosen `model`, `effort` and an `outputSchema` with only the requested fields. The prompt carries the draft's caption and script as quoted data, the format, the tone of voice, the UI language and the current field values, so one regenerated field stays consistent with the others. When a requested field already has text, the prompt asks for a clearly different version of it, and the panel says so if the model still returns the same text. It also carries up to three pieces of workspace context ([YIN-71](https://linear.app/yintong/issue/YIN-71), [YIN-75](https://linear.app/yintong/issue/YIN-75)), quoted as data too:

- **Niche brief:** niche, audience, positioning, voice and pillars. The brief's voice leads, must be heard in at least one sentence, and the selected tone only shades it. A brief marked No-go is left out. Its formats, assessment, decision and competitors are never sent.
- **Linked idea:** title and evidence, for topic and angle. The prompt forbids copying its wording or presenting its numbers as the account's own. The source URL is never sent.
- **Planned slot:** the angle of the slot the draft fills, with its pillar and recurring format when it has them. The angle is what the post is about. The prompt says that the plan is not a source of facts.

**Images of the post** ([YIN-76](https://linear.app/yintong/issue/YIN-76)): with **Let the AI look at the images**, off by default for each draft, the turn also carries up to 10 images of the draft, in the order of the post. Videos are never sent. The renderer passes only the asset IDs. Main reads each file from the active workspace, checks its hash and type, refuses files over 32 MiB or 64 megapixels before decoding them, and sends an upright JPEG copy of at most 1,568 pixels per side. Encoding the copy again leaves out the metadata of the file, such as the location of a photo. The prompt treats text inside an image as data, and asks not to name people, places or brands that nothing in the post names. The images are input of the turn: no file or image tool is enabled. OpenRouter gets text only: the switch is off with it, and main refuses such a request. A Codex model that lists no image input is refused before the turn starts, because Codex would drop the images and answer anyway.

With a linked idea, a planned slot or chosen images, the caption and script may be empty. The panel opens by itself for a slot whose draft has no text yet; that only lists the models.

The renderer passes only the IDs of the idea and of the slot. Main reads everything from the active workspace and refuses an idea or a slot of another one. The panel lists what goes to the AI before the operator generates. Text that would push the prompt past the 16,384-character turn limit is cut from the end: first the idea's evidence, then the draft, typically the tail of a long Reel script. Only if heavy escaping still leaves it too long are the current field values shortened. The niche brief is never cut. The deadline is five minutes, as for research, because higher reasoning efforts take longer. Main validates the answer before returning it:

- The title is the caption's first line: one line of at most 125 characters, not starting with `#` or `@`.
- The description has at most 1,800 characters, which leaves room for the title and hashtags in one 2,200-character caption.
- Hashtags are deduplicated, limited to the characters caption-lint counts and capped at Instagram's limit of five (`CAPTION_HASHTAG_LIMIT`).

The prompt follows the rules of `ig-caption` and then `ig-human`, unless the operator turned them off ([SKILL_SPEC.md](SKILL_SPEC.md#skills-in-the-prompts)). The plain writing check then reads the title and the description and suggests changes; only the operator's click changes a field.

Suggestions live in the panel's memory. **Apply to caption** only fills the caption field. Saving a revision is the write, and approval stays in the editorial review. The prompt forbids invented facts and promises of reach.

Claude Code can also work as an MCP client: the operator runs it with MCP access to the workspace, grants `get_draft` and `update_draft`, and asks it to write into a saved draft's caption. `update_draft` takes the ID of the version that Claude Code read. It adds a version, which Content Studio reports as a newer version, and is refused if the draft changed in the meantime.

## AI images

**Create an image with AI** in Content Studio ([YIN-76](https://linear.app/yintong/issue/YIN-76), [ADR 0011](adr/0011-ai-images-with-codex.md)) makes a new image, or a changed copy of an image of the workspace. Only Codex can do it, on the ChatGPT plan: with another provider selected, the panel says so and starts nothing.

- **What is sent.** The text of the panel, the format of the post and, for a change, the chosen image, reduced as for [the images of a post](#content-fields). **Fill in from this draft** writes the caption and the angle of the planned post into an empty text. It uses no AI.
- **The turn.** [content-ai-ipc.ts](../apps/desktop/src/main/content-ai-ipc.ts) runs it in the Codex slot, with a deadline of five minutes, and the tracker follows it as the kind `image`. The prompt asks for 4:5, or 9:16 for a Reel, because the tool has no size setting.
- **The result.** [image-generation.ts](../apps/desktop/src/main/services/image-generation.ts) checks the file and stores it as a new asset, with its text, model and source image. It joins the draft only when the operator adds it. Without a usable image nothing is saved, whatever the model says.
- **Statuses.** `rate_limited` when the plan has no images left, `invalid_result` without a usable image, `image_too_large` when the source is over 32 MiB or 64 megapixels.
- **Known limits.** The operator has to look at the result: in a test the model added a fake mark to a pan. Saving the draft or opening another page does not end the run, but opening another draft does, so the app asks first.

## Scenes and slides

**Write the scenes with AI** and **Write the slides with AI** in the render form of Content Studio ([YIN-81](https://linear.app/yintong/issue/YIN-81)) fill in the topic label and the panels that the local renderer draws. The turn is the one of the content fields: the Content Studio model choice, OpenRouter included, no workspace tools, web search off, the same session slots, cancellation and five-minute deadline. Main runs [scenes.ts](../apps/desktop/src/main/services/scenes.ts).

- **What is sent.** The draft's caption and script, the niche brief, the linked idea and the planned slot, read and limited as for the content fields, and the text now in the form when there is some. Images and the background of the render are not sent.
- **Limits of the renderer.** A Reel has 2 to 4 scenes of three seconds, or longer with a voice, a carousel 2 to 8 slides. The prompt asks for texts well under the limits of the form, sized to fit every template. Main checks the answer against the form's limits. One text over them, or a wrong number of panels, makes the whole answer unusable: dropping a panel would drop the ending.
- **Script.** For a Reel whose draft has no script, the same turn also writes one to read aloud, for the operator who films the Reel instead. The panel shows it, and only **Use as draft script** puts it in the draft.
- **Voice-over text.** A switch for Reels, off at first, adds a spoken text of up to 120 characters to each scene ([ADR 0010](adr/0010-reel-voice-over.md)). The AI then writes it with the scenes, 10 to 12 words each, instead of the separate script. The operator can edit it, and **Use as draft script** joins the texts into the draft's script. A Reel is silent until these texts have a recording ([Reel voice](#reel-voice)).
- **Nothing is saved.** The answer replaces the text of the form, which is locked during the run and stays as it was if the run fails. The operator edits it and starts the render. Opening another draft first asks about text that is not rendered yet, and about spoken text that is neither in the draft nor in a Reel.

The prompt follows `ig-reel` or `ig-carousel` and then `ig-human`, unless the operator turned them off ([SKILL_SPEC.md](SKILL_SPEC.md#skills-in-the-prompts)).

## Reel voice

With the voice-over switch on, **Create the voice** sends the spoken texts to ElevenLabs and puts the recording in the next render ([ADR 0010](adr/0010-reel-voice-over.md)). It is paid, on the operator's own account and key. Main runs [voice-ipc.ts](../apps/desktop/src/main/voice-ipc.ts) and [elevenlabs.ts](../apps/desktop/src/main/agents/elevenlabs.ts). It was tested with a simulated provider only: no real request has been made yet.

- **Key.** Set in **Settings › AI providers**, with the rules of the OpenRouter key. It needs two permissions: text to speech, and reading the voices. Without a confirmation the app uses it only to list the voices of the account.
- **Confirmation.** One window for each request. It shows the exact text, the voice name that ElevenLabs returns, the number of characters and an estimate at list price. Declining sends nothing.
- **One request, never repeated.** Before it leaves, a cancel or a closed page stops it. After that it is charged, so main waits up to two minutes and saves the audio even if the page reloads. Quitting the app in that time loses it. A second request cannot start meanwhile.
- **Nothing is paid twice by accident.** The same texts with the same voice give back the saved recording, without a confirmation. **Create it again** pays for a new one.
- **Timings.** If they are missing or are not those of the texts, or if the voice is longer than 45 seconds, the recording is kept, and the form says why the Reel cannot use it.
- **The form says what the render will do.** The Reel has the voice only while the spoken texts are those of the recording. Otherwise the form says that it will be silent.

**In the video.** [voice.ts](../apps/desktop/src/main/rendering/voice.ts) finds the piece of each scene from the timings of the recording. A scene lasts as long as its piece, and at least three seconds: a shorter piece is filled with silence, so the picture and the voice stay together. The library and the export manifest say that the voice is synthetic.

## Plan proposal

**Propose plan** in Strategy › Editorial plan ([YIN-72](https://linear.app/yintong/issue/YIN-72), [YIN-75](https://linear.app/yintong/issue/YIN-75)) asks Codex, Claude Code or OpenRouter for the plan slots still missing in one week or one calendar month. A month is a single run, so the model can respect a cadence such as "twice a month". It uses the Content Studio model choice, the same structured turn without workspace tools or web search, and the same session slots, cancellation and five-minute deadline. Main runs [plan-week.ts](../apps/desktop/src/main/services/plan-week.ts).

- **What is sent.** The renderer passes only the period and its first day, the time zone and the model. Main reads the rest from the active workspace and quotes it as data: the brief's niche, audience, positioning, pillars and recurring formats with their description and cadence; the titles of shortlisted and saved ideas that no slot or draft uses yet, in that order, each with its post type when it is decided; and the slots already in that period, except those of archived drafts. The brief's voice, assessment and decision, and an idea's evidence and source, are never sent. The panel lists what goes out before the run. Idea titles that would push the prompt past the turn limit are dropped from the end. If the brief and the existing slots alone are too long, nothing runs and the panel suggests a single week.
- **Skill.** The prompt follows the `ig-plan` rules on angles, on the mix of posts and on usual hours, unless the operator turned that skill off ([SKILL_SPEC.md](SKILL_SPEC.md#skills-in-the-prompts)). The cadence of the brief still decides how many posts.
- **When it runs.** A missing or No-go brief blocks it, in the panel and again in main. An undecided brief does not. A period that is over is refused. In the current one, only the days left are offered.
- **What is accepted.** Main checks every proposed slot: a valid time that is inside the period and not in the past, a pillar and a recurring format copied exactly from the brief, a known post type, a one-line angle, and an idea from the list that was sent. Each idea counts once, and a time that a slot already has is refused (YIN-83). A slot that fails is left out, and the panel says how many were. An answer with no valid slot among those proposed, or with more than 21 for a week or 31 for a month, is rejected. An empty list is valid: the model found the period already covered.
- **Nothing is saved by AI.** The proposal lives in the dialog's memory. The operator edits slots or leaves them out, then adds the rest. Each one goes through the same save as a slot added by hand, which checks the brief and the idea again. A slot approves and publishes nothing.

The post type of an idea is a wish: the prompt asks to keep it unless the recurring format clearly needs another, and main does not refuse a slot with a different one.

The cadence is free text that the model interprets, and the proposed times are its suggestions: they are not based on the account's results. A post planned only in its review, without a slot, is not sent, so the model cannot count it.

## Niche validation

The **Strategy** page has three tabs: **Strategy**, **Editorial plan** ([Plan proposal](#plan-proposal)) and, with two or more workspaces, **Compare niches**. The first one ([YIN-51](https://linear.app/yintong/issue/YIN-51)) holds one niche brief per workspace: niche, audience, positioning, voice, 3 to 6 content pillars, 3 to 5 recurring formats and an optional link to a saved competitor comparison. The view is [strategy-page.tsx](../apps/desktop/src/renderer/src/features/strategy/strategy-page.tsx); main runs [strategy-ipc.ts](../apps/desktop/src/main/strategy-ipc.ts) and [niche-validation.ts](../apps/desktop/src/main/services/niche-validation.ts). A workspace without a saved brief starts from the [guided card](#guided-card).

- **Improve with AI.** The panel stays closed until opened, so nothing starts on its own. **Single** runs one author on Codex, Claude Code or OpenRouter. **Panel** runs a Codex author and an OpenRouter author in parallel; they must use different providers because each CLI has one session slot. An optional **critic** reviews each completed proposal one at a time, and a valid review replaces that proposal's assessment.
- **Grounding.** Each author proposes a brief and rates demand, saturation, differentiation and feasibility as low, medium or high, with notes, risks and cited competitors. The linked comparison is the only evidence. The page labels every assessment as an AI hypothesis, not evidence, with its provider, model and role.
- **What a proposal is asked for.** Plain words, only what one person can keep doing, and formats that together do three jobs: being found by people who do not follow yet, building trust with those who do, and inviting them to the next step. Each format's description says which job it does. The prompt forbids inventing an offer, a price, a link or a proof. Main checks the lengths and counts of the answer, not these requests.
- **Cost.** Codex runs on the ChatGPT plan quota and Claude Code on the Claude plan quota; neither shows a metered cost. OpenRouter is metered on the user's account: main shows a confirmation window with each model's price per million tokens and the output token cap before any paid call, and refuses a model missing from its current model list (`model_unavailable`) or any run when it cannot fetch that list (`configuration_rejected`). The page shows only the cost OpenRouter reports, or "cost unavailable"; a missing cost is never zero.
- **Nothing is saved by AI.** Suggestions live in the panel's memory. The operator applies a whole proposal, or one field at a time, into the editor and saves. Applying a whole proposal, or **Use this assessment**, attaches its assessment to the next save; any later edit detaches it, so the saved assessment always matches the saved content. Saving changed content without one drops the stored assessment, because it describes the old content.
- **Decision.** The **Compare niches** tab shows two workspaces side by side. Go, no-go and reset, each with a note, are operator actions in this tab only. Saving changed content or a different comparison resets the decision to undecided.
- **Claude Code as an MCP client** is a separate path. The operator opens an external MCP client, grants `get_niche_brief` and `update_niche_brief`, and can paste the prompt the page suggests. `update_niche_brief` edits the content only; it cannot set the decision, the assessment or the linked comparison ([MCP_SPEC](MCP_SPEC.md)).

### Guided card

While the workspace has no saved brief, the Strategy tab opens with a card that asks for the topic, the audience and the goal: community, contacts, sales or traffic. One click first checks that the Strategy model is still available, then runs two calls in a row.

1. **Competitor search,** as in [Competitor research](#competitor-research), on the Research model. It sends the topic and the UI language.
2. **One suggestion,** with a single author and no critic, on the Strategy model. It sends the topic, the audience, one fixed sentence for the goal and, for each competitor found, the name, the relevance and the shortened audience and offer. The evidence and the source URLs stay in the app.

- **No usable candidate.** The search does not stop the second call. The suggestion then runs without competitors, and the prompt asks the assessment to say that the evidence is missing.
- **What is saved.** The comparison, as after every competitor search. Nothing else until the operator saves the proposal.
- **A strategy saved meanwhile.** If an MCP client saved a brief while the proposal waited, saving the proposal opens it in the editor instead of replacing that brief.
- **The goal is not stored.** It only shapes this suggestion: the prompt asks the positioning to say what a follower can do next. Ideas, the plan and the post texts read the brief, never the goal.
- **Cost.** With an OpenRouter model for Strategy, main still asks for the paid confirmation before the second call.

## Log troubleshooting

**Settings › Logs** ([YIN-66](https://linear.app/yintong/issue/YIN-66)) lists the [local application log](SECURITY.md#local-application-log). **Ask AI for advice** sends the entries the operator selects, at most 50, to Codex, Claude Code or OpenRouter. Main runs [logs-ipc.ts](../apps/desktop/src/main/logs-ipc.ts) and [log-advice.ts](../apps/desktop/src/main/services/log-advice.ts).

- **Preview first.** The renderer sends entry IDs, never text. Main builds the whole prompt, and the panel shows it with its provider and model. On send, main builds it again. If the text, provider, model or effort differs from the preview, it sends nothing and shows the new text. The operator then has to send again.
- **What is sent.** The previewed text and the JSON schema of the answer. No workspace data is included. The Codex and Claude Code CLIs also add their own instructions and session details, as in every turn, and the app cannot show them. They can include the working folder: an empty folder in the app data folder, whose path may contain the OS user name. Claude Code can also include the account email. The preview says so.
- **Codex and Claude Code** run an ephemeral turn with no workspace tools, web search or shell. They need a workspace to open their session; without one the panel says so and sends nothing.
- **OpenRouter** makes one request, after the paid confirmation.
- **The answer** is untrusted. Main validates its structure and length. The panel shows it as plain text, labeled as an AI recommendation that may be wrong, with no links or actions. It is not saved and starts nothing.

## OpenRouter

OpenRouter is an optional, user-provided paid provider ([ADR 0006](adr/0006-user-provided-api-providers.md)). Its key is set in **Settings › AI providers**. Main encrypts it with Electron `safeStorage` (the OS keychain) and reports whether a key is saved. Saving is disabled when secure storage is unavailable. Main reads the key before each request, and every paid run needs the operator's confirmation in a window owned by main. The confirmation is given once per run and states the maximum number of requests: a Strategy suggestion can make several, every other run makes one. There is never an automatic switch between providers.

- **Where it works.** Niche validation in Strategy, log troubleshooting and, since [YIN-60](https://linear.app/yintong/issue/YIN-60), the content fields, the scenes and slides, and the plan proposal. They share one gate ([provider-runs.ts](../apps/desktop/src/main/provider-runs.ts)), also for their runs on Codex and Claude Code. The three content features go through [content-ai-ipc.ts](../apps/desktop/src/main/content-ai-ipc.ts).
- **Where it does not.** Research needs web search, which OpenRouter charges for and ADR 0006 excludes. The conversation component is not mounted and stays on Codex.
- **No confirmation for nothing.** For the three content features main builds the prompt and makes every check that needs no model before it asks: a missing or No-go brief, a plan too long to send, an idea or slot of another workspace.
- **What is sent** is what the panel lists, as for the CLIs, and only text. OpenRouter passes it to the company that serves the chosen model.
- **Cost.** The panel shows the cost that OpenRouter reports, also when the answer cannot be used, or "cost unavailable". Only Strategy stores it, with the assessment of the brief.
- **Known limit.** An answer has at most 8,192 output tokens, reasoning included. A model that reasons at length can reach the cap on a month of slots: the answer is then cut, counts as unusable and is still charged.

## Desktop AI agents (Settings)

The **AI providers** category of **Settings** ([YIN-70](https://linear.app/yintong/issue/YIN-70/organize-desktop-settings-and-move-ai-agent-setup)) manages executables and sign-in for Codex and Claude Code, plus OpenRouter. Codex turns run through [createAgentSessions](../apps/desktop/src/main/agents/sessions.ts) and [agent-ipc.ts](../apps/desktop/src/main/agent-ipc.ts).

**Not mounted, pending a work section (decided 2026-12-21):** the free-form Codex conversation ([codex-conversation.tsx](../apps/desktop/src/renderer/src/features/agent/codex-conversation.tsx)) and the Claude Code terminal ([claude-terminal.tsx](../apps/desktop/src/renderer/src/features/agent/claude-terminal.tsx)) moved out of Settings. Main still serves their IPC. Research, Strategy, Content Studio and Logs use Codex and Claude Code through their own panels. The bullets below on turns, tools and memory describe the conversation component.

- **Executable.** While no path is saved, main looks for the native executable ([discoverExecutable](../apps/desktop/src/main/agents/discover.ts)) and the page shows it, or a not-found state. Main saves it in `agent-settings.json` in the app data folder only when the operator clicks **Use detected path**; **Choose executable** opens a native file dialog that overrides it. The renderer never sends a path.
- **Discovery.** System PATH first, then installer folders: on Windows `%USERPROFILE%\.local\bin` and `%LOCALAPPDATA%\Programs\OpenAI\Codex\bin`; on macOS and Linux `~/.local/bin`, `/opt/homebrew/bin` and `/usr/local/bin`. Empty and relative PATH entries are skipped. Windows accepts only `.exe` files, because the adapters spawn without a shell and cannot run npm `.cmd` shims; macOS and Linux require an executable file. Discovery itself never runs the executable; only the account block below runs its status command.
- **Codex home.** Main uses `codex-home` in the app data folder. The page shows the PowerShell command that signs in that profile with keyring storage.
- **Accounts, as in Orca.** Codex and Claude Code share one setup card ([agent-page.tsx](../apps/desktop/src/renderer/src/features/agent/agent-page.tsx)) with the same three steps, always shown: executable (chosen, detected or not found, flagged when it does not respond), sign-in with the subscription, and sign-in check. When the page opens, and on **Check sign-in**, main runs status commands only, never a model: `codex login status` (keyring storage, `CODEX_HOME` set) and `claude auth status --json` (`CLAUDE_CONFIG_DIR` set). It also runs them on the user's usual profile (`~/.codex`, `~/.claude`) with the saved or detected executable, and shows that subscription for information only: sessions always use the dedicated profiles (ADR 0005 isolation). Only `ready`, `authentication_required` or `unavailable` and the plan tier (`chatgpt`, `pro`, `max`, `team`…) reach the renderer, never the email or organization. **Sign in** opens a separate PowerShell window running the same official command (`-EncodedCommand`, Windows only); the CLI's browser flow runs there and the app never sees the code or the credentials.
- **Turns.** One turn runs at a time. Text streams to the page that started the turn on `agent:text`. Cancel, leaving the page or closing the window aborts the turn. The adapter's 120-second deadline applies.
- **Tools.** The operator selects MCP tools for each message. When the list is not empty, main asks for confirmation before the turn and declines when the operator cancels.
- **Memory.** Each message is a new ephemeral thread, so Codex does not see earlier messages. The conversation lives only in the page's memory and is never stored.
- **Claude Code** setup (executable, sign-in, check) is the same as Codex in every build. Terminal sessions and Claude models stay gated in packaged builds (ADR 0005, ADR 0007). Claude Code can always connect as an external client through **MCP access** on the same page ([MCP_SPEC](MCP_SPEC.md#3-connect-a-client)).
- **No conversation here.** The section runs only discovery, `login status` / `auth status`, the official login command and, for the [default models](#default-models), the model lists. No control in the **AI providers** category starts a model turn or a terminal session.

Verified on Windows on 2026-12-20 with Codex CLI 0.179.0 and a signed-in dedicated profile. A turn granted `get_workspace` and `create_draft` streamed its reply and created a draft that appeared in Content Studio. The audit trail recorded the grant and both calls under one agent client ID. Cancelling mid-stream stopped the text and ended the App Server process. Quitting the app mid-turn left no App Server process either.

## Claude Code terminal

The terminal component (not mounted, see above) hosts the user-installed `claude` executable in a terminal ([ADR 0005](adr/0005-embedded-claude-code-terminal.md), [YIN-56](https://linear.app/yintong/issue/YIN-56/embedded-agent-terminal-and-persistent-sessions)). The adapter is [createClaudeTerminal](../apps/desktop/src/main/agents/claude.ts); the view is [claude-terminal.tsx](../apps/desktop/src/renderer/src/features/agent/claude-terminal.tsx).

- **Your subscription, your keystrokes.** The terminal forwards only what you type. SocialithOS checks the session with the official status command and keeps credentials in the CLI.
- **Executable and profile.** Use the detected executable (same discovery rules as Codex) or pick one in a native file dialog. Main saves it in `claude-settings.json` and uses `claude-home` in the app data folder as `CLAUDE_CONFIG_DIR`, separate from your usual `~/.claude`. Sign in once with the PowerShell command the page shows (`auth login --claudeai`), or with **Sign in**, which opens it in a PowerShell window.
- **Start checks.** Main runs `claude auth status --json` and starts only with a first-party Claude subscription login. API keys and cloud providers are refused, and the environment allowlist drops `ANTHROPIC_*` variables.
- **Arguments.** `--restricted --strict-mcp-config --permission-mode manual` and an ANSI theme. **Continue last conversation** adds `--continue`.
- **Folder.** Each workspace has its own working directory, `claude-sessions/<workspaceId>`. The first start asks whether to trust it.
- **Tools.** Selected tools are confirmed in a window owned by main and granted for the session, for at most one hour, through a loopback listener whose token stays in the environment.
- **Lifecycle.** One session at a time. **End session**, leaving the page, switching workspace, closing the window or quitting the app ends the process.
- **Storage.** SocialithOS stores nothing from the terminal. Claude Code keeps its transcripts in `claude-home`; `claude purge <folder>` with the same `CLAUDE_CONFIG_DIR` removes them.
- **Packaged builds.** Main refuses terminal sessions unless the app starts with `SOCIALITH_CLAUDE_TERMINAL=1`, until Anthropic confirms the distribution path (ADR 0005). Setup and sign-in checks are not gated.

The opt-in native test in [claude.test.ts](../apps/desktop/src/main/agents/claude.test.ts) runs with `SOCIALITH_TEST_CLAUDE_BIN` and checks that a fresh dedicated profile reports signed out. It runs no model.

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
