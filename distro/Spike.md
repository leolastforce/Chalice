# Chalice distro

Chalice as a set of Pi extensions instead of a Pi fork. Stock `@earendil-works/pi-coding-agent` runs
the agent; everything Chalice-specific lives in `Chalice/*` and loads through the normal extension and
package mechanisms. Same deal as lazyvim: the upstream does the work, the distro is a curated layer on
top of it and nothing is renamed or patched.

Pi keeps its own config directory (`~/.pi/agent`). A distro that depends on Pi cannot claim `.chalice`
without an upstream hook, so we use Pi's paths everywhere. Chalice-only settings live in Pi's

## Done: packaging

`Chalice/` is 17 npm packages: 11 `@leolastforce/chalice-*` at one shared version, `Chalice/Shared` as a
code library (`@leolastforce/chalice-shared`, no `pi` manifest), and the six vendored forks renamed under
the same scope with their upstream names kept (`@leolastforce/pi-subagents`,
`@leolastforce/pi-hashline-edit-pro`, ...). Each module declares its own `pi.extensions`, assets and runtime
`dependencies`; Pi host packages are `peerDependencies` with `optional: true`, which Pi never installs.
Loading a module by directory honours its manifest, so both `pi -e ./Chalice/StatusLine` and
`pi install ./Chalice/StatusLine` work on their own.

`npm run check:chalice-packages` guards the set: manifest paths must exist, a module that imports
`chalice-shared` must declare it, and every `chalice-*` must share one version.

## Left to do

1. **Installer CLI.** `pi install` takes one source, so a meta package is the wrong answer (its bundled copies
   can be neither removed nor updated individually). Ship `@leolastforce/chalice` with a `bin` that spawns
   `pi install npm:@leolastforce/chalice-<module>` per module: `chalice install [module…]`, `chalice list`.
2. **Publish rehearsal.** `npm pack` each package and install those tarballs into a clean `HOME`. It is the
   only test of dependency ownership: it proves nothing depends on workspace hoisting. Known risks:
   SubAgents resolving the Pi package root for spawned children (`resolveInstalledPiPackageRoot`) and the
   native dependencies (`@lancedb/lancedb`, `@anthropic-ai/sandbox-runtime`, `tree-sitter-wasms`).
3. **Type coverage.** `distro/tsconfig.json` checks 5 of the 17 packages plus `Shared` against Pi 1.7's real
   `.d.ts`. Including all of `Chalice/**` reports ~374 errors, but 342 are extensionless relative imports in
   HashlineEditing under Node16 resolution; the real drift is ~30 (SubAgents `EntryRenderOptions` and readonly
   arrays, `PermissionModes` importing `Type` from pi-ai, ModelSelector implicit `any`). Vendored modules need
   their own tsconfig with `moduleResolution: bundler`. `biome.json` ignores `Chalice/**` entirely.
4. **Settings sections** for the modules still missing one: `PermissionModes` (modes, default mode, cycle
   order, sandbox, network), `WebAccess`, `SubAgents`, `UndoRedo`, `ActiveTask`, `TestMethods`,
   `HashlineEditing`, `ModelSelector`.
5. **Hashline grep fallback.** `HashlineEditing/src/grep.ts` calls
   `require.resolve("@earendil-works/pi-coding-agent/package.json")`, which Pi's `exports` map blocks. Pi 1.7
   exports `getPackageDir()`: use it and keep `dist/utils/tools-manager.js` -> `ensureTool("rg", true)`. Only
   reachable when `rg` is missing from both `PATH` and the agent bin directory.
6. **Tests.** Ten files (~1300 lines) cover Memory, ConversationHistory, permission modes, ActiveTask and
   TestMethods, but they live in `packages/coding-agent/test/` and import fork internals (`../../src/...`,
   `AuthStorage`, `createTestResourceLoader`); two already fail because their fake predates the event bus.
   Port them next to their modules on the public SDK (`createAgentSessionServices` + `registerFauxProvider`
   from `pi-ai/compat` + `createEventBus()`), then add the `Shared/settings.ts` tests: merge, legacy fallback,
   `ribbon` -> status line migration, delete semantics, lock contention.
7. **Working indicator.** The fork's pulsing dot is the last unported UI feature:
   `setWorkingIndicator({ frames, intervalMs })` at session start, ~50 lines. Drop this item if the stock
   spinner is good enough.
8. **Cutover.** Install the distro as the daily driver, then delete the fork: `packages/*`, `chalice-test.sh`,
   `mini-test.sh`, `pi-test.*`, `test.sh`, root `tsconfig.json`, `vitest.base.ts`, `.chalice/`. Until this
   lands, `chalice` and `pi` on `PATH` are both the 1.1.0 fork bundle.
