# Licensing and dependency audit

- **Issue:** YIN-40. Input: [COMPETITOR_BENCHMARK.md](COMPETITOR_BENCHMARK.md) section 5.
- **Audited:** 2026-12-20, lockfile at commit `7c2a621` plus this change, pnpm 12.29.0, Windows install.

## 1. Decision (approved 2026-12-20)

- **Project license: AGPL-3.0-only.** The full text is in [LICENSE](../LICENSE). The `license` field of every `package.json` says `AGPL-3.0-only`.
- **Why.** The roadmap includes a hosted edition and a paid pilot. The AGPL requires anyone who offers a modified SocialithOS over a network to publish their source, so a third party cannot run a closed hosted copy. The main competing schedulers (Postiz, Mixpost and others) also use the AGPL.
  - Rejected: Apache-2.0 and MIT. They maximize adoption, but they leave closed hosted copies allowed.
- **Contribution policy: a Contributor License Agreement in the repository.** See [CONTRIBUTING.md](../CONTRIBUTING.md). Contributors grant the owner the right to relicense their work, so the owner can still offer other terms, including for the hosted edition. A contributor accepts it by ticking the box in the pull request template. No external service is used.
  - Rejected: the DCO, which does not grant the right to relicense.
  - The owner can relicense only code that the owner wrote or that came in under the CLA. Third-party AGPL code would stay AGPL in every edition.

## 2. What ships

`electron-builder` packs only the `dependencies` of `apps/desktop` into `app.asar`. Vite bundles the renderer libraries, which are `devDependencies`, into `out/renderer`. So the shipped set is wider than `pnpm licenses list --prod`.

| Component | How it ships | License |
| --- | --- | --- |
| `@modelcontextprotocol/server`, `@modelcontextprotocol/core`, `@opentelemetry/api` | `app.asar` (main) | Apache-2.0 |
| `drizzle-orm`, `playwright`, `playwright-core` | `app.asar` (main) | Apache-2.0 |
| `zod`, `animejs` | `app.asar` and renderer bundle | MIT |
| `node-pty` 1.1.0 with its prebuilt binaries, and `node-addon-api` | `app.asar.unpacked` (main, ADR 0005) | MIT. The prebuilds include winpty (MIT, copyright Ryan Prichard) and `conpty.dll` with `OpenConsole.exe` from Microsoft Terminal (MIT). The package ships no license file for the last two, so the notices file must add Microsoft Terminal's MIT notice |
| `@xterm/xterm`, `@xterm/addon-fit` | renderer bundle | MIT |
| `react`, `react-dom`, `scheduler` | renderer bundle | MIT |
| `motion`, `framer-motion`, `motion-dom`, `motion-utils` | renderer bundle | MIT |
| `d3-array`, `d3-scale`, `d3-shape` and their d3 dependencies, `internmap` | renderer bundle | ISC |
| `lucide-react` | renderer bundle | ISC |
| `class-variance-authority` | renderer bundle | Apache-2.0 |
| `clsx`, `tailwind-merge`, `tailwindcss` (generated CSS) | renderer bundle | MIT |
| Geist and Geist Mono (`@fontsource-variable/*`) | font files in the renderer bundle | OFL-1.1 |
| Bklit UI charts, copied into `src/renderer/src/components/charts/` | source in the repository | MIT, copyright 2026 uixmat, `LICENSE` in that folder |
| shadcn/ui components in `src/renderer/src/components/ui/` | source in the repository | MIT |
| `instagram-agent-skill`, vendored under `skills/` | `skills/` in the package, and TypeScript ports | MIT, see [SKILL_SPEC.md](SKILL_SPEC.md) sections 5 and 6 |
| Electron 45.8.1, with Chromium and Node.js | the application binary | MIT for Electron. Chromium's licenses are listed in `LICENSES.chromium.html` |

All of these are compatible with AGPL-3.0. Apache-2.0 code may be combined into a GPLv3 or AGPLv3 work. OFL fonts and Electron ship alongside the program, not as a derived work of it.

## 3. Build tools only

These licenses appear only in tools that never ship (checked with `pnpm list --depth Infinity` from the section 2 packages: their dependency trees contain only section 2 packages, plus the `electron` npm package's download helpers, such as `graceful-fs`, which fetch the Electron binary at install time and are not packaged): the bundler, linters, type checkers, test runners and `electron-builder`. No action is needed.

| License | Packages |
| --- | --- |
| MPL-2.0 | `lightningcss` (Tailwind's CSS compiler) |
| CC-BY-4.0 | `caniuse-lite` (browser support data) |
| Python-2.0 | `argparse` |
| BSD-2-Clause, BSD-3-Clause, BlueOak-1.0.0, 0BSD, WTFPL and dual WTFPL options, `MIT OR CC0-1.0` | utilities of the build and packaging toolchain, for example `espree`, `source-map`, `minimatch`, `tar`, `tslib` and `sanitize-filename` |

## 4. Obligations before release

YIN-41 (release packaging) owns these. The audit lists them so that none is lost.

1. **Third-party notices file.** The bundler strips license comments, so the installer must include a notices file. It covers every package in section 2, the Bklit and shadcn/ui MIT notices and `instagram-agent-skill`. SKILL_SPEC section 6 already requires `instagram-agent-skill` in it.
2. **OFL text.** The Geist fonts must ship with the OFL-1.1 text.
3. **Electron notices.** Check that the installer keeps Electron's `LICENSE` and `LICENSES.chromium.html`. This was not verified here, because no installer was built for this audit.
4. **Source for AGPL users.** Each release must link to the corresponding source, for example the tagged commit on GitHub.

## 5. SBOM

`pnpm sbom` is built into pnpm, so no dependency was added. Generate it with:

```sh
pnpm run sbom
```

It writes a CycloneDX 1.7 SBOM of `@socialith/desktop` to `.tmp/sbom.cdx.json`. The file is not committed, because it changes with every lockfile update. The release should attach it.

- It includes `devDependencies`, because the renderer libraries are `devDependencies`. So it also lists the build tools of section 3.
- `--lockfile-only` omits licenses. The script reads the installed packages, so run `pnpm install` first.
- On 2026-12-20 it listed 475 components, and every one had a license.

| License | Components |
| --- | --- |
| MIT | 353 |
| ISC | 49 |
| Apache-2.0 | 30 |
| BlueOak-1.0.0 | 11 |
| BSD-3-Clause | 11 |
| BSD-2-Clause | 10 |
| OFL-1.1 | 2 |
| MPL-2.0 | 2 |
| Other (CC-BY-4.0, Python-2.0, 0BSD, WTFPL and dual licenses) | 7 |

## 6. Rules for new dependencies and copied code

- **Allowed without discussion:** MIT, ISC, BSD-2-Clause, BSD-3-Clause, 0BSD, Apache-2.0, BlueOak-1.0.0, Unlicense, CC0-1.0. OFL-1.1 for fonts.
- **Build tools only:** MPL-2.0 and CC-BY-4.0.
- **Ask first:** GPL, LGPL, AGPL, any license not listed here, a missing license, or any NOTICE with extra demands.
- **Copied code** keeps its copyright and license notice in the file or its folder, and is added to the notices file.
- **AGPL competitors.** [COMPETITOR_BENCHMARK.md](COMPETITOR_BENCHMARK.md) section 5, rule 1 is revisited: AGPL code is now license-compatible. It still needs approval, because the owner could not relicense it under the CLA, which would tie the hosted edition to the AGPL for that code.
- Adding any dependency still needs approval ([AGENTS.md](../AGENTS.md), "Ask first").
