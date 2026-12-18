---
type: handoff
date: 2026-12-18
status: pronto per review
seq: 1
prev: nessuno
tags: [socialithos, yin-19, threat-model, architecture, ci, sha256-migration, yin-25, yin-24]
---

# Handoff: CI, PRD/ADR chiusi, bozza di modello di dominio e threat model

## Obiettivo

SocialithOS è un'app desktop open source e local-first per gestire account social, a partire da Instagram. L'AI la porta l'utente, ogni azione pubblica richiede un'approvazione umana imposta dall'applicazione. Siamo nella milestone "02 Local-first Foundation": serve prima un modello di dominio e un threat model approvati (YIN-19), perché storage (YIN-24) e secure shell (YIN-25) ne dipendono. Fa seguito a `2026-12-17-desktop-scaffold.md`, che in parte è superato (vedi "Da sapere").

## A che punto siamo

**Fatto e su `main` (`acaaa4c`):**
- YIN-23 **Done**: CI verde su Windows (`windows-latest`, checkout v7, setup-node v7, pnpm/action-setup v6).
- YIN-14 **Done**: `docs/PRD.md`, approvato dall'utente. Restano 5 domande aperte (PRD §9) e soglie delle metriche **[TBD]**.
- YIN-18 **Done**: `docs/adr/0001-electron-desktop-shell.md`. Scelta dell'utente: Electron. Il prototipo su macOS/Windows e il test di Tauri **non sono stati fatti**, e l'ADR lo dice.
- Repo migrato da SHA-256 a SHA-1 (vedi sotto). Nuovo remote: `yintong-zhou/socialith-os`.

**Pronto ma NON committato** (nel clone `D:\DEVS\socialith-os-sha1`, branch `zhouyintong96/yin-19-design-domain-model-and-threat-model`):
- `docs/ARCHITECTURE.md`: layer, 8 confini di fiducia (B1–B8), 14 entità con invarianti, diagramma di stato della pubblicazione, 8 seam per il cloud, 3 domande aperte.
- `docs/SECURITY.md`: 20 minacce STRIDE con stato (Implemented / Planned + issue / Accepted risk), lacune attuali, regole per preload e IPC.
- Questo file di handoff.

**YIN-19 è ancora aperta su Linear** (in Backlog) finché la bozza non è rivista e su `main`.

**Non iniziato:** YIN-24 (storage SQLite/Drizzle), YIN-25 (secure shell: preload, IPC, keychain, fuses, installer), YIN-26 (tool MCP).

## Cosa abbiamo provato che NON ha funzionato

