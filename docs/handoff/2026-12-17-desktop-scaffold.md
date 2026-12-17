---
type: handoff
date: 2026-12-17
status: pronto per review
seq: 1
prev: nessuno
tags: [socialithos, scaffold, electron, design-system, yin-23]
---

# Handoff: scaffold desktop di SocialithOS

## Obiettivo

SocialithOS è un'app desktop open source e local-first per gestire account social, a partire da Instagram. L'AI la porta l'utente, le funzioni sono esposte via MCP e ogni azione pubblica richiede approvazione umana.

Questa fase appartiene alla milestone "02 Local-first Foundation". Serve una base eseguibile e fedele al brand (`docs/design/brand-guidelines.md` v0.3, sample 06) su cui costruire storage, sicurezza e AI. Il lavoro chiude YIN-23 (monorepo + CI) e prepara YIN-24 e YIN-25.

## A che punto siamo

**Funziona, verificato:**
- Monorepo pnpm 12.29 + Turborepo.
- `apps/desktop` con Electron 45, electron-vite 6, React 19, TypeScript 6.0.3, Tailwind 4.3 e Recharts 3.
- Shell:
  - sidebar di 240px, che sotto i 1200px diventa una barra di sole icone;
  - topbar;
  - tema dark di default e light, interfaccia EN/IT.
- Overview con dati sintetici: KPI, grafico con vista tabella, AI action center, tabella dei contenuti in arrivo.
- Gli altri moduli mostrano un empty state.
- Test di contrasto WCAG sui token. Ho verificato che fallisce se si rompe un token.
- Dalla root passano `pnpm lint`, `typecheck`, `test` e `build`; passa anche `pnpm install --frozen-lockfile`.
- Build di produzione su `file://`:
  - nessun errore CSP;
  - `process` e `require` non sono raggiungibili dal renderer;
  - nessun overflow orizzontale da 320 a 1440px.
- `README.md` scritto. In `AGENTS.md` ho corretto il percorso di `brand-guidelines.md`.

**Non ancora iniziato:**
- CI e installer (electron-builder).
- Preload/IPC, keychain, database.
- Menu mobile a scomparsa, ricerca funzionante, router.

**Nulla è committato.** Siamo su `main`, senza branch.

## Cosa abbiamo provato che NON ha funzionato

- **`allowBuilds: { electron: true }` in `pnpm-workspace.yaml`**: inutile. Electron 45 non ha uno script di postinstall e scarica il binario al primo `require('electron')`. L'ho rimosso.
- **`npx electron-vite ...` dentro `apps/desktop`**: dà MODULE_NOT_FOUND perché risolve un path sbagliato. Usare `pnpm exec electron-vite`.
- **`electron-vite preview --remoteDebuggingPort`**: `preview` non accetta l'opzione, solo `dev` la supporta. Per la build: `pnpm exec electron . --remote-debugging-port=9222` da `apps/desktop`.
- **`will-navigate` con `preventDefault()` sempre attivo**: bloccava anche `location.reload()`, quindi anche il full-reload di Vite (verificato con un probe). Ora blocca solo quando l'URL è diverso da `webContents.getURL()`. Non confrontare le origin: con `file://` valgono tutte `"null"`.
- **Classi Tailwind costruite a runtime** (`` `bg-${token}/8` ``): Tailwind non le genera. Le classi devono essere scritte per intero.
- **TypeScript 7.1.2**: typescript-eslint 8.76 richiede una versione `<6.1`, quindi ho usato TS 6.0.3.
- **`mcp__rea__capture_web_screenshot`**: restituisce un JSON enorme e non può cliccare. L'ho sostituito con script CDP in `.tmp/`.

## Problemi incontrati e come li abbiamo risolti

