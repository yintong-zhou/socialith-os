# SocialithOS: Local Storage

- **Status:** Implemented for YIN-24 (`workspaces`, `assets`) and YIN-26 (drafts: `contents`, `content_versions`, `content_version_assets`). Later tables are listed in section 4 with their issue.
- **Date:** 2026-12-18
- **Inputs:** [ARCHITECTURE.md](ARCHITECTURE.md) (entities and cloud seams), [SECURITY.md](SECURITY.md) (T12, T18), `AGENTS.md`.
- **Code:** `apps/desktop/src/main/storage/`, the draft service in `apps/desktop/src/main/services/drafts.ts`, migrations in `apps/desktop/drizzle/`.

## 1. Choices

| Part | Choice | Why |
| --- | --- | --- |
| Engine | SQLite via `node:sqlite`, built into Electron 45 (Node 24, SQLite 3.54) | No native module to rebuild for Electron, so the tests also run on plain Node. |
| ORM and migrations | `drizzle-orm` and `drizzle-kit` **1.0.0-rc.6**, pinned exactly | Only Drizzle 1.0 has a `node:sqlite` driver; 0.45 stable does not. The driver is synchronous. A release candidate, so upgrade on purpose and re-run the storage tests. |
| Location | `src/main/storage/` in the desktop app | Main is the only user today. The folder has no Electron imports, so it can move to `packages/db` when a second app needs it. |

The storage code runs in the main process only. The renderer never queries it (ARCHITECTURE §1); it will go through application services and IPC.

## 2. Files on disk

Everything lives in Electron's `userData` folder:

- packaged app: `%APPDATA%\SocialithOS`;
- development: `%APPDATA%\SocialithOS Dev`, so dev migrations never touch the installed app's data.

```text
socialith.db (+ -wal, -shm)            the database, in WAL mode
workspaces/<workspaceId>/assets/<sha256>   asset files, named by the SHA-256 of their content
backups/pre-migration-<timestamp>.db   automatic snapshots taken before a migration (last 3 kept)
restore-previous-<timestamp>/          the data replaced by the last restore (only the latest kept)
tmp/                                   asset imports in progress, emptied at startup
```

Real user data never goes into the repository. Tests use temporary folders and synthetic files.

## 3. Conventions

- **Ids:** UUIDv7 text (`uuidv7()` in `schema.ts`), never autoincrement. They sort by creation time and are safe to merge across devices (ARCHITECTURE §5).
- **Time:** UTC milliseconds since the epoch, in integer columns named `*_at`.
- **Money:** integer minor units plus a currency code, when the first money column arrives.
- **Workspace scoping:** every table that holds workspace data has a `workspace_id` column in a foreign key with `ON DELETE CASCADE`, directly to `workspaces` or through a composite key (section 4), and every query filters on it (T12).
- **Constraints in the database:** foreign keys are on (`PRAGMA foreign_keys = ON`). Allowed values are enforced with `CHECK`, not only in TypeScript.
- **Transactions:** synchronous. The driver's types reject an async callback ("Sync drivers can't use async functions in transactions!"), so two callers cannot interleave inside one transaction. Do slow work (hashing, copying) before the transaction, and keep only database writes and quick filesystem renames inside it.
- **SQLite-only features:** keep them out of the domain layer, so a PostgreSQL edition stays possible.

## 4. Schema

