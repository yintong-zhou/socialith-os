# Editorial workflow

[YIN-15](https://linear.app/yintong/issue/YIN-15/map-end-to-end-ux) · Proposed desktop flow

The operator selects an Instagram workspace, records an idea from an authorized source, creates and previews an original piece, and approves a specific version. After publication, the operator can use recorded results to inform the next draft. All account names and content in the wireframes are synthetic.

The desktop has an Overview with real next actions and sample metrics, a local workspace switcher, Content Studio, a review dialog, an editorial calendar and MCP settings. The editor supports workspace-scoped draft revisions and ordered assets. Research, automated publishing and results screens below are proposed. See [product requirements](../PRD.md), [brand guidelines](brand-guidelines.md), [architecture](../ARCHITECTURE.md#33-lifecycle-of-a-publication), [local storage](../DATABASE.md#4-schema) and [MCP tools](../MCP_SPEC.md#4-tools).

## Flow

```mermaid
flowchart TD
    workspace["Select workspace"] --> overview["Overview"]
    overview --> research["Research: find or save an idea"]
    overview --> editor["Content Studio: open or create a draft"]
    research --> editor
    editor --> review["Review the submitted version"]
    review -->|Request changes| editor
    review -->|Human approval| approved["Approved version"]
    approved -->|Edit| editor
    approved -->|Export| manual["Manual publication"]
    approved -->|"When API publishing is available"| scheduled["Schedule in Publishing"]
    scheduled --> confirmation{"Publication confirmed?"}
    manual --> confirmation
    confirmation -->|Yes| analytics["Analytics: inspect results"]
    confirmation -->|Pending| status["Publishing: inspect status"]
    status -->|"Check confirmation"| confirmation
    analytics --> research
```

## Workspace and Overview

```text
┌────────────────────┬────────────────────────────────────────────────┐
│ SocialithOS        │ Field Notes / Overview                         │
│ Field Notes      ▾ │                                                │
│ Overview           │ Drafts to review                               │
│ Research           │ Trail checklist · v2                  [Review] │
│ Content Studio     │                                                │
│ Publishing         │ Upcoming content              [Open calendar]  │
│ Analytics          │                                                │
│ Settings           │                                 [Create draft] │
└────────────────────┴────────────────────────────────────────────────┘
```

- Select a local workspace in the existing sidebar. The breadcrumb and content reflect that workspace. A visible Instagram account label appears on review and publishing screens. A workspace can hold several accounts, and each review names at most one.
- On the first visit with no workspace, offer **Create workspace**. A local workspace can hold research and drafts before an Instagram account is connected.
- When switching with unsaved edits, offer **Save and switch**, **Discard and switch**, or **Stay**. On a successful switch, return to the destination workspace's Overview and clear the previous selection and preview. Ignore late responses from the previous workspace. If a save fails, keep the current workspace and edits visible.

## Research and idea backlog

```text
Field Notes / Research   [Ideas]  [Competitors]  [Reels]  [Product name]
AI idea proposals
[Period ▾]  [Competitors to take into account ▾]        [Propose ideas]
[ ] 4.2x  "The opening line of a collected Reel"        @example
Your ideas                                     [Add an idea by hand]
[Search ideas__________________]  [Niche ▾]  [Status ▾]

Idea                    Niche      Status      Source
Trail checklist         Hiking     Saved       Open source
    [Carousel]
    Evidence: readers ask which items to pack for a short trail.
    [Create draft]
```

- The AI proposals come first ([AGENT_RUNTIME](../AGENT_RUNTIME.md#idea-proposals)). **Add an idea by hand** captures an idea, authorized source URL, niche, evidence, status and an optional post type. The AI suggests a post type for each proposal, and the operator can change it before saving. A source whose page does not exist is marked beside its link, and one line above the lists says so. Search and filters run within the active workspace and show above six ideas, or while one is in use. Empty results offer **Clear filters**. An empty backlog points to the proposals above it.
- **Reels** holds Reels of other accounts that the operator enters by hand, one by one or pasted ([AGENT_RUNTIME](../AGENT_RUNTIME.md#collected-reels)). Code ranks them by views over the usual views of their account. The operator can pick up to 10 of them for the AI proposals.
- If an entry matches an existing idea under the deduplication rules of YIN-29, show the matching entry and offer **Open existing idea**. Keep the form values available while the operator checks the match.
- **Create draft** opens Content Studio with the idea reference available alongside the draft. The operator writes original copy and chooses local assets.

Search matches all entered terms across the title, niche, evidence and source. An idea is a duplicate when the same workspace already contains its normalized title and source URL. Title matching folds case and whitespace. Source matching ignores URL fragments and UTM parameters. The original source link opens in the browser.

**Create draft** starts a blank draft with the idea's title, niche, evidence and source link visible in Content Studio, and with its post type already chosen when it has one. In the slot dialog, picking an idea fills an empty post type. The first save records the link. Later revisions retain the reference. **Generate with AI** can start from it before the operator writes anything: the panel lists what it sends, which includes the idea's title and evidence but not its source link.

## Content Studio

```text
Field Notes / Content Studio / Trail checklist
Draft · v2                                      [Version history]

Format: Carousel ▾                 Preview · slide 1 of 3
Caption [___________________]      [Previous] [Next]
Script  [___________________]      Assets: 1. Cover  2. List  3. Tip
Template [Choose template  ▾]      [Add from library] [Import file]

[Save revision] [Export package]                  [Send for review]
```

- The editor accepts captions, scripts and ordered assets. The asset picker displays local metadata and previews for the active workspace. Offer keyboard controls for changing asset order.
- **Save revision** creates a new immutable version. Version history opens earlier versions for inspection. When the draft has changed since it was opened, refresh the latest version and preserve the operator's unsaved edits for reconciliation.
- **Export review package** validates media and required fields first and reports issues against the affected fields. It includes the revision's content and ordered assets for offline review. **Export for manual publishing** is available in Publishing after approval.
- **Send for review** shows the target and lets the operator set an optional planned time with a time zone. A draft that fills a plan slot gets the slot's time as a suggestion. It submits the saved version with those details. If media or preview work fails, keep the draft available for correction and retry.

### Content Studio export

The local package contains a `manifest.json` with the draft and revision IDs, format, caption, script and ordered media metadata. File names in `media/` start with the position in the version. Each export uses a new directory inside the chosen destination: `socialith-v{revision}-{suffix}` from **Export for manual publishing**, `review-only-socialith-v{revision}-{suffix}` from **Export review package**, which does not check the approval. Content Studio validates caption, format, media count, file signatures and the exported bytes against the stored size and hash.

| Format | Package media |
| --- | --- |
| Image | One JPEG or PNG |
| Carousel | Two to twenty JPEG, PNG or MP4 files |
| Reel | One MP4 |

These are local package requirements. YIN-33 owns platform media constraints and publication. The preview loads files up to 32 MiB in the desktop renderer. Larger supported files remain available for export. Reusable templates save caption, script and format in the current workspace.

### Local text rendering

Choose **Reel** or **Carousel** in Content Studio, then select **Field notes**, **Checklist**, **Spotlight**, **Split panel**, or **Pull quote**. Each layout is available as a Reel with two to four scenes and as a carousel with two to eight slides. Enter a topic and the headline and body for each scene or slide. **Render media** stores the outputs in the active workspace, attaches them to the draft form in order, and opens the first preview. If the draft already has attachments, the button describes the replacement. Previous media stays in the library. **Save revision** records the current attachments for review and export. The render fields are local to the editor session.

**Create an image with AI** ([AGENT_RUNTIME](../AGENT_RUNTIME.md#ai-images)) makes an image with Codex, or a changed copy of one from the library. The result goes to the library, and joins the draft only with **Add to the post**. The library shows the text it was made from. A draft with an AI image or background reminds the operator, also in the review, to check Instagram's current labelling rules.

An optional **Background image** uses one imported or AI-made JPEG or PNG from the current workspace for the full Reel or carousel. Images are limited to 8 MiB, 8,192 pixels per side, and 24 megapixels. Declare ownership or a license and provide a reference for a license. An AI image that started from no imported image can be declared as such instead. The selected image is centered, cropped and blended behind the text. A saved revision shows the declared rights, reference and source hash alongside the affected media positions in Content Studio and during editorial review. Each affected entry in the export's `manifest.json` includes the same values in `backgroundProvenance`. The package contains the rendered media. Render again and save another revision to change a declaration.

Chromium captures the frames and JPEG slides offline. Reels use three seconds per scene and a silent H.264 MP4. Text and shapes enter with the CSS animations of the layout ([ADR 0009](../adr/0009-reel-animation-engine.md)); the headline of the first scene is there from the first frame. Carousel slides do not move. Install the matching Playwright Chromium headless shell, then set the absolute path to a local FFmpeg build with `libx264` before starting the desktop app. Carousels need only Chromium. Rendering runs locally from the editor, and the renderer process receives no executable or filesystem paths.

```powershell
pnpm.cmd --filter @socialith/desktop exec playwright install chromium --only-shell
$env:SOCIALITH_RENDER_FFMPEG = 'C:\Tools\ffmpeg\bin\ffmpeg.exe'
pnpm.cmd dev
```

Run the smoke test from the worktree root on Windows. It verifies the formats, dimensions and Reel timing with ffprobe, then checks previews, workspace separation and byte-for-byte export after approval.

```powershell
$env:SOCIALITH_PILOT_FFMPEG = 'C:\Tools\ffmpeg\bin\ffmpeg.exe'
$env:SOCIALITH_PILOT_FFPROBE = 'C:\Tools\ffmpeg\bin\ffprobe.exe'
pnpm.cmd --filter @socialith/desktop exec vitest run src/main/rendering/local-pilot.smoke.test.ts
```

Each smoke run saves an MP4 and ordered JPEG slides for every layout in a new `.tmp/yin-48/render-*` folder. It checks the generated previews, formats, frame count, distinct layouts, workspace scoping and byte-for-byte export after approval. A second test exercises PNG and JPEG backgrounds, the saved rights declarations, and approval invalidation after a replacement render. Set `SOCIALITH_PILOT_OUTPUT` to an absolute directory to save the catalogue elsewhere.

## Review

```text
Field Notes / Content Studio / Review
Trail checklist · v3 · In review
Target: Instagram / Field Notes
Planned time: 09:00 Europe/Rome

Preview · slide 1 of 3             Caption and ordered assets
[Previous] [Next]                  [View version history]

                         [Request changes] [Approve version]
```

- Show the submitted version, its caption, ordered assets, target account and planned time if set. The human reviewer can navigate the complete preview before choosing **Approve version** or **Request changes**. A change request sends the piece back to Draft.
- A newer revision sends the piece back to Draft and invalidates the approval. If an earlier version is already published, the review, the calendar, the plan and the slot details keep saying so, with its version and date in the time zone of the publication. The status stays Draft, so a new version can still be reviewed and published on purpose. If the review screen becomes stale, explain that a revision is available and open it for review. Keep the previous version and decision in history.
- Main-process application services enforce the workspace and human approval bound to the exact version hash, including target and schedule. Changing the target or planned time covered by the approval requires a new review. MCP draft edits follow the same invalidation rule. MCP and agents have no approval action.

In the current desktop flow, the destination is manual Instagram publishing for one account of the selected workspace ([YIN-82](https://linear.app/yintong/issue/YIN-82)). The operator chooses the account when sending a version for review; the last one used, or the only one, is already selected. A workspace without accounts has no such field and works without one. The operator confirms approval in a confirmation window owned by the main process, which names the account. A change to the planned time or the account creates a new review. Renaming or removing an account in Settings takes back the reviews and approvals that name it, and Settings says so first. The post is then a draft on the same day, and its review explains why. Once a post is recorded, the account that counts is the one of its record, in Analytics, so Publishing no longer names the approved one. The date picker uses wall time in the selected IANA zone. Times skipped or repeated during a clock change must be changed to a time that occurs once.

## Strategy and editorial plan

Strategy has two sections ([YIN-75](https://linear.app/yintong/issue/YIN-75)). **Brief** defines the niche, pillars and recurring formats. **Editorial plan** turns them into a calendar of slots and posts. It opens on the month grid, and a list is available. Both this calendar and the one in Publishing are the same component on the same data.

- **Add slot** plans a post before a draft exists ([YIN-72](https://linear.app/yintong/issue/YIN-72)): date and time, post type, a one-line angle, and an optional pillar, recurring format and research idea. Pillars and recurring formats come from the workspace's niche brief. Without a brief the dialog leaves them out and the slot is saved without them.
  - The calendar shows slots among the planned posts with a dashed border in the month view and the label **Empty slot**, or **Draft** once a draft fills them. A slot approves and publishes nothing.
  - Selecting a slot shows its details. From there the operator edits or deletes it, or takes it to Content Studio. Returning to the plan shows the same month.
  - **Create in Content Studio** starts a draft with the slot's idea and post type. The AI panel is already open and can suggest title, description and hashtags [from the slot alone](../AGENT_RUNTIME.md). Nothing runs until the operator asks. For a slot with a draft, **Open in Content Studio** opens that draft. The first save links the draft, and Content Studio keeps showing the slot's angle, pillar and recurring format.
  - Each piece appears once. When the draft goes to review, the post replaces its slot. If the draft is edited again, the slot returns at the time last sent to review. The slot of an archived draft is not shown until the draft is restored.
  - Deleting an empty slot asks for confirmation in the window owned by main ([ADR 0008](../adr/0008-app-styled-confirmation-window.md)). A slot with a draft cannot be deleted. To move a slot, edit its date.
- **Propose plan** asks Codex, Claude Code or OpenRouter for the slots still missing in one of eight weeks or four months, starting from the current ones. The dialog shows the model and [what is sent](../AGENT_RUNTIME.md#plan-proposal) before the run. A missing or No-go brief leads to the brief instead.
  - The proposal is a list to check. Each slot can be edited or left out, a month also by whole weeks, and nothing is saved until the operator adds the rest. Slots that failed a check are left out and counted. **Cancel** discards the proposal, Escape keeps it.
  - Slots are added one at a time. If one is refused, the error appears on it, the ones already added leave the list, and adding again continues from there.

## Publishing and results

```text
Field Notes / Publishing
[Calendar] [Queue]                                  Time zone: Europe/Rome

09:00   Trail checklist · v3      Instagram / Field Notes      Approved
        [Open review] [Open manual publishing]

Publication details
Mode: Manual        Status: Awaiting confirmation
Instagram permalink [________________________________] [Record confirmation]
```

- The calendar groups planned reviews by month in the selected display time zone and lists drafts and reviews without a planned time. Changing the display time zone preserves the approved instant. The planned time is editorial information. YIN-33 owns publication and YIN-34 owns job scheduling.
- Publishing is the queue of what exists: drafts, reviews and approved posts. A draft that fills a slot is listed at the slot's time. Empty slots are only in the editorial plan, which a button opens. The plan also lists, without a time, posts that were sent to review without one, because they no longer fill their slot, and edited posts that have an earlier version published and no slot.
- **Archived drafts** is a closed list at the end of Publishing, shown only when there are any. An MCP client can archive a draft; only the operator restores it, here. **Restore** brings back versions, reviews, approval and planned time as they were, and the calendar moves to the month of the post. An archived draft cannot change, and every use of the approval still checks its fingerprint.
- **Export for manual publishing** produces a package with the current review ID, the approved plan and the account it was approved for. The main process prepares the package in the app's local data folder. It checks the approval before the destination picker and rechecks it in a transaction before writing anything to the selected destination. A revision or reschedule before the final check prevents release.
- The manual route shows the approved package and a field for the Instagram permalink after the operator posts. Record the confirmation source as operator-provided for manual publication and platform-confirmed for API publication.
- **Published** requires a recorded confirmation. Show **Awaiting confirmation** when the result is unresolved. A failed job shows the reason and any available recovery action. The service checks the previous attempt's status before retrying.
- **View results** opens the same publication in Analytics. Show 24 h, 72 h and 7 d snapshots when present. Label missing metrics and data provenance. The operator can record an observation, hypothesis, evidence or lesson and refer to it in a new idea.

## Walkthrough checks

| Scenario | Expected screen behavior |
| --- | --- |
| Start from an empty workspace | Create an idea from a source, find it with search, and open a draft that keeps the idea reference. |
| Save the same idea again | The operator can open the matching entry and continue from that record. |
| Switch from Field Notes to a second workspace while editing | Resolve unsaved edits first. The destination shows only its own drafts, assets and publishing queue. |
| Export after changing asset order | The preview and validated package use the saved version's asset order. |
| Request changes, then approve | The original review remains in history. The revised version is submitted and approved separately. |
| Approve v3, then edit it in the editor or via MCP | A new revision appears as Draft. A stale review or queued job cannot publish using the invalidated approval. |
| Edit a post that is already published | It shows as Draft, with the version and date that are live, in the calendar, the plan and the review. |
| Restore a draft that an MCP client archived | It leaves Archived drafts and returns with the status, reviews and planned time it had. |
| Publish manually while API access is pending | Open the approved package, provide the Instagram permalink, and show Published with the recorded confirmation source. |
| Lose confirmation after an API attempt | Show Awaiting confirmation. Check the prior attempt before offering a retry. |
| Open results before a snapshot is available | Show the missing value with its status. A measured zero displays as zero. |

Use the existing sidebar, status labels and form patterns. Implement product copy in English and Italian, with keyboard access, visible focus, status text, and localized dates and times.

The proposed screen split places review in Content Studio and scheduling in Publishing. [YIN-29](https://linear.app/yintong/issue/YIN-29/build-research-and-idea-backlog) owns search and deduplication. [YIN-30](https://linear.app/yintong/issue/YIN-30/build-content-editor-and-asset-library) owns authoring, assets and validated export. [YIN-31](https://linear.app/yintong/issue/YIN-31/implement-editorial-calendar-and-approval) owns review, calendar and invalidation. The exact publication state machine follows the implementation issues identified in the architecture.
