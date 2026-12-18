---
type: handoff
date: 2026-12-18
status: in corso
seq: 4
prev: docs/handoff/2026-12-18-threat-model-and-foundation-3.md
tags: [socialithos, yin-25, yin-24, fuses, installer, sqlite, drizzle, backup-restore]
---

# Handoff: YIN-25 chiusa (fuses e installer), YIN-24 fatta ma senza commit

## Obiettivo

SocialithOS è un'app desktop open source e local-first per gestire account social (Instagram per primo), con AI portata dall'utente e approvazione umana obbligatoria. Stiamo chiudendo la milestone "02 Local-first Foundation" (YIN-23, YIN-24, YIN-25), cioè shell Electron sicura e storage locale. Account, bozze, MCP e pubblicazione poggiano su queste basi.

## A che punto siamo

**Branch** (tre in pila, nessuna PR aperta; `main` è ancora a `78d36f0`):

1. **`zhouyintong96/yin-25-preload-and-ipc`**, a `30d3a91`, pushato: preload e IPC, più gli handoff -2 e -3.
2. **`zhouyintong96/yin-25-fuses-and-installer`**, a `fbdcca8`, pushato:
   - `pnpm package` crea un installer NSIS non firmato con electron-builder 26.18.1, con i fuses impostati;
   - `pnpm check:package` verifica i fuses e la protezione dall'alterazione dell'app impacchettata;
   - SECURITY.md: T4 Implemented, T6 spostata a YIN-32/YIN-16.
3. **`zhouyintong96/yin-24-implement-local-workspace-storage`**, creato sopra `fbdcca8`. **Nessun commit, tutto su disco.** Contiene:
   - SQLite tramite `node:sqlite`, con Drizzle 1.0.0-rc.6;
   - le tabelle `workspaces` e `assets`, con migrazioni generate;
   - gli asset salvati per SHA-256;
   - backup e restore verificati;
   - una cartella dati separata per dev;
   - `docs/DATABASE.md`.

   Questo handoff sta nello stesso working tree.

**Verificato su YIN-24:**
- lint (0 errori, i 6 warning di Bklit), typecheck, 71 test (17 di storage) e build passano;
- gli 8 controlli di backup e restore sono stati disattivati uno alla volta, e ognuno fa fallire il suo test;
- i test di storage passano anche sul Node 24.24 di Electron;
- in dev il database nasce in `%APPDATA%\SocialithOS Dev`;
- l'app impacchettata applica la migrazione letta dall'asar;
- `check:package` passa ancora.

**Linear:**
- YIN-25 e YIN-24 sono In Progress, ciascuna con un commento di avanzamento;
- nella milestone 02 restano solo queste due (YIN-23 è Done).

**Vault:**
- `_raw/2026-12-18-electron-builder-fuses.md`;
- `_raw/2026-12-18-drizzle-1-node-sqlite-electron.md`;
- una proposta di lezione in `INBOX.md`: "prova un controllo di sicurezza anche su una build senza la protezione".

**Non iniziato:**
- UI e IPC per backup e restore;
- YIN-26 (MCP);
- keychain (T6, arriva con YIN-32/YIN-16);
- firma dell'installer.

## Cosa abbiamo provato che NON ha funzionato

- **Leggere la documentazione di electron.build con web-fetch.** Le pagine arrivano vuote (contenuto via JS) o con 403. Leggi il sorgente con `gh api repos/electron-userland/electron-builder/contents/...`, con l'header `Accept: application/vnd.github.raw`.
- **Provare il fuse `NODE_OPTIONS` con `--require`.** Passa anche senza fuse, perché le app Electron impacchettate ignorano già `--require`. Ora `NODE_OPTIONS` si controlla solo leggendo il fuse wire.
- **Iniettare `require('fs')` nel main dell'asar ricompattato.** Il main è ESM, quindi l'app si rompeva da sola invece di essere bloccata dall'integrità. Usa `process.getBuiltinModule('node:fs')`, che funziona in ESM e CJS.
- **Confrontare le migrazioni per hash in `verifyBackup`.** L'hash è dei byte grezzi di `migration.sql`, e con `core.autocrlf=true` cambia al checkout. Ora il confronto è per nome, come fa Drizzle, e c'è `.gitattributes` con `-text`.
- **Il primo rollback del restore.** Lo spostamento iniziale era fuori dal `try`, e il `catch` cancellava i file in base ai nomi. Un fallimento a metà avrebbe diviso i dati in due cartelle. Ora ogni rename fatto viene registrato e annullato in ordine inverso.
- **Drizzle 0.45 stabile:** non ha un driver `node:sqlite`.
- **better-sqlite3:** scartato perché la build nativa per Electron rompe Vitest, che gira sul Node 26 di sistema.
- **`npx tsc` da `apps/desktop`:** risolve il percorso sbagliato. Usa `pnpm exec tsc -p tsconfig.node.json --composite false --noEmit`.
- **`npm view pkg@rc campo1 campo2 --json`:** per le RC restituiva `undefined`. Interroga un campo alla volta.
- **`python`:** non è installato. Per gli script usa node.
- **`bytes[i] ^= x` su un Buffer:** con `noUncheckedIndexedAccess` dà errore di typecheck. Usa `readUInt8` e `writeUInt8`.

