# SocialithOS: Architecture

- **Status:** Draft for review (YIN-19)
- **Date:** 2026-12-18
- **Inputs:** [PRD](PRD.md), [ADR 0001](adr/0001-electron-desktop-shell.md), `AGENTS.md`, Linear project SocialithOS.
- **Companion:** [SECURITY.md](SECURITY.md) holds the threat model and the mitigation status.

This document is conceptual: entities, relations, invariants, trust boundaries and cloud seams. It does not define columns, types or Drizzle schemas. Persistence is owned by YIN-24 (`DATABASE.md`). Items not backed by the PRD, `AGENTS.md` or Linear are marked **[Assumption]**.

## 1. Layers

```text
Renderer (React UI)
   │  typed, validated IPC only
Main process
   ├─ Application services   ← the only place with business rules
   │     used by: UI (via IPC), MCP server, job runner, agent adapters
   ├─ Domain                 independent of Electron and AI providers
   └─ Adapters               SQLite, filesystem, keychain, Meta API, AI CLIs
```

Rules from `AGENTS.md`:

- UI, MCP, agents and workflows call the same application services, under the same permissions.
- UI components never query the database.
- Domain logic does not import Electron or an AI provider.
- Packages are created when needed, not speculatively.

## 2. Trust boundaries

```mermaid
flowchart LR
    UI["Renderer: React UI"]
    IPC["Preload and IPC bridge"]
    SVC["Application services in main"]
    DB[("SQLite and workspace files")]
    KEY["OS keychain"]
    MCP["Local MCP server and API"]
    JOB["Job runner"]
    CLI["AI CLI subprocess"]
    META["Meta APIs"]
    BUCKET["Operator object storage"]
    SITES["Source sites"]
    EXT["External MCP clients"]
    SKILL["Third party skills"]
    CLOUD["Future cloud"]

    UI -- B1 --> IPC
    IPC -- B1 --> SVC
    SVC -- B2 --> DB
    SVC -- B3 --> KEY
    EXT -- B4 --> MCP
    MCP --> SVC
    SVC -- B5 --> CLI
    CLI -- B4 --> MCP
    JOB --> SVC
    SVC -- B6 --> META
    SVC -- B9 --> BUCKET
    META -- B9 --> BUCKET
    SVC -- B10 --> SITES
    SKILL -- B7 --> CLI
    SVC -. B8 .-> CLOUD
```

| ID | Boundary | What crosses it | Trust assumption |
| --- | --- | --- | --- |
| B1 | Renderer to main (IPC) | UI intents and view data | The renderer is untrusted. It never sees secrets and can only call typed, allowlisted operations. |
| B2 | Main to local storage | Workspace data and assets | Same-user access. Real user data stays outside the repository. |
| B3 | Main to OS keychain | Credential references and secrets | Secrets are read in main only, at the moment of use. |
| B4 | MCP clients to the local server | Tool calls and resource reads | Every client and every tool input is untrusted. Calls are scoped to a workspace and a permission grant. |
| B5 | Main to AI CLI subprocess | Prompts, tool results, streamed output | Model output is untrusted. The CLI runs with the user's own privileges (see SECURITY.md, T10). |
| B6 | Main to Meta APIs | Authorized API calls, publish requests | Official APIs and supported OAuth only. A response is evidence only once confirmed. |
| B7 | Third-party skills into the agent | Skill instructions and files | Untrusted until audited and pinned. |
| B8 | Local to cloud (future) | Sync and remote jobs | Not built. See section 5. |
| B9 | Main to operator object storage | Approved media at publish time, presigned URLs | Optional. Only the approved version leaves the machine, under a random key, deleted once the outcome is known. Meta fetches it through a short-lived presigned URL. See [ADR 0004](adr/0004-publish-media-hosting.md). |
| B10 | Main to source sites | One request per source address that an AI returned | The address and the answer are untrusted. Public HTTPS sites only, and only the status and the redirect address are read (see SECURITY.md, T22). |

## 3. Domain model

### 3.1 Entities

```mermaid
erDiagram
    WORKSPACE ||--o{ ACCOUNT : has
    WORKSPACE ||--o{ CONTENT : owns
    WORKSPACE ||--o{ ASSET : stores
    WORKSPACE ||--o{ JOB : runs
    WORKSPACE ||--o{ EXPERIMENT : tests
    WORKSPACE ||--o{ AGENT_SESSION : hosts
    WORKSPACE ||--o{ PERMISSION_GRANT : scopes
    WORKSPACE ||--o{ AUDIT_EVENT : records
    ACCOUNT ||--o| CREDENTIAL : uses
    CONTENT ||--|{ CONTENT_VERSION : versions
    CONTENT_VERSION }o--o{ ASSET : includes
    CONTENT_VERSION ||--o{ APPROVAL : receives
    CONTENT_VERSION ||--o{ PUBLICATION : becomes
    ACCOUNT ||--o{ PUBLICATION : targets
    PUBLICATION ||--o{ METRIC_SNAPSHOT : measured_by
    EXPERIMENT ||--o{ LEARNING_ENTRY : holds
    METRIC_SNAPSHOT ||--o{ LEARNING_ENTRY : supports
```

### 3.2 Entities and invariants

