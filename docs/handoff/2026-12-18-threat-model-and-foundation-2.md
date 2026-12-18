---
type: handoff
date: 2026-12-18
status: in corso
seq: 2
prev: docs/handoff/2026-12-18-threat-model-and-foundation.md
tags: [socialithos, yin-19, yin-25, secure-shell, csp, motion, bklit, charts, inputs, brand]
---

# Handoff: secure shell, grafici Bklit + Motion, poi input brandizzati

## Obiettivo

SocialithOS è un'app desktop open source e local-first per gestire account social (Instagram per primo), con AI portata dall'utente e approvazione umana obbligatoria. Siamo nella milestone "02 Local-first Foundation". Servono una shell Electron sicura (YIN-25) e una UI che segua la brand guide, perché è il prodotto che l'owner userà ogni giorno. Il prossimo pezzo: input e select con la grafica del brand, non quelli di default dell'HTML.

## A che punto siamo

**Tre branch pubblicati, impilati, nel clone `D:\DEVS\socialith-os-sha1`.** Le PR non sono ancora aperte; le apre l'utente, in quest'ordine:

1. `zhouyintong96/yin-19-design-domain-model-and-threat-model` (`32135b5`, da `main`): `ARCHITECTURE.md` e `SECURITY.md` approvati dall'utente, link in AGENTS.md sistemati, import `@AGENTS.md` in CLAUDE.md sistemato.
2. `zhouyintong96/yin-25-build-secure-desktop-shell` (`fa14e4a`, sopra YIN-19): permessi negati per default (sia le richieste sia i controlli), CSP di produzione senza `'unsafe-inline'`, renderer servito da `app://renderer` al posto di `file://`. T1 e T3 sono Implemented in SECURITY.md.
3. `ui/motion-and-bklit-charts` (`3e5aae6`, sopra YIN-25): il grafico Overview passa da Recharts a Bklit UI; Motion fa le dissolvenze del passaggio grafico↔tabella e del cambio modulo. Recharts è rimosso.

**Verificato, sulla build di produzione via CDP:**
- `pnpm lint` (0 errori, 6 warning nel codice Bklit), `typecheck`, `test` (35) e `build` passano.
- Nessuna violazione CSP dopo hover, tooltip, tabella, cambio modulo, tema chiaro/scuro e IT/EN.
- La griglia è allineata alle etichette dell'asse.
- Nessun overflow orizzontale a 320, 360 e 1440 px.
- `prefers-reduced-motion` funziona, con il confronto senza emulazione.

**Linear:**
- YIN-19 è in Backlog: va in Done dopo il merge.
- YIN-25 è in Backlog: l'utente non ha deciso se spostarla in In Progress. Mancano keychain, preload e IPC con Zod, fuses e installer.
- Nessuna issue copre il lavoro su UI e grafici.

**Non iniziato:** input brandizzati, audit del Motion AI Kit, YIN-24 (storage), YIN-26 (MCP).

## Cosa abbiamo provato che NON ha funzionato

- **CSP stretta anche in dev:** il dev server di Vite inietta il CSS come `<style>`, quindi la pagina resta senza stili e col font Times. Risolto con un plugin solo per dev (`apply: 'serve'`) in `electron.vite.config.ts`.
- **`supportFetchAPI` sul protocollo `app://`:** serviva solo alle sonde CDP. L'ho tolto, e l'app carica tutto lo stesso.
- **`pnpm dlx shadcn add @bklit/...` così com'è:** `tsconfig.json` contiene solo `references`, quindi la CLI ignora l'alias `@`. Mette i file in `apps/desktop/src/components` e crea un `src/lib/utils.ts` nuovo. Li ho spostati a mano in `src/renderer/src/components/` e ho cancellato il `utils.ts` duplicato.
- **CSS iniettato dalla CLI:** circa 40 variabili `--chart-*` in oklch più un blocco `.dark`, mentre il tema si attiva con `data-theme`. Ho ripristinato `globals.css` e mappato solo le variabili usate sui token del brand.
- **`ComposedChart` per avere i domini Y fissi:** si porta dietro candlestick, scatter, area e profit-loss. Scartato in favore di una patch di 3 righe su `LineChart`.
- **`yAxisId` personalizzati (`reach`, `engagement`):** `Grid` legge l'asse `"left"`, quindi la griglia ripiegava su una scala 0–100 e non si allineava. Si usano `left` e `right`.
- **8 etichette X fisse:** a 360 px si sovrappongono. Si usa `numTicks={{ base: 3, sm: 8 }}`.
- **Date pill di Bklit e `hoverEffect` di default:** le date sono fisse in `en-US` e l'etichetta sotto il cursore sbiadisce. Ora pill spenta, etichette localizzate passate con `labels` e `hoverEffect="none"`.
- **`@number-flow/react`:** il registry lo dichiara, ma nessun componente installato lo importa. Non installato.
- **`.tmp/hover.mjs`:** seleziona `.recharts-surface`, che non esiste più. Usare `.tmp/ui-check.mjs`.
- **Toggle grafico↔tabella:** una volta, dopo 400 ms, la tabella non risultava ancora mostrata. In due tracciamenti successivi è passata a circa 200 ms. Non riprodotto.