| Table | Columns | Notes |
| --- | --- | --- |
| `local_profile` | `id`, `display_name` | One desktop profile per database. The primary key is constrained to 1. Its absence triggers the initial setup, including after migrating an existing workspace database. Backups and restores include the profile with the database snapshot. |
| `workspaces` | `id`, `name`, `created_at` | The unit of isolation. The services keep names unique, because the MCP environment startup finds a workspace by name. |
| `social_accounts` | `id`, `workspace_id`, `platform`, `handle`, `focus`, `created_at` | The accounts a workspace runs. `handle` is the username, in lower case and without `@`. `focus` is its optional role in the strategy. Unique on (`workspace_id`, `platform`, `handle`) and on (`id`, `workspace_id`). It holds no credentials and no connection state (YIN-62). `instagram` is the only platform the application accepts. There is no CHECK on it, because SQLite would have to rebuild the table to allow another one. |
| `assets` | `id`, `workspace_id`, `sha256`, `size`, `mime`, `original_name`, `origin`, `background_provenance`, `voice`, `ai_image`, `created_at` | `origin` is `imported` or `generated` (CHECK). Unique on (`workspace_id`, `sha256`): the same content is stored once per workspace and never shared across workspaces. Unique on (`id`, `workspace_id`), the target of a composite foreign key. |
| `contents` | `id`, `workspace_id`, `created_at`, `archived_at` | A draft. `archived_at` is empty until the draft is archived, and again after a restore. Unique on (`id`, `workspace_id`). |
| `content_versions` | `id`, `content_id`, `workspace_id`, `number`, `caption`, `script`, `format`, `platform`, `created_at` | One immutable version of a draft. Unique on (`content_id`, `number`) and on (`id`, `workspace_id`). Pre-Studio revisions keep their captions and assets, with an empty script and no format. `platform` is the target social platform; `instagram` is the only value the application accepts, and the column default gives it to revisions saved before the column existed. |
| `content_version_assets` | `version_id`, `asset_id`, `workspace_id`, `position` | The assets of a version, in order. Primary key (`version_id`, `position`). |
| `content_templates` | `id`, `workspace_id`, `name`, `caption`, `script`, `format` | Reusable draft fields. Unique on (`workspace_id`, `name`). Applying a template copies its fields into the editor. |
| `research_ideas` | `id`, `workspace_id`, `title`, `title_key`, `source_url`, `source_key`, `niche`, `evidence`, `status`, `post_type`, `created_at` | Unique by workspace, normalized title and normalized source. Status is `saved`, `shortlisted` or `archived`. `post_type` (YIN-87) is `image`, `carousel` or `reel`, checked by the service, and null while it is not decided, as for every older idea. |
| `draft_research_ideas` | `draft_id`, `workspace_id`, `idea_id` | One optional research reference per draft. Composite foreign keys keep both records in the same workspace. |
| `competitor_comparisons` | `id`, `workspace_id`, `niche`, `competitors`, `created_at` | A completed search saves an immutable comparison. The JSON rows hold each candidate's audience, offer, relevance, evidence and source URL. The request ID makes a completed request replayable within its workspace. |
| `collected_reels` | `id`, `workspace_id`, `account`, `usual_views`, `views`, `hook`, `followers`, `permalink`, `published_on`, `entered_at` | Reels of other accounts that the operator read on Instagram and entered by hand (YIN-86). `usual_views` is the median of the account as the operator entered it. An empty `usual_views`, `followers`, `permalink` or `published_on` is missing, never zero; CHECKs refuse usual views of 0 and negative counts. `entered_at` moves only when a figure changes. The multiple and the ranking are calculated when read, never stored. The service refuses the same Reel twice in a workspace: the same code in the link, under `/p/` or `/reel/`, or the same account and opening line when one of the two has no link. `account` is the handle of a third party, so the row is removable alone or with every row of that account, and it goes with the workspace. Rows do not expire. |
| `brand_checks` | `id`, `name`, `description`, `competitors`, `similar_names`, `lookups`, `decision`, `decision_note`, `decided_at`, `created_at` | Brand research of the local profile (YIN-5). It has no `workspace_id`: it holds no workspace data, works before the first workspace exists and survives the deletion of any workspace. The rows found and the lookups are JSON. `id` is the request ID, so a completed request is replayable. A CHECK ties `decided_at` to a `go` or `no_go` decision. |
| `disabled_skills` | `source_id`, `name` | The pinned skills the operator turned off (YIN-79), for every workspace. Primary key (`source_id`, `name`). No row means on. The registry itself is a file ([SKILL_SPEC.md](SKILL_SPEC.md)). |
| `niche_briefs` | `workspace_id`, `comparison_id`, `niche`, `audience`, `positioning`, `voice`, `pillars`, `formats`, `assessment`, `decision`, `decision_note`, `decided_at`, `updated_at` | One brief per workspace (YIN-51); the primary key is the workspace and cascades with it. `pillars` and `formats` are JSON. `comparison_id` links an optional comparison and becomes empty if it is deleted; the service refuses a comparison of another workspace. `assessment` is JSON for an AI hypothesis with its provider, model, role and reported cost, never evidence or metrics; its cited competitors must be names in the linked comparison. `decision` is `undecided`, `go` or `no_go`, with `decided_at` set exactly when it is not `undecided` (CHECK). Only the operator sets it. Saving changed content or a different comparison resets it to `undecided` and clears `assessment`, unless the save carries a new one. `assessment` provenance comes from the operator's renderer and is not bound to a recorded run. |
| `plan_slots` | `id`, `workspace_id`, `planned_at`, `time_zone`, `pillar`, `recurring_format`, `post_type`, `angle`, `idea_id`, `draft_id`, `created_at` | The editorial plan (YIN-72, YIN-75): a time to fill with a post, before any draft exists. It is never an approval. `pillar` and `recurring_format` are text copied from the niche brief, so a later change of the brief does not reach them; the service accepts only values of the current brief or the ones the slot already has. Both are optional, so a plan can start without a brief: the column then holds an empty string. `post_type` is `image`, `carousel` or `reel`. `draft_id` is unique and empty until the first save of the slot's draft. From then on the slot cannot be deleted, and its idea and post type are fixed. Composite foreign keys keep the idea and the draft in the same workspace, with no action on delete. |
| `run_history` | `id`, `workspace_id`, `kind`, `provider`, `model`, `outcome`, `started_at`, `duration_ms`, `steps`, `skills` | Finished AI runs and renders (YIN-78), for the Activity list and the time estimate. `id` is the request ID. `workspace_id` is empty for work of the local profile. `provider` and `model` are empty for a render and for a run that asks more than one model. `outcome` is `completed`, `cancelled`, `timed_out` or `failed` (CHECK); work that never began leaves no row. `steps` is JSON with the time per step. `skills` is JSON with the names of the pinned skills the prompt followed (YIN-80): an empty list when all were off, null for work without a skill stage and for rows older than the column. The row never holds prompts, answers, searches or addresses. The service keeps the newest 500 rows. |
| `editorial_reviews` | `id`, `workspace_id`, `content_id`, `version_id`, `attempt`, `fingerprint`, `planned_at`, `time_zone`, `account_id`, `account_handle`, `decision`, `decided_at`, `created_at` | Review attempts and human decisions. The planned time is UTC milliseconds with its IANA zone. `account_id` and `account_handle` are the target account as it was when the version was sent (YIN-82), both empty for a review without one. They have no foreign key: adding one would rebuild the table, and dropping the old copy would cascade to the publications and their metrics. The service checks the workspace of the account. The current attempt must belong to the latest active revision. Earlier attempts remain in history. |
| `publications` | `id`, `workspace_id`, `review_id`, `mode`, `shortcode`, `permalink`, `published_at`, `time_zone`, `boosted`, `created_at` | Posts that are live (YIN-49). `review_id` names the approved review, and through it the version and the draft; a later edit or an archived draft does not matter. `mode` is `manual` or `api` (CHECK); only `manual` is written today. The permalink the operator enters is the confirmation, so there is no unconfirmed row. It is stored in one canonical form and never fetched. Unique on (`workspace_id`, `shortcode`). The service refuses a time before the approval or in the future. A row can be removed only while it has no snapshots. |
| `publication_accounts` | `publication_id`, `workspace_id`, `account_id` | The account a post went out on, at most one. A post without a row has no account. Composite foreign keys keep both records in the same workspace. Removing an account removes only this link: the post and its metrics stay. It is a separate table because adding a composite foreign key to `publications` would rebuild that table, and dropping the old copy would cascade to the metrics. |
| `metric_snapshots` | `id`, `workspace_id`, `publication_id`, `window`, `revision`, `read_at`, `source`, `note`, `created_at` | A reading at `h24`, `h72` or `d7` (CHECK), inside the windows of [EXPERIMENTS](EXPERIMENTS.md#22-snapshots). Append-only: a correction adds the next `revision`, and the highest one counts. An empty `read_at` is a missed snapshot. `source` is `manual`, `api` or `synthetic`, and main sets it. `api` rows come from `instagram-insights.ts` (YIN-35): only for a post linked to the account the token belongs to, only inside an open window, and only when that window has no snapshot, so they never supersede a manual reading. A metric Meta leaves out is stored as `missing`; an answer with no value at all writes nothing, so a later run can still fill the window. Live ingestion is not verified, and nothing in the app starts it yet. |
| `metric_values` | `snapshot_id`, `workspace_id`, `metric`, `value`, `quality`, `reason` | One row per metric. A CHECK allows either a value of 0 or more with quality `actual` or `estimated`, or quality `missing` with no value and a reason. Engagement and rates are calculated when read, never stored. |

`importAsset` streams the file into `tmp/` while hashing it. Content Studio checks the staged file signature against its extension before storage. Inside one transaction it inserts the row and then renames the file into place, so an unknown workspace fails on the foreign key before any file moves. Importing the same content again into the same workspace returns the existing asset.

The draft tables come from migration `drizzle/20261218130426_drafts/` (YIN-26). The database itself keeps every row of a draft in one workspace, with composite foreign keys:

| From | To | On delete |
| --- | --- | --- |
| `content_versions` (`content_id`, `workspace_id`) | `contents` (`id`, `workspace_id`) | cascade |
| `content_version_assets` (`version_id`, `workspace_id`) | `content_versions` (`id`, `workspace_id`) | cascade |
| `content_version_assets` (`asset_id`, `workspace_id`) | `assets` (`id`, `workspace_id`) | no action: an asset used by a version cannot be deleted |

A version cannot point to a draft or an asset of another workspace, even through a bug in the service. The draft service (`src/main/services/drafts.ts`) also checks this before writing, so an agent gets a clear message instead of a constraint error.

The asset key uses `NO ACTION`, not `RESTRICT`. SQLite checks it at the end of the statement, so deleting a whole workspace still works: its versions are deleted in the same statement.

Versions are immutable. Every revision inserts a new `content_versions` row with the next `number`. The latest version is the one with the highest `number`. Ids are not used for ordering, because UUIDv7 is not monotonic within one millisecond. Archiving a draft, which the operator can do from its review and an MCP client with `archive_draft`, only sets `archived_at`. Restoring it, which only the operator can do in Publishing, clears the field: versions, reviews and approval stay as they were, because an archived draft cannot change. An editor save and an MCP edit check that the version being replaced is still current inside the same transaction. An MCP edit copies the existing script, format and platform into its new version.

Content Studio writes the optional research reference in the same transaction as the first version. Later revisions retain it at draft level. Several drafts can use the same idea, but a plan proposal leaves out the ideas of a slot or of a draft that is not archived (YIN-83). That is computed, not stored. The reference is available alongside the editor. When the operator generates fields with AI, its title and evidence go to the chosen provider ([Content fields](AGENT_RUNTIME.md#content-fields)); the source URL does not.

The editorial service assigns each submission a per-draft attempt number. It records the decision once and retains older attempts for inspection. The fingerprint covers the manual Instagram destination, workspace and revision IDs, caption, script, format, ordered asset IDs and hashes, the optional planned time and zone, and the target account when there is one (platform, ID and username).

The service requires an account only when the workspace has any. Each use of a review computes the fingerprint again with the account as it is now, so a renamed or removed account takes back the reviews that name it: the post is a draft again on its planned day. Requested changes stay to be answered, and a published version stays published. A review without an account keeps its earlier fingerprint format, so older approvals stay valid.

The calendar computes the time of a post and stores nothing for it (YIN-83): when it really went out for a published version, otherwise the time of the last review sent. A new version keeps that day but not the approval. The plan of a version that already went out does not pass to the next one.

When a render uses a background, the generated asset records the source ID, basename, source SHA-256, and operator's rights declaration and reference in `assets.background_provenance`. The generated media carries an opaque fingerprint of that record so identical-looking renders with different declarations can coexist in the content-addressed library. Saving a revision copies the record to the corresponding `content_version_assets.background_provenance` entry. Approval fingerprints and export manifests include the revision snapshot. Earlier rows and text-only renders have no background provenance, and earlier approval fingerprints retain their original format.

A recording for a Reel ([ADR 0010](adr/0010-reel-voice-over.md)) is an asset of type `audio/mpeg`. Its `assets.voice` holds the texts, the voice, the model, the raw timings and the `character-cost` that ElevenLabs reported. `listAssets` leaves recordings out, so the library and MCP do not show them, and a draft cannot attach one. A Reel that uses a recording keeps the voice and the ID of the recording in its own `voice`, and the export manifest repeats it. Nothing deletes a recording but the deletion of its workspace: it is about 16 KB per second.

An image made with AI ([ADR 0011](adr/0011-ai-images-with-codex.md)) has the origin `generated` and an `assets.ai_image` record: provider, model, the text of the operator, the ID and SHA-256 of the image it started from, and `onlyAi`, which is false when an imported image is behind it. Slides and Reels that use it as a background do not have the record. Their `background_provenance` has `ai: true` instead, which is missing for every other background, so earlier fingerprints stay the same. The export manifest includes both.

Other entities in ARCHITECTURE §3 get their tables in the issues that build them, each with its own migration.

### Deleting a workspace

`deleteWorkspace` (`src/main/services/workspaces.ts`) runs after a confirmation in a window owned by main, which also stops the MCP listener bound to that workspace. In one transaction it deletes the `workspaces` row, which cascades to every table above that holds workspace data, and moves `workspaces/<id>/` and `claude-sessions/<id>/` into `tmp/`. If Windows reports a folder in use, the folders move back and nothing is deleted. After the commit the moved files are removed; whatever is left in `tmp/` goes at the next start.

These stay: `brand_checks`, `disabled_skills` and the `run_history` rows without a workspace, which belong to the profile, the audit events below, backups and pre-migration snapshots that contain the workspace, and Claude Code's own transcripts in `claude-home` ([ADR 0005](adr/0005-embedded-claude-code-terminal.md)).

### Agent audit events

`agent_audit_events` stores the workspace ID, actor type and ID, operation, outcome, optional target ID and UTC timestamp. SQLite triggers reject updates and deletes. Draft mutations store the draft ID as the target. The table keeps workspace identifiers as historical values. Deleting a workspace does not cascade to the audit trail. Draft mutations insert their success event in the same transaction. The database backup contains this history. MCP client grants and credential hashes remain in memory, so a backup carries no active bearer credentials.

## 5. Migrations

- Change `src/main/storage/schema.ts`, then run `pnpm --filter @socialith/desktop db:generate` (add `--name <what>`). It writes `drizzle/<timestamp>_<name>/migration.sql` and a snapshot.
- Commit the generated folder. **Never edit a migration after it is committed.** Fix mistakes with a new migration. Migrations only go forward.
- Running `db:generate` again must print "No schema changes"; otherwise the schema and the migrations have drifted.
- Applied migrations are matched by **folder name**, as Drizzle's migrator does, never by file hash: the hash changes with line endings. `.gitattributes` also keeps `apps/desktop/drizzle/**` byte-exact (no CRLF conversion).
- At startup, `openStore` applies pending migrations in a single transaction. The migrations ship inside `app.asar`, so asar integrity covers them (SECURITY T4).
- **Before migrating an existing database**, `openStore` writes a snapshot to `backups/pre-migration-<timestamp>.db` with `VACUUM INTO`. The snapshot covers the database only: migrations do not touch asset files, which can be large.
- A database that records a migration this build does not have was written by a newer version. `openStore` refuses it instead of running older code on newer data. This also happens when switching to an older branch in development.
- If the database cannot be opened or migrated, the app shows an error and quits, instead of running without data.

## 6. Backup and restore

`createBackup(store, folder)` writes a folder, which must not exist or must be empty:

```text
manifest.json     { format: 1, createdAt, files: { "<relative path>": "<sha256>" } }
socialith.db      consistent snapshot (VACUUM INTO, WAL included)
workspaces/...    the asset files referenced by the snapshot
```

`restoreBackup(store, folder)` copies only the files declared in the manifest to a private, uniquely named `restore-staging-*/` directory. It checks the staged copy **before replacing current data**:

1. the manifest format is known;
2. every listed path is the database or an asset path, its source is a regular file beneath ordinary directories, and the staged file matches the listed SHA-256;
3. `PRAGMA integrity_check` on the snapshot returns `ok`;
4. every migration recorded in the snapshot is known to this app (by name), so a backup from a newer version is refused;
5. `PRAGMA foreign_key_check` finds no broken references, including cross-workspace draft attachments;
6. every asset row in the snapshot has a corresponding staged file whose hash agrees with the database.

After verification it applies forward migrations to the staged database while the current store stays open. It then closes the store, moves the current data to `restore-previous-<timestamp>/`, moves the staged data in and reconnects. Every completed rename is recorded. If the swap fails, for example when Windows still holds a file open, those renames are undone and the store reconnects to the previous data. Each restore uses its own staging directory and checks that its live database connection is still current before swapping it.

The manifest checks file consistency. Restore expects a backup from a trusted source.

`src/main/storage/storage.test.ts` covers restart, restore, each refused backup case, the pre-migration snapshot and workspace isolation. Each refusal case is built so that only one check can catch it, and removing that check makes its test fail. The tests also pass on Electron's own runtime:

```sh
ELECTRON_RUN_AS_NODE=1 <electron.exe> node_modules/vitest/vitest.mjs run src/main/storage --pool=threads
```

No UI or IPC calls backup or restore yet.

## 7. Not covered

- **Encryption at rest:** none. This is an accepted risk (SECURITY T18).
- **Single-file backups:** not supported. A backup is a folder.
- **Scheduled backups and backup retention:** not built.