- **`text-kpi` (dimensione) e `text-text` (colore) si annullavano a vicenda** in `cn()`. Causa: tailwind-merge non conosce la scala tipografica del brand. Correzione: `extendTailwindMerge` con i theme `text` e `radius` in `lib/utils.ts`.
- **Il font Geist non veniva applicato.** Fontsource registra il nome `'Geist Variable'`, mentre i token usano `Geist`. Correzione: `@font-face` dichiarate in `globals.css` con url `'@fontsource-variable/...'`, che Vite risolve. Solo il subset latin.
- **Alcuni token hanno lo stesso nome dei namespace di Tailwind** (`--radius-*`, `--font-sans`, `--font-mono`, `--shadow-overlay`).
  - I radius sono dichiarati in un `@theme` normale; a runtime vince il valore di `tokens.css`, che non è in un layer.
  - Per l'ombra si usa `shadow-(--shadow-overlay)`.
- **Le card uscivano dalla larghezza sotto i 360px**, perché gli elementi della grid hanno `min-width: auto`. Correzione: `grid-cols-1`, cioè `minmax(0,1fr)`.
- **Il focus ring della nav era tagliato** dalla `ul` con `overflow-y-auto`. Correzione: `-m-1 p-1` sulla `ul`.
- **Il suggerimento della scorciatoia (`<kbd>`) era in monospace** per il default del browser. Correzione: `font-sans`.

## Decisioni prese

| Scelto | Scartato | Perché |
| --- | --- | --- |
| Electron | Tauri (YIN-18 ancora aperta) | È la baseline di AGENTS.md. Il renderer è Vite+React puro, quindi un cambio tocca solo `src/main`. Scelto dall'utente. |
| Scope: shell + Overview | Solo shell; shell + CI | Scelto dall'utente; la CI va nel prossimo passo. |
| Niente `packages/*`, UI in `apps/desktop` | `packages/ui` subito | AGENTS.md: i pacchetti si creano solo quando servono. |
| `<select>` nativi | Menu Radix | Zero dipendenze e già accessibili. |
| `useState` per il modulo attivo | Router | Per ora non servono deep link né cronologia. |
| Dizionari TypeScript con `Messages = typeof en` | i18next | Il typecheck garantisce la parità delle chiavi senza aggiungere librerie. |
| Recharts | Grafico SVG fatto a mano | Approvato dall'utente; servirà anche per la dashboard Analytics. |
| Due assi, come da brand guide §4.2/§10 | Un solo asse (regola della skill dataviz) | La brand guide è la fonte visiva. **Decisione aperta**: in dark i colori `#A78BFA`/`#49D6A5` falliscono la "lightness band" del validatore; CVD e contrasto passano. |
| Dati sintetici coerenti (scala 0–40K) | La scala 0–6K del sample | Le settimane sommano ai 128.4K del KPI e la media fa 4.82%. |
| Date del calendario 2026 ("Sat, Dec 19") | Le date del sample ("Fri") | Le date vengono formattate da date reali. |
| ESLint config in `apps/desktop` | ESLint config in root | Con pnpm isolato, dalla root i plugin non si risolvono. |
| Nessun preload | Preload vuoto | electron-vite lo considera opzionale; arriverà con YIN-25. |
| README in inglese | README in italiano | AGENTS.md vuole la documentazione in inglese. |

## File toccati

**Root**
- `package.json`: workspace, `packageManager` pnpm@12.29.0, script verso turbo.
- `pnpm-workspace.yaml`: `apps/*`, `packages/*` e le voci `minimumReleaseAgeExclude` scritte da pnpm (da decidere).
- `turbo.json`, `tsconfig.base.json`, `.gitignore`: nuovi file.
- `pnpm-lock.yaml`: lockfile generato.
- `AGENTS.md`: corretto il link a `docs/design/brand-guidelines.md`.
- `README.md`: nuovo, centrato sulle potenzialità del progetto.

**docs**
- `docs/design/logo/`: kit logo copiato dai Download.
- `docs/images/overview-dark.png`: screenshot reale dell'app.

**apps/desktop: configurazione**
- `package.json`, `electron.vite.config.ts`, `tsconfig*.json`, `eslint.config.js`, `components.json` (shadcn).
- `resources/icon.png`.