## Problemi incontrati e come li abbiamo risolti

- **Le sostituzioni di stringhe via node falliscono su alcuni file** (`main.tsx`, `app.tsx`, `AGENTS.md`). Causa: hanno fine riga CRLF. Correzione: usare il tool Edit, che li gestisce.
- **La shell torna sempre in `D:\DEVS\socialith-os`**, il vecchio repo SHA-256. Correzione: percorsi assoluti verso `socialith-os-sha1`, oppure `git -C`.
- **Il lint fallisce sul codice Bklit copiato** (`react-hooks/refs`, `no-useless-assignment`, variabili `_`). Correzione: override in `eslint.config.js` limitato a `components/charts/**`.
- **Nel commit YIN-19 doveva entrare il SECURITY.md approvato, non quello aggiornato.** Correzione: blob salvato con `git hash-object -w`, poi `git update-index --cacheinfo`. Fatto.

## Decisioni prese

| Scelto | Scartato | Perché |
| --- | --- | --- |
| Motion per effetti e transizioni, Bklit UI per i grafici | Recharts | Scelta dell'utente. Bklit è costruito su Motion, quindi c'è un solo motore di animazione. |
| Patch al codice copiato: `shape: "square"` sui marker, `yDomains` su `LineChart` | Due serie a cerchio; `ComposedChart` | La brand guide §4.2 vuole quadrati per la serie 2; `ComposedChart` porta troppo codice. |
| Animazioni Bklit tenute: reveal 1100 ms, tween dell'asse 500 ms | I tempi del brand §7, 120–240 ms | Animazione una tantum, è il carattere di Bklit. È segnalata come decisione. |
| `MotionConfig reducedMotion="user"`; niente `popLayout` né `AnimateView` | `nonce` nella CSP | Quei due iniettano `<style>`, che la CSP blocca. Con reduced motion le dissolvenze di opacità restano. |
| Override ESLint solo su `components/charts/**` | Correggere il codice upstream | Patch locali piccole e riconoscibili. |
| Plugin CSP solo per dev; `index.html` contiene la policy di produzione | Header CSP dal protocol handler | Una sola fonte di verità; `csp.test.ts` fallisce se `'unsafe-inline'` torna. |
| Protocollo `app://renderer`, più permission *check* handler oltre al request handler | `file://`, solo request handler | Origine reale; anche i controlli dei permessi sono negati per default. |
| Branch impilati 19 → 25 → UI | Branch da `main` | SECURITY.md esiste solo da YIN-19 in poi. |
| `<select>` nativi (decisione dello scaffold) | Menu Radix | **Superata:** l'utente vuole input con la grafica del brand, non quella di default. Vedi sotto. |

## File toccati

- **YIN-19:** `AGENTS.md` (tabella documentazione), `CLAUDE.md` (import), `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/handoff/2026-12-18-threat-model-and-foundation.md`.
- **YIN-25:**
  - `apps/desktop/src/main/index.ts`: permessi negati, protocollo `app://`.
  - `src/main/renderer-file.ts` e il suo test: protezione dal path traversal.
  - `src/renderer/index.html`: CSP stretta.
  - `src/renderer/csp.test.ts`: test di guardia della CSP.
  - `electron.vite.config.ts`: deroga CSP solo per dev.
  - `docs/SECURITY.md`: T1 e T3 Implemented.
- **UI:**
  - `src/renderer/src/components/charts/**`: 102 file Bklit, con `LICENSE` MIT; patch in `series-point-marker.tsx`, `series-markers.tsx` e `line-chart.tsx`, segnate `SocialithOS patch`.
  - `components/shimmering-text.tsx`.
  - `features/overview/performance-chart.tsx`.
  - `lib/motion.ts`: la dissolvenza `fade` del brand.
  - `main.tsx` (`MotionConfig`) e `app.tsx` (dissolvenza al cambio modulo).
  - `styles/globals.css`: variabili di Bklit mappate sul brand.
  - `eslint.config.js`, `components.json` (registry `@bklit`), `package.json` e `pnpm-lock.yaml`.
  - `AGENTS.md` (Stack) e `README.md` (crediti).