## Problemi incontrati e come li abbiamo risolti

- **`ERR_PNPM_IGNORED_BUILDS` per `electron-winstaller`** (serve solo a Squirrel). Correzione: `allowBuilds: electron-winstaller: false` in `pnpm-workspace.yaml`.
- **pnpm 12 chiede di approvare le skill di `drizzle-kit`** (ha una cartella `skills/`). Correzione: `permissions: drizzle-kit: skills: false` (SECURITY T11).
- **L'asar pesava 61 MB**, perché electron-builder impacchetta tutte le `dependencies`. Correzione: le librerie del solo renderer stanno in `devDependencies`. In `dependencies` vanno solo gli import usati a runtime da main e preload: oggi `zod` e `drizzle-orm`. Il commento in `electron-builder.yml` lo spiega.
- **La cartella di installazione si chiamava `@socialithdesktop`.** Correzione: `extraMetadata.name: socialith-os`.
- **Dopo modifiche al lockfile Electron riscarica il binario** (cambia il suffisso del peer nel percorso dello store). Lo scarica al primo `require('electron')`.
- **`FuseState` non è esportato da `@electron/fuses`.** Nel wire, `48` = off e `49` = on.
- **Su Windows non si può rinominare un file SQLite aperto.** Chiudi la connessione prima di spostare i file, e nei test chiudi ogni store prima di cancellare la cartella temporanea.
- **Simulare un rename fallito nei test:** `vi.mock('node:fs')` con un interruttore in `vi.hoisted`, come in `storage.test.ts`.

## Decisioni prese

| Scelto | Scartato | Perché |
| --- | --- | --- |
| electron-builder 26.18.1 con la chiave `electronFuses` | `@electron/fuses` come dipendenza diretta | electron-builder lo include già, e su Windows incorpora da solo l'hash dell'asar. |
| Fuses: RunAsNode, NODE_OPTIONS, inspect e privilegi di file:// disattivati; integrità dell'asar, solo da asar e cifratura dei cookie attivate | Valori predefiniti | T4. La cifratura dei cookie non si può più disattivare. |
| appId `io.github.yintong-zhou.socialith-os` | `it.icpn.socialithos` | Non rivendica un dominio. Si può cambiare prima del primo rilascio. |
| Keychain (T6) con YIN-32/YIN-16 | Farlo in YIN-25 | Nessun segreto da salvare, oggi. |
| Branch in pila uno sopra l'altro | Un'unica PR | L'utente può aprire e mergiare le PR in sequenza. |
| Drizzle 1.0.0-rc.6 con il driver `node-sqlite` | 0.45 con un adattatore proxy; better-sqlite3 | Driver sincrono, nessun modulo nativo, drizzle-kit senza dipendenze. Rischio: è una RC, versione bloccata. |
| Codice in `src/main/storage` | `packages/db` subito | Un solo consumatore. Il codice non importa Electron, quindi si sposta così com'è. |
| Backup come cartella (db, asset, manifest) | Un unico .zip | Nessuna dipendenza. |
| Schema con solo `workspaces` e `assets` | Tutte le entità di ARCHITECTURE | Ogni issue aggiunge le sue tabelle. |
| Cartella dati di dev `SocialithOS Dev` | Cartella condivisa con l'app installata | Le migrazioni di dev non toccano il database installato. |
| Migrazioni confrontate per nome | Per hash | L'hash cambia con il CRLF. |
| Prossimo passo: commit di YIN-24, poi YIN-26 | Prima la UI di backup/restore | Scelta dell'utente in questa sessione. |

## File toccati

- **Branch dei fuses (`fbdcca8`, committato):**
  - `apps/desktop/electron-builder.yml` (nuovo);
  - `apps/desktop/scripts/check-package.mjs` (nuovo);
  - `apps/desktop/package.json`: `productName`, `description`, gli script `package` e `check:package`, dipendenze spostate;
  - `package.json` della root: `package` e `check:package`;
  - `pnpm-workspace.yaml`: `allowBuilds`;
  - `apps/desktop/eslint.config.js`: `dist` ignorato, globali Node per `scripts/`;
  - `README.md`, `docs/SECURITY.md`.