**apps/desktop: codice**
- `src/main/index.ts`: finestra sicura, blocco di navigazione e popup.
- `src/renderer/index.html`: CSP e `data-theme="dark"`.
- Stili:
  - `src/renderer/src/styles/tokens.css`: copia letterale del §12.1;
  - `src/renderer/src/styles/globals.css`: tema Tailwind, font, base;
  - `src/renderer/src/styles/tokens.contrast.test.ts`: test di contrasto.
- Logo, UI e layout:
  - `src/renderer/src/components/brand/logo.tsx`: path SVG generati dal kit;
  - `src/renderer/src/components/ui/`: `button`, `badge`, `card`, `native-select`;
  - `src/renderer/src/components/layout/`: `sidebar`, `topbar`;
  - `src/renderer/src/components/patterns/empty-state.tsx`.
- Overview: `src/renderer/src/features/overview/overview-page.tsx` e `performance-chart.tsx`.
- App e stato:
  - `src/renderer/src/app.tsx`, `main.tsx`, `modules.ts`, `sample-data.ts`;
  - `src/renderer/src/i18n/` (`en`, `it`, `index`);
  - `src/renderer/src/hooks/use-theme.ts`;
  - `src/renderer/src/lib/utils.ts`.

## Dove vogliamo andare

1. **Decidi con l'utente l'esclusione dalla release-age** in `pnpm-workspace.yaml`.
   - Pacchetti coinvolti: electron@45.8.1, lucide-react@1.94.0, turbo@2.11.17, tutti pubblicati il 2026-12-17.
   - L'esclusione aggira un controllo di sicurezza.
   - Alternativa: fissare le versioni precedenti e rimuovere l'esclusione.
2. **Crea il branch `zhouyintong96/yin-23-initialize-monorepo-and-ci` e committa**, ma solo quando l'utente lo chiede esplicitamente.
3. **Aggiungi GitHub Actions** con una matrix `windows-latest` e `macos-latest`: `pnpm install --frozen-lockfile`, lint, typecheck, test, build.
   - Così si chiude l'acceptance di YIN-23 ("green CI on clean checkout").
   - Proponi il cambio di stato su Linear, senza farlo da solo.
4. **Poi YIN-24 e YIN-25.**
   - YIN-24: storage locale dei workspace con SQLite/Drizzle.
   - YIN-25: preload e IPC validati, keychain, installer.
   - Ogni nuova dipendenza va approvata prima.

## Da sapere prima di toccare qualcosa

- **Strumenti**
  - pnpm 12.29.0 è installato globalmente; su Node 26 corepack non c'è.
  - Usa `pnpm exec ...`, mai `npx`.
  - Dopo un clone pulito, il primo `pnpm dev` scarica il binario di Electron.
- **Token e classi**
  - `tokens.css` è una copia letterale del §12.1: si aggiorna prima la guida.
  - Il test di contrasto fallisce se una coppia scende sotto la soglia.
  - Le classi Tailwind vanno scritte per intero, mai costruite a runtime.
- **Test visivo**
  1. Avvia l'app:
     - dev: `pnpm exec electron-vite dev --remoteDebuggingPort 9222`;
     - build: `pnpm build`, poi `pnpm exec electron . --remote-debugging-port=9222`, entrambi da `apps/desktop`.
  2. Lancia `node .tmp/cdp.mjs "<js>" out.png [width height]`.
  - `.tmp/console.mjs` ricarica la pagina e riporta errori e violazioni CSP.
  - `.tmp/` è in gitignore: rigenerabile.
- **Git e regole**
  - `brand-guidelines.md` in root risulta cancellato: è uno spostamento voluto dall'utente in `docs/design/`. Non ripristinarlo.
  - Commit e push solo su richiesta.
  - Nuove dipendenze e cambi di architettura vanno chiesti prima (AGENTS.md e CORE.md).
  - Rispondi all'utente in italiano; codice, commit e documentazione in inglese.
- **Aperti noti**
  - In AGENTS.md la tabella "Documentation routing" ha link rotti, e mancano i documenti che cita (PRD, ARCHITECTURE, DESIGN_SYSTEM, ...).
  - La ricerca e le notifiche nella topbar sono solo visive.