- **Fuori dal repo:**
  - memorie `project-live-repo-sha1.md` e `project-ui-motion-bklit.md`;
  - nota wiki `D:\DEVS\ai-brain\_raw\2026-12-18-motion-bklit-electron-csp.md`;
  - script CDP in `D:\DEVS\socialith-os\.tmp\` (`cdp.mjs`, `console.mjs`, `ui-check.mjs`, `reduced.mjs`, `normal.mjs`).

## Dove vogliamo andare

1. **Rifai input e select con la grafica del brand, non quella di default dell'HTML.**
   - **Dove sono oggi:**
     - `components/ui/native-select.tsx`, usato per il cambio workspace in `layout/sidebar.tsx:53` e per il periodo in `features/overview/overview-page.tsx:43`;
     - l'`<input>` di ricerca in `layout/topbar.tsx:29`.
   - **Il problema:** la lista che si apre dal `<select>` è quella del sistema operativo.
   - **Specifiche nella brand guide §8 e §8.1:**
     - 40px di altezza, raggio 6px, label persistente sopra, bordo funzionale, errori espliciti;
     - focus: bordo `--primary` più anello;
     - errore: bordo `--danger`, `aria-invalid`, messaggio sotto con icona;
     - disabled: sfondo `--surface-raised` e testo attenuato;
     - selezionato: `--primary-soft`.
   - **Strada consigliata, da verificare:** il `<select>` personalizzabile, con `appearance: base-select` e `::picker(select)`. Electron 45 usa Chromium 156 (`process.versions.chrome`), e il supporto c'è da Chromium 135. Così le opzioni, il segno di spunta e la lista si stilizzano con i token, senza dipendenze nuove e senza problemi di CSP. Va mantenuta la navigazione da tastiera nativa.
   - **Alternativa:** il Select di shadcn, basato su Radix. Però è una **dipendenza nuova, da chiedere prima**, e va verificata la CSP: `react-remove-scroll` (che Radix usa nei layer modali) inietta `<style>` tramite `react-style-singleton`, e la CSP stretta lo bloccherebbe.
   - **Da chiedere all'utente:** la "label persistente sopra" vale anche per i controlli compatti (cambio workspace, filtro periodo), che oggi hanno solo `aria-label`?
   - Lavora su un nuovo branch sopra `ui/motion-and-bklit-charts`, per esempio `ui/brand-inputs`.
   - **Verifica sulla build di produzione:**
     - nessun `violates` o `Refused` nel log Electron;
     - tastiera: frecce, Invio, Esc e Tab;
     - tema chiaro e scuro, IT/EN, 360 e 1440 px;
     - stati focus, hover, disabled.
2. **Chiedi all'utente le decisioni ancora aperte:**
   - apriamo un'issue Linear per il lavoro sulla UI?
   - audit del Motion AI Kit (`motion-ai` su npm, MIT; scrive nella configurazione degli agenti e aggiunge server MCP ospitati) prima di installarlo? Solo la parte gratuita;
   - correggere il messaggio del commit `3e5aae6` ("Popover layout" va letto come `AnimatePresence mode="popLayout"`)? Servono un amend e un force push sul branch, quindi solo con il suo ok;
   - spostiamo YIN-25 in In Progress?
3. **Continua YIN-25:** preload e IPC secondo SECURITY §6 (Zod è una dipendenza nuova: chiedi), poi fuses e installer con electron-builder (anche questa dipendenza nuova: chiedi).
4. **YIN-24:** storage SQLite/Drizzle, con `docs/DATABASE.md`. Dipendenze nuove: chiedi.

## Da sapere prima di toccare qualcosa

- **Lavora solo in `D:\DEVS\socialith-os-sha1`.** `D:\DEVS\socialith-os` è il repo SHA-256 obsoleto: niente push o fetch lì. Ospita solo `.tmp/` con gli script CDP.
- **App di produzione:**
  - avvio: `pnpm build` dalla root, poi da `apps/desktop` `ELECTRON_ENABLE_LOGGING=1 pnpm exec electron . --remote-debugging-port=9222`, in background;
  - dev: `pnpm exec electron-vite dev --remoteDebuggingPort 9222`;
  - chiusura: **sempre con CDP `Browser.close`**, mai uccidendo `electron.exe`, perché anche Orca è un'app Electron.
- **L'app ricorda tema e lingua in `localStorage`:** gli screenshot possono partire in IT o in tema chiaro.
- **CSP:** qualsiasi libreria che inietta `<style>` o `setAttribute('style')` si rompe in silenzio, lasciando solo un errore in console. Dopo ogni modifica alla UI cerca `violates` nel log.
- **`shadcn add` su un componente Bklit già installato** sovrascrive le patch `SocialithOS patch` e mette i file nella cartella sbagliata. Controlla sempre `git status` subito dopo.
- **Commit e push solo su richiesta.** Le PR le apre l'utente: non usare `gh pr create`. Dipendenze nuove e cambi di architettura vanno chiesti prima.
- **I tre diagrammi Mermaid** di ARCHITECTURE.md non sono mai stati renderizzati: controllali quando c'è la PR di YIN-19.
- **Questo handoff non è committato:** è nel working tree del branch `ui/motion-and-bklit-charts`.