- **`actions/checkout` su un repo SHA-256**: fallisce con `couldn't find remote ref <sha da 64 caratteri>`, sia su PR sia su `main`. Il repo locale era `sha256` (`git rev-parse --show-object-format`). Issue upstream `actions/checkout#1843` aperta, fix (PR #1945) non mergiato, nemmeno in v7.0.1. All'inizio sembrava una race con il merge veloce della PR: non lo era.
- **Fork di terze parti di checkout con il fix**: scartato, è codice non rivisto nella pipeline.
- **Spostare `.git` nella cartella originale `D:\DEVS\socialith-os`**: `Permission denied` sia da bash sia da PowerShell, probabilmente lo tiene aperto Orca. Non l'ho aggirato. Quella cartella è rimasta un repo SHA-256 obsoleto.
- **Confrontare i commit migrati con `git archive | sha256sum`**: dà sempre "diverso", perché l'header del tar contiene l'hash del commit, che cambia col formato. Va confrontato l'albero estratto (`diff -r`).
- **`gh pr create`**: l'utente apre le PR a mano, sempre. Non usarlo né proporlo (memoria `feedback-pr-manual`).
- **Mermaid in locale**: non verificabile senza una dipendenza nuova. I 3 diagrammi sono scritti in sintassi conservativa ma non sono mai stati renderizzati.
- **`minimumReleaseAgeExclude` in `pnpm-workspace.yaml`**: non serve più, i pacchetti hanno superato le 24 ore. Rimosso, il lockfile non è cambiato.

## Problemi incontrati e come li abbiamo risolti

- **Repo in SHA-256 → CI rossa allo step di checkout.**
  - Causa: vedi sopra, GitHub Actions non supporta quel formato.
  - Correzione: migrazione a SHA-1. Backup con `git bundle` verificato; `git fast-export | git fast-import` in un repo `--object-format=sha1`; verifica che l'albero dei file sia identico su tutti e 6 i commit; vecchio repo rinominato in `yintong-zhou/socialith-os-sha256-old` (non cancellato: il token `gh` non ha lo scope `delete_repo`); nuovo repo pubblico creato, `main` pubblicato. Le PR e il branch di feature del vecchio repo non sono stati copiati.

## Decisioni prese

| Scelto | Scartato | Perché |
| --- | --- | --- |
| Electron (ADR 0001) | Tauri | Stack Node end to end (node-pty, MCP SDK, Fastify, SQLite, Remotion/Playwright) senza sidecar; stesso engine su ogni OS. Scelta dell'utente, rivedibile. |
| Migrare il repo a SHA-1 | Checkout manuale nel workflow; fork di terze parti | Storia minima, costo basso ora; elimina il problema anche per workflow e tool futuri. Approvato dall'utente. |
| Rinominare il vecchio repo | Cancellarlo | Meno distruttivo e senza `delete_repo`. Da cancellare a mano se si vuole. |
| CI solo su Windows | Matrix Windows + macOS | Richiesta dell'utente "per ora". Rimettere la matrix quando servono i build macOS. |
| Modello di dominio concettuale | Schema Drizzle e colonne | Lo storage è di YIN-24 (`DATABASE.md`). |
| Approvazione legata all'hash di una versione, nessun tool MCP di approvazione | Approvazione sul contenuto o su un flag | Rende applicabile "un agente non approva se stesso" e invalida l'approvazione a ogni modifica. |
| Ogni mitigazione marcata Implemented / Planned / Accepted risk | Tutto "mitigato" | Con AGENTS.md non si dichiara fatto ciò che non lo è. |
| Linear Done solo dopo il merge su `main` | Done subito dopo la bozza | Lo stato deve rispecchiare il repo. |

## File toccati

In questa sessione, tutti nel clone SHA-1:
- `.github/workflows/ci.yml`: da matrix Win+macOS a solo `windows-latest`; action aggiornate a checkout v7, setup-node v7, pnpm/action-setup v6. (su `main`)
- `pnpm-workspace.yaml`: tolte le voci `minimumReleaseAgeExclude`. (su `main`)
- `docs/PRD.md`: nuovo. (su `main`)
- `docs/adr/0001-electron-desktop-shell.md`: nuovo. (su `main`)
- `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, questo handoff: nuovi, **non committati**.
- Fuori dal repo: memoria `feedback-pr-manual.md` nella cartella di memoria del progetto; backup in `D:\DEVS\_sha1-migration\` (bundle SHA-256, copia convertita).

## Dove vogliamo andare

Piano da implementare, in ordine. L'ordine è un'ipotesi dedotta da "riprendi a implementare il piano": conferma o correggi.

1. **Far rivedere ARCHITECTURE.md e SECURITY.md all'utente.**
   - Le domande aperte sono in ARCHITECTURE §6 (un account per workspace? trascrizioni degli agenti? MCP via stdio o porta locale?) e in PRD §9.
   - Poi, solo su richiesta, commit e push del branch. La PR la apre l'utente.
   - Dopo il merge su `main`, YIN-19 → Done su Linear.
2. **YIN-25, prima fetta: secure shell senza dipendenze nuove**, già in SECURITY.md come Planned:
   - T3: `session.setPermissionRequestHandler` deny-by-default;
   - T1: togliere `'unsafe-inline'` da `style-src` se Tailwind lo permette;
   - `file://` → protocollo custom.
   Lavorare nel clone, con verifica completa: `pnpm lint`, `typecheck`, `test`, `build` e prova dell'app.
3. **Poi preload e IPC** (regole in SECURITY §6). La validazione con Zod e l'impostazione dei fuses con electron-builder sono **dipendenze nuove: chiedere prima**.
4. **YIN-24: storage SQLite/Drizzle**, modellato su ARCHITECTURE §3, con `docs/DATABASE.md`. Anche qui dipendenze nuove (driver SQLite, drizzle-orm): chiedere prima.
5. Fuori sequenza e indipendenti dal repo: YIN-16 e YIN-32 (Urgent, fattibilità AI e Meta).

## Da sapere prima di toccare qualcosa

- **Lavora in `D:\DEVS\socialith-os-sha1`**. `D:\DEVS\socialith-os` è un repo SHA-256 obsoleto: niente `git push`/`fetch` lì, il remote ora è SHA-1. Per riportare tutto nella cartella originale serve chiudere Orca e sostituire `.git`. Nel clone, dopo un clone nuovo, serve `pnpm install`.
- **Commit e push solo se l'utente lo chiede. Le PR le apre sempre l'utente a mano**: dopo il push fermati e riporta il nome del branch. Aspetta il suo ok anche per promuovere o chiudere un'issue su Linear.
- **Nuove dipendenze e cambi di architettura vanno chiesti prima** (AGENTS.md e CORE.md).
- **La CI parte solo su push a `main` e su PR**, non su un branch senza PR. Gira su `windows-latest` con pnpm da `packageManager`.
- Usa `pnpm exec ...`, mai `npx`. Il primo `pnpm dev` scarica il binario di Electron.
- **Mermaid mai renderizzato**: dopo il push controlla i 3 diagrammi di ARCHITECTURE.md su GitHub.
- **Il handoff `2026-12-17-desktop-scaffold.md` è superato** in questi punti: dice "nulla committato", "siamo su `main` senza branch", "matrix macOS", "decidi l'esclusione release-age". Per il resto (token, test visivo con `.tmp/cdp.mjs`, trappole Tailwind e Vite) vale ancora.
- **Aperti noti:**
  - YIN-2 e YIN-14 hanno la stessa acceptance (probabile duplicato: YIN-14 è figlia di YIN-2).
  - La relazione Linear "YIN-23 bloccata da YIN-19" è incoerente con YIN-23 già Done.
  - In AGENTS.md la tabella "Documentation routing" ha ancora link rotti, anche se PRD, ARCHITECTURE e SECURITY ora esistono.
  - Il README (riga ~102) cita ancora installer macOS nella roadmap: è un obiettivo, non va cambiato.
  - Il vecchio repo `yintong-zhou/socialith-os-sha256-old` va cancellato a mano dall'utente.