| Entity | Meaning | Invariants |
| --- | --- | --- |
| **Workspace** | The brand and the unit of isolation. | Every service call carries a workspace id. Nothing is shared across workspaces by default. A workspace works without an account and can hold several. Deleting it deletes everything it owns except its audit events ([DATABASE §4](DATABASE.md#deleting-a-workspace)). |
| **Account** | A social account on one platform. | Platform, external id and status. Credentials by reference only. Instagram is the only platform in the MVP. Today a record holds the platform, the username and an optional role in the strategy. The external id, status and credentials come with the connection (YIN-62). |
| **Credential** | A pointer to a secret in the OS keychain. | The secret is never stored in the database, never sent to the renderer, a prompt, a log or an MCP response. |
| **Content** | An idea or piece of work and its lifecycle. | Owned by one workspace. Its content lives in versions. |
| **ContentVersion** | One immutable snapshot of the piece. | Immutable once submitted for approval. Has a hash over the caption, the asset hashes, the target account and the schedule. |
| **Asset** | A file used by a version (image, video, template output). | Stored under the workspace, addressed by content hash, with its origin (generated or imported) recorded. |
| **Approval** | A human decision on one specific version. | Bound to the version hash. Created only by a human action in the UI. There is no MCP tool and no agent path that creates one. Any change to the version invalidates it, and so does renaming or removing the account it names. |
| **Job** | A persistent unit of background work: render, publish, snapshot. | State machine with bounded retries and an idempotency key. Survives restarts. Duplicate jobs for the same target are prevented. |
| **Publication** | A version published (or to be published) to an account. | Mode is `api` or `manual`. The external identifier is stored before the publish call is retried. Marked published only with a confirmation, and the confirmation source is recorded (API-confirmed or a permalink entered by the user). |
| **MetricSnapshot** | Insights for a publication at a point in time (24 h, 72 h, 7 d). | Each value has a source (`api`, `manual`, `synthetic`) and a quality (`actual`, `estimated`, `missing`). A missing value is empty with a status, never zero. Money is stored as integer minor units. |
| **Experiment** | A hypothesis-driven comparison of content. | Comparisons of organic posts are labelled non-randomized and never claimed as causal. |
| **LearningEntry** | One observation, hypothesis, evidence or lesson. | Kept as separate records of distinct kinds, linked to the snapshots that support them. Persistent memory is not described as model retraining. |
| **AgentSession** | A run of an integrated AI CLI or an external MCP client. | Scoped to one workspace. The adapter and the start and end are recorded. **[TBD]** whether transcripts are stored. |
| **PermissionGrant** | What an agent client may do. | Scoped by workspace, client, tool and expiry. The default is no access. |
| **AuditEvent** | A record of a sensitive action. | Append-only. Records the actor (human, agent or system), the action, the target and the result. |

### 3.3 Lifecycle of a publication

This is a proposal for the state names. YIN-31, YIN-33 and YIN-34 own the final state machine. A post published by hand (YIN-49) skips it: its row is created once the post is live, with the permalink as confirmation. The record starts from the account the approval names (YIN-82), and the operator can change it, because it states where the post really went. Older records have none until the operator chooses one.

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> InReview : submit
    InReview --> Approved : human approves
    InReview --> Draft : changes requested
    Approved --> Draft : edited, approval invalid
    Approved --> Scheduled : schedule
    Scheduled --> Publishing : job starts
    Publishing --> Published : confirmed externally
    Publishing --> Unconfirmed : no confirmation
    Publishing --> Failed : error
    Failed --> Publishing : bounded retry
    Unconfirmed --> Published : confirmation found
    Unconfirmed --> Failed : checked, not published
```

Rules the state machine must enforce:

- A version can only enter `Scheduled` or `Publishing` with a valid approval whose hash matches the version at that moment. The check is repeated by the publish job, not only at scheduling time.
- `Published` requires a recorded confirmation. A publish call that returns without confirmation leaves the publication `Unconfirmed`.
- A retry first checks the stored external identifier and its status, so a repeated attempt cannot publish twice.

### 3.4 Not modelled yet

These belong to later issues and are deliberately left out: research items and competitor data (YIN-29), skill entities in the database (the pinned registry is a file, see [SKILL_SPEC.md](SKILL_SPEC.md); the database only holds which skills the operator turned off), the comment and DM inbox (YIN-50), automation workflows (YIN-37), billing and tenancy (YIN-44, YIN-45).

## 4. Where the invariants are enforced

| Invariant | Enforced in |
| --- | --- |
| Human approval before anything public | Application service, checked again in the publish job. Not in the UI or the agent. |
| An agent cannot approve its own action | The main process requires a human confirmation in a window it owns ([ADR 0008](adr/0008-app-styled-confirmation-window.md)). MCP and agent adapters have no approval operation. |
| Workspace scoping | Every application service takes a workspace id and a grant. Queries are filtered by it. |
| Secrets stay in main | Credential adapter. No DTO that crosses B1 or B4 has a secret field. |
| Honest numbers | Metric source and quality are required fields. |

## 5. Cloud migration seams

The local edition stays the core. The cloud edition (YIN-44, YIN-45) is not built, but these seams keep it possible without a rewrite:

| Seam | Local now | Cloud later |
| --- | --- | --- |
| Identifiers | UUIDv7 or ULID text ids, no autoincrement | Same ids, safe to merge across devices |
| Time | UTC timestamps | Same |
| Money | Integer minor units plus currency | Same |
| Database | SQLite behind Drizzle | PostgreSQL. Keep SQLite-only features out of the domain layer. |
| Scheduler | Local job runner | Remote worker. `Job` is the seam, because it is persistent and idempotent. |
| Assets | Local files addressed by hash | Object storage behind the same interface |
| Tenancy | Workspace scoping on every call | The workspace is the tenant candidate. Adding a tenant id is then mechanical. Not added now. |
| Secrets | OS keychain | Managed secret store |

**[Assumption]** The cloud edition does not change the domain model above. YIN-44 re-checks this and redoes the threat model for B8.

## 6. Open questions

1. Are agent transcripts stored, and for how long? This is both a privacy and an audit question.
2. External MCP clients use Streamable HTTP on IPv4 loopback. [ADR 0002](adr/0002-mcp-transport.md) records the decision for boundary B4.
