# Chalice distro

Chalice as a set of Pi extensions instead of a Pi fork. Stock `@earendil-works/pi-coding-agent` runs
the agent; everything Chalice-specific lives in `Chalice/*` and loads through the normal extension and
package mechanisms. Same deal as lazyvim: the upstream does the work, the distro is a curated layer on
top of it and nothing is renamed or patched.

Pi keeps its own config directory (`~/.pi/agent`). A distro that depends on Pi cannot claim `.chalice`
without an upstream hook, so we use Pi's paths everywhere. Chalice-only settings live in Pi's

## Left to do

1. **Packaging.** Nine extensions have no `package.json`, and eight files across seven modules import
   `../Shared/settings.ts` relatively, so installing any one of them alone is broken. `Shared` needs to
   become a package, those imports need to resolve to it, and `distro/` should become the meta package
   that pulls the whole set.
2. **Type coverage.** `distro/tsconfig.json` checks 5 of the 16 extensions (Basics, CodeIndex,
   Settings, StatusLine, Themes) plus `Shared` against Pi 1.7's real `.d.ts`. The rest, including all
   vendored ones, are unchecked. `biome.json` ignores `Chalice/**` entirely, so no lint or format either.
3. **Tests.** No unit tests for any Chalice-owned module. `Shared/settings.ts` writes `settings.json`
   and deserves them first: merge, legacy fallback, `ribbon` → status line migration, delete semantics,
   lock contention.
4. **Working indicator.** The fork's animated working label is the last unported UI feature. Pi exposes
   `setWorkingIndicator({ frames, intervalMs })` and `setWorkingMessage()`; ~50 lines.
5. **Settings sections** for the modules still missing one: `PermissionModes` (modes, default mode,
   cycle order, sandbox, network), `WebAccess`, `SubAgents`, `UndoRedo`, `ActiveTask`, `TestMethods`,
   `HashlineEditing`, `ModelSelector`.
6. **Hashline grep fallback.** `HashlineEditing/src/grep.ts` calls
   `require.resolve("@earendil-works/pi-coding-agent/package.json")`, which Pi's `exports` map blocks.
   Only reachable when `rg` is missing from `PATH` and the agent bin directory.
7. **Dependency ownership.** The vendored packages resolve their runtime dependencies from this
   workspace. Each published package has to declare its own.

## Files here

| file | what |
|---|---|
| `harness.mjs` | load gate: every extension alone, then all together, conflicts reported |
| `run-tui.sh` | launches the distro TUI, MCP built-in only |
| `tsconfig.json` | type-checks extensions against `node_modules` Pi 1.7, not the fork |
| `package.json` | dependency on the exact Pi version; not yet the meta package |
