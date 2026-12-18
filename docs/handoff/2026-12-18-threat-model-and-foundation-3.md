---
type: handoff
date: 2026-12-18
status: in corso
seq: 3
prev: docs/handoff/2026-12-18-threat-model-and-foundation-2.md
tags: [socialithos, yin-25, yin-54, preload, ipc, zod, brand-inputs, motion-ai-audit]
---

# Handoff: input brandizzati in main, preload e IPC pushati, poi fuses/installer e keychain

## Obiettivo

SocialithOS è un'app desktop open source e local-first per gestire account social (Instagram per primo), con AI portata dall'utente e approvazione umana obbligatoria. Siamo nella milestone "02 Local-first Foundation". Va chiusa la shell Electron sicura (YIN-25): mancano fuses, installer e keychain. Dopo viene lo storage locale (YIN-24). Senza questi pezzi nessuna feature reale, cioè account, bozze e pubblicazione, può poggiare su basi sicure.

## A che punto siamo

**In `main` (`78d36f0`, PR #3 mergiata dall'utente):**
- YIN-19: ARCHITECTURE.md e SECURITY.md.
- YIN-25, prima parte: permessi negati per default, CSP stretta, protocollo `app://renderer`.
- Grafici Bklit e Motion.
- Input e select con la grafica del brand:
  - select personalizzabile con `appearance: base-select`;
  - nuovo componente `components/ui/input.tsx` con focus, `aria-invalid` e disabled come da §8.1.

**Branch `zhouyintong96/yin-25-preload-and-ipc`** (`cf90215`, sopra `main`, pushato; la PR non è ancora aperta):
- preload sandboxed in CommonJS, che espone solo `window.socialith.openExternal`;
- allowlist dei canali in `src/shared/ipc.ts`;
- `createHandler` in `src/main/ipc.ts`: controlla il mittente (frame principale più origine ammessa), valida con una tupla Zod e restituisce solo errori generici;
- SECURITY.md: T2 e T5 Implemented, revisione di B1 registrata in §8.

**Verificato:**
- `lint` (0 errori, i 6 warning di Bklit), `typecheck`, 54 test e `build` passano.
- Build di produzione: URL e argomenti non validi vengono rifiutati passando dall'IPC vero, e non ci sono violazioni CSP.
- In dev il dev server è accettato come mittente fidato.

**Linear:**
- YIN-19: Done.
- YIN-54 (lavoro sulla UI): creata e chiusa in Done.
- YIN-25: In Progress, con un commento di avanzamento.

**Audit del Motion AI Kit:** verdetto "non installare". La nota è in `D:\DEVS\ai-brain\_raw\2026-12-18-motion-ai-kit-audit.md`.

**Non iniziato:**
- YIN-25: keychain (T6), fuses e installer (T4);
- YIN-24 (storage);
- YIN-26 (MCP);
- il contenitore dei campi con label sopra e messaggio d'errore.

## Cosa abbiamo provato che NON ha funzionato

- **Correggere il messaggio di `3e5aae6` con amend e force push.** Il commit era già in `main` attraverso la PR #3. Il force push di `ui/brand-inputs` è stato annullato: tutto è tornato agli SHA originali e il messaggio resta com'è. Una proposta di lezione è in fondo a `ai-brain/INBOX.md`.
- **`node select-check.mjs … | head`.** Lo `head` tronca lo script con EPIPE e lascia la lista del select aperta: le prove successive risultano falsate.
- **`base-select` senza `align-items`.** Il testo del trigger finisce in alto. Corretto con `items-center` in `native-select.tsx`.
- **`getComputedStyle` subito dopo un cambio di stato.** Legge valori a metà della transizione di 150 ms. Aspetta almeno 300 ms.
- **`window.socialith.openExternal('https://…', 'extra')` per provare la tupla.** Il preload scarta gli argomenti in più, quindi l'URL valido è passato e si è aperta una scheda vera nel browser. L'arità si prova solo nei test unitari.
- **`console.error` dentro `createHandler`.** Duplicava il log, perché Electron registra già `Error occurred in handler for …`, causa compresa. Rimosso.
- **Motion AI Kit (`npx motion-ai`).** Le skill vere arrivano live da `mcp.motion.dev`, senza versione fissa né possibilità di revisione: questo viola SECURITY T11. In più scriverebbe `.mcp.json`, `.claude/`, `.codex/` e `.agents/` nel repo open source.

## Problemi incontrati e come li abbiamo risolti

- **Il preload sandboxed non può essere ESM.** Con `"type": "module"`, electron-vite produce `.mjs`. Correzione: `preload.build.rolldownOptions.output.format = 'cjs'` in `electron.vite.config.ts`, che genera `out/preload/index.cjs`.
- **`new URL('app://renderer/x').origin` vale `"null"`.** È così per tutti gli schemi personalizzati. Correzione: `originOf()` in `main/ipc.ts`, che ricompone `protocol//host`.
- **ESLint `preserve-caught-error`.** Correzione: `new Error('Request failed', { cause })`. Electron manda al renderer solo il messaggio, e l'ho verificato.
- **Zod `z.url()` accetta `https:example.com`.** Correzione: `externalUrl` trasforma l'input e restituisce l'URL normalizzato (`url.href`).
- **Verifica della CSP affidabile.** Registra un listener `securitypolicyviolation` via CDP prima di interagire con la pagina. Poi fai un `console.error('csp-probe')` e cercalo nel log di Electron: se compare, il log funziona davvero e l'assenza di violazioni vale come prova.
- **Lightning CSS e `::picker(select)`.** Divide le liste di selettori che contengono pseudo-elementi nuovi, ma non scarta le regole. Dopo il build controlla `out/renderer/assets/*.css`.

## Decisioni prese

| Scelto | Scartato | Perché |
| --- | --- | --- |
| `<select>` personalizzabile (`base-select`, `::picker(select)`) | Select di Radix/shadcn | Nessuna dipendenza, la CSP regge, la tastiera resta nativa. Radix tramite `react-remove-scroll` inietta `<style>`. |
| Controlli compatti con solo `aria-label` | Label visibile sopra | Sono filtri di toolbar, non campi di un form. La domanda resta aperta e va spostata nella prima issue con un form. |
| Lista del select: sfondo `--surface-raised`, hover `color-mix(--text 8%)`, selezionato `--primary-soft` | Sfondo `--surface` | La guida §4 assegna "Menus" a `--surface-raised`. |
| `Input` e `NativeSelect` condividono `controlClass` | Classi duplicate | Gli stati di §8.1 stanno in un posto solo. |
| Motion AI Kit non installato | `npx motion-ai` | Viola T11. Per noi vale poco: lo usiamo solo per dissolvenze di 150 ms. |
| Il messaggio di `3e5aae6` resta | Riscrivere `main` | Il commit è già mergiato. La nota sta in YIN-54. |
| `zod@4.6.7` come dipendenza diretta (approvata) | Validatori scritti a mano | Lo prescrive SECURITY §6, e la stessa versione era già nel lockfile come dipendenza indiretta. |
| Primo canale `openExternal` | Un canale `getInfo`, o aspettare YIN-24 | Chiude T2. Per ora non ha chi lo usa nella UI. |
| Mittente valido = frame principale + origine ammessa | Solo il controllo dell'origine | Esclude i subframe. |
| Nessun tipo `Window.socialith` nel renderer | Dichiararlo subito | Si aggiunge con il primo utilizzo. |

## File toccati

- **In `main` (PR #3):**
  - `apps/desktop/src/renderer/src/components/ui/input.tsx` (nuovo);
  - `components/ui/native-select.tsx` (`base-select`, `controlClass`);
  - `components/layout/topbar.tsx` (ricerca con `Input`);
  - `styles/globals.css` (regole del picker, X di sistema della ricerca nascosta).
- **Branch YIN-25:**
  - `apps/desktop/package.json` e `pnpm-lock.yaml`: `zod`;
  - `electron.vite.config.ts`: preload in CJS;
  - `tsconfig.node.json`: include `src/preload` e `src/shared`;
  - `src/shared/ipc.ts` (nuovo): canali ammessi e tipo dell'API;
  - `src/preload/index.ts` (nuovo);
  - `src/main/ipc.ts` e `ipc.test.ts` (nuovi);
  - `src/main/index.ts`: preload, origini fidate, handler;
  - `src/main/renderer-file.ts`: `RENDERER_ORIGIN`;
  - `docs/SECURITY.md`.
- **Fuori dal repo:**
  - `D:\DEVS\ai-brain\_raw\2026-12-18-motion-ai-kit-audit.md`;
  - una proposta di lezione in `D:\DEVS\ai-brain\INBOX.md`;
  - script CDP nuovi in `D:\DEVS\socialith-os\.tmp\`: `select-check.mjs` e `close.mjs`.
- **Handoff:** `docs/handoff/2026-12-18-threat-model-and-foundation-2.md` e questo file, committati sul branch di YIN-25.

## Dove vogliamo andare

1. **Chiedi all'utente se ha aperto la PR** di `zhouyintong96/yin-25-preload-and-ipc` (base `main`). Prima di proseguire controlla lo stato con `git fetch` e `gh pr list --state all`.
2. **Fuses e installer (T4).**
   - Chiedi l'ok per **electron-builder**: è una dipendenza nuova.
   - Verifica sulla documentazione ufficiale se electron-builder imposta da solo i fuses (`electronFuses`) o se serve `@electron/fuses`, che sarebbe un'altra dipendenza da chiedere.
   - Fuses: niente `RunAsNode`, `NODE_OPTIONS` disabilitato, argomenti `--inspect` disabilitati, integrità dell'asar, `OnlyLoadAppFromAsar`.
   - Criterio di accettazione di YIN-25: un installer Windows che si installa e si avvia.
   - Lavora su un branch da `main`, oppure da quello di YIN-25 se non è ancora mergiato.
3. **Keychain (T6).**
   - `safeStorage` di Electron non richiede dipendenze.
   - Decidi con l'utente dove tenere i blob cifrati (un file in `userData`), oppure se usare voci vere del keychain di sistema, che richiederebbero una dipendenza nativa.
   - Il canale IPC dev'essere in sola scrittura: un segreto non torna mai al renderer.
   - Oggi non c'è ancora chi lo usa. Chiedi se farlo adesso o insieme al primo account o provider (YIN-32 / YIN-16).
4. **YIN-24, storage SQLite/Drizzle**, con `docs/DATABASE.md`. Le dipendenze vanno chieste.
   - Da verificare, senza darlo per certo: Electron 45 include il modulo `node:sqlite`, che eviterebbe `better-sqlite3` e la sua ricompilazione nativa. Controlla se Drizzle lo supporta.
5. **Quando nasce la prima issue con un form**, spostaci la domanda sulla label visibile e il contenitore con label ed errore.

## Da sapere prima di toccare qualcosa

- **Lavora solo in `D:\DEVS\socialith-os-sha1`.** La shell torna sempre in `D:\DEVS\socialith-os`, il vecchio repo SHA-256: usa percorsi assoluti o `git -C`. Il vecchio repo ospita solo `.tmp/` con gli script CDP.
- **L'utente mergia le PR da solo, anche in fretta.** Prima di qualsiasi rebase, amend o force push esegui `git fetch`, `git ls-remote` e `gh pr list --state all`. Non fidarti dei ref `origin/*` locali né degli handoff.
- **App di produzione:** `pnpm build` dalla root, poi da `apps/desktop` lancia `ELECTRON_ENABLE_LOGGING=1 pnpm exec electron . --remote-debugging-port=9222` in background.
- **Dev:** `pnpm exec electron-vite dev --remoteDebuggingPort 9222`.
- **Chiusura dell'app:** sempre con `node D:/DEVS/socialith-os/.tmp/close.mjs` (CDP `Browser.close`). Mai uccidere `electron.exe`, perché anche Orca è un'app Electron.
- **Nei test via CDP** non chiamare mai `window.socialith.openExternal` con un URL https valido: apre il browser vero.
- **L'app ricorda tema e lingua in `localStorage`.**
- **CSP:** dopo ogni modifica alla UI cerca `violates` nel log e registra il listener `securitypolicyviolation`.
- **Regole dell'utente:** commit e push solo su richiesta, le PR le apre l'utente, le dipendenze nuove vanno chieste prima.
- **Linear collega i branch che contengono l'identificativo** (es. `yin-25`). In caso contrario metti l'identificativo nel titolo della PR.
- **Gli handoff -2 e -3 sono committati sul branch `zhouyintong96/yin-25-preload-and-ipc`**, sopra il commit del preload. Arrivano in `main` con la PR di YIN-25.
