# Chalice distro

Chalice as a set of Pi extensions instead of a Pi fork. Stock `@earendil-works/pi-coding-agent` runs
the agent; everything Chalice-specific lives in `Chalice/*` and loads through the normal extension and
package mechanisms. Same deal as lazyvim: the upstream does the work, the distro is a curated layer on
top of it and nothing is renamed or patched.

Pi keeps its own config directory (`~/.pi/agent`). A distro that depends on Pi cannot claim `.chalice`
without an upstream hook, so we use Pi's paths everywhere. Chalice-only settings live in Pi's
`settings.json` under a `chalice` namespace.

There is no editor subclass, no footer replacement of Pi's built-ins beyond statuses, and no patches to
`node_modules`. If something can only be done by forking, we don't do it yet.

## Run

```bash
cd distro
npm install --ignore-scripts
node harness.mjs                     # load every extension on stock Pi, report errors + conflicts
./run-tui.sh                         # Chalice extensions + Pi's built-in MCP
CHALICE_BUILTINS=1 ./run-tui.sh      # plus Pi's other built-ins (codemode, tool-search)
```

`run-tui.sh` passes `--no-extensions -e builtin:mcp`: `--no-extensions` also disables built-ins, but an
explicit `-e` path still loads, so that combination keeps MCP and nothing else.

`harness.mjs` is the gate that matters. It loads each extension alone in a throwaway cwd and agent
directory, then loads all of them together and reports duplicate ownership of any tool, command, flag,
or shortcut. Non-zero exit on failure. Currently 16/16, no conflicts.

## Modules

16 extensions, all loading on Pi 1.7. "own package" means it has a `package.json` with a `pi` manifest
and is installable on its own; the rest currently only work as part of this tree.

| module | does | own package |
|---|---|---|
| `HeaderFull` | welcome banner, resource panel, tips | yes, `@pi-kaush/pi-welcome-screen` |
| `StatusLine` | one line under the input: mode, cwd, branch, model, cost, context, index status | yes, `@leolastforce/chalice-status-line` |
| `Basics` | `/changename`, `/username`, `/delete`, `Username:` system-prompt section | no |
| `Settings` | `/chalice` settings menu | no |
| `Shared` | settings plumbing used by other modules, not an extension | no |
| `PermissionModes` | Build/Plan/Ask/YOLO modes, sandbox, network policy | no |
| `CodeIndex` | semantic code index: tool, watcher, status, settings | no |
| `Memory` | `memory` tool | no |
| `ConversationHistory` | `conversation_history` tool | no |
| `ActiveTask` | active-task activity line | no |
| `TestMethods` | repo test-method helper | no |
| `Themes` | the fork's theme pack (19 JSONs) as resources | no |
| `SubAgents` | `subagent` tool and workflow runner | yes, `pi-subagents` |
| `WebAccess` | `web_search` / `web_fetch` backends | yes, `@tian.zuo/pi-web-search` |
| `UndoRedo` | `/undo` / `/redo` | yes, `pi-undo-redo` |
| `ModelSelector` | model picker | yes, `pi-model-selector-x` |
| `HashlineEditing` | hashline read/edit tools | yes, `pi-hashline-edit-pro` |

The seven packages with a manifest are vendored copies of published third-party Pi packages, patched
here. The nine without one are Chalice's own and are the ones that need packaging before anyone can
`pi install` them individually.

## Settings

`/chalice` is the settings UI. It asks every loaded module for a section and lists what it gets, so a
module that is not installed simply does not appear.

| section | owner | items |
|---|---|---|
| Header | `HeaderFull` | banner mode |
| Profile | `Basics` | username, send-name-to-model |
| Status line | `StatusLine` | layout, Pi footer, 8 segment toggles |
| Memory | `Memory` | memory saving |
| Conversation history | `ConversationHistory` | conversation search |
| Code index | `CodeIndex` | provider, endpoint overrides, 12 numeric limits, exclude dirs |

Storage is `chalice.*` in `settings.json`, written by `Shared/settings.ts`: read-modify-write under a
`proper-lockfile`-compatible lock, preserving every other key, migrating legacy top-level keys
(`username`, `chaliceMemorySaving`, `chaliceConversationSearch`, ...) on first write and deleting them
so a removed value cannot resurrect.

Modules whose configuration is not a flat global value plug in through a `custom` setting item
(`get`/`set` callbacks) instead of a dotted path. `CodeIndex` uses this because it has a per-project
override layer that a global `settings.json` cannot express; its values stay in
`~/.pi/agent/code-index/config.json`, it just becomes reachable from `/chalice`.

## Decided, do not relitigate

- **MCP**: Pi's built-in. The vendored `pi-mcp-adapter` was deleted. Both read `~/.pi/agent/mcp.json`
  and `.pi/mcp.json`, so existing server configs keep working. Loses the adapter's `.mcp.json` /
  Cursor / Claude config sources and its `mcp-scripting` skill.
- **Thinking level**: Pi's own control is good, so no `app.mode.cycle` equivalent.
- **Onboarding**: removed. Pi ships first-time setup and `/login`.
- **Status bar chrome**: flat colored text only. No powerline/rounded ANSI backgrounds, no sparkle
  animation, no configurable input indicator, no working status inside the editor.
- **Provider patches** (`packages/ai` reasoning/encrypted content): dropped. Upstream's bug.
- **Config directory and branding**: Pi's. No `piConfig` override, no `PI_PACKAGE_DIR` games.
- **Provider/editor hooks**: no `setEditorComponent`. `StatusLine` uses `setWidget` for the line and
  takes the footer slot only to give `setStatus()` texts a home; the index status is lifted out of that
  footer into the line, so it is not printed twice.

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