- **Branch YIN-24 (non committato):**
  - `.gitattributes` (nuovo): migrazioni byte per byte;
  - `apps/desktop/drizzle.config.ts` (nuovo) e `apps/desktop/drizzle/20261218121957_init/` (generata);
  - `apps/desktop/src/main/storage/`:
    - `schema.ts`: tabelle e `uuidv7`;
    - `store.ts`: apertura, migrazioni, snapshot prima di migrare, rifiuto dei dati più nuovi;
    - `assets.ts`: import per SHA-256, isolamento per workspace;
    - `backup.ts`: backup, verifica, restore con rollback;
    - `storage.test.ts`: 17 test;
  - `apps/desktop/src/main/index.ts`: cartella dati di dev, apertura dello store, dialog di errore, chiusura con `isOpen`;
  - `apps/desktop/electron-builder.yml`: `drizzle/**/migration.sql` incluso nell'asar;
  - `apps/desktop/package.json`: `drizzle-orm` nelle dipendenze, `drizzle-kit` tra quelle di sviluppo, script `db:generate`;
  - `pnpm-lock.yaml`;
  - `pnpm-workspace.yaml`: `permissions`;
  - `docs/DATABASE.md` (nuovo);
  - `docs/SECURITY.md`: §4, T12 "Partly Implemented", revisione di B2;
  - `AGENTS.md`: link a DATABASE.md;
  - `README.md`: la struttura del progetto;
  - questo handoff.
- **Fuori dal repo:**
  - `D:\DEVS\socialith-os\.tmp\fuse-check.mjs`: superato da `scripts/check-package.mjs`;
  - le due note in `ai-brain/_raw/` e la proposta in `ai-brain/INBOX.md`.

## Dove vogliamo andare

1. **Controlla il remoto:** `git fetch`, `git ls-remote origin` e `gh pr list --state all`. L'utente potrebbe aver aperto o mergiato le PR di YIN-25 nel frattempo. Non fare rebase: i commit di base restano validi anche dopo un merge commit.
2. **Committa e pusha il branch YIN-24** (l'utente l'ha scelto come prossimo passo). Lancia prima lint, typecheck, test e build. Messaggio proposto:
   `feat(desktop): local SQLite storage with migrations, assets and backup/restore (YIN-24)`, seguito dalla riga `Co-Authored-By`.
   Poi `git push -u origin zhouyintong96/yin-24-implement-local-workspace-storage`.
3. **Ricorda all'utente l'ordine delle PR**, che apre lui: preload, poi fuses, poi storage. Ognuna si appoggia alla precedente; con base `main` mostrano anche i commit sotto.
4. **Inizia YIN-26** (risorse e tool MCP tipizzati) in plan mode:
   - leggi la issue su Linear, ARCHITECTURE §6 domanda 3 (stdio o rete locale) e SECURITY T7, T8 e T9;
   - `docs/MCP_SPEC.md` non esiste ancora;
   - l'SDK TypeScript ufficiale di MCP è una dipendenza nuova: va chiesta;
   - va decisa con l'utente la questione del trasporto.

## Da sapere prima di toccare qualcosa

- **Lavora solo in `D:\DEVS\socialith-os-sha1`.** La shell torna sempre in `D:\DEVS\socialith-os`, il vecchio repo: usa percorsi assoluti. Il vecchio repo ospita solo `.tmp/` con gli script CDP (`cdp.mjs`, `console.mjs`, `close.mjs`).
- **App in dev:** da `apps/desktop`, `pnpm exec electron-vite dev --remoteDebuggingPort 9222`.
- **App impacchettata:** `pnpm package`, poi `apps/desktop/dist/win-unpacked/SocialithOS.exe --remote-debugging-port=9222`.
- **Chiusura dell'app:** sempre con `node D:/DEVS/socialith-os/.tmp/close.mjs`. Mai uccidere i processi Electron per nome, perché anche Orca è Electron. `check:package` li ferma per PID.
- **`pnpm check:package`** vuole prima `pnpm package` e la porta 9222 libera.
- **Test di storage sul runtime di Electron:** da `apps/desktop`,
  `ELECTRON_RUN_AS_NODE=1 "$(node -e "console.log(require('electron'))")" node_modules/vitest/vitest.mjs run src/main/storage --pool=threads`.
- **Migrazioni:**
  - cambia `schema.ts`, poi `pnpm --filter @socialith/desktop db:generate --name <cosa>`;
  - una seconda esecuzione deve rispondere "No schema changes";
  - non modificare mai una migrazione già committata.
- **Cartelle dati:** dev usa `%APPDATA%\SocialithOS Dev`, l'app impacchettata `%APPDATA%\SocialithOS`. `%APPDATA%\@socialith` è vecchia e inutilizzata: cancellala solo con l'ok dell'utente.
- **Le librerie del solo renderer vanno in `devDependencies`.** Se un import del main finisce lì, in dev funziona ma l'app impacchettata si blocca all'avvio.
- **Gli avvisi "LF will be replaced by CRLF" sono innocui.** Le migrazioni sono escluse dalla conversione.
- **Regole dell'utente:** commit e push solo su richiesta, le PR le apre lui, le dipendenze nuove vanno chieste prima. Prima di rebase, amend o force push esegui `fetch` e controlla le PR.
- **Linear collega i branch che contengono l'identificativo** (es. `yin-24`).
