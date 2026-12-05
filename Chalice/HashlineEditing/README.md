> This is a chalice package, check out github.com/leolastforce/Chalice

> This is a fork of original package pi-hashline-edit-pro (v4.4.0), with minor edits as of december 5th 2026. This is to gain control over version, apply changes easily, etc.. For the chalice ecosystem

> Text past here is generated docs:

# Hashline editing

Anchor-based file editing for Pi. Every line of a read is prefixed with a 4-character,
letters-only anchor (`Hasu│content`). Edits target those anchors instead of line numbers or fuzzy
text matches; stale or ambiguous anchors are rejected rather than guessed. Undo state is stored in
SQLite and survives restarts.

## Install

```bash
pi install npm:@leolastforce/chalice-hashline-edit
```

Try it for one session, or from a source checkout:

```bash
pi -e npm:@leolastforce/chalice-hashline-edit
pi -e ./Chalice/HashlineEditing       # from the repo root
```

Requirements: stock Pi (its `@earendil-works/*` packages and `typebox` are peers supplied by the
host), Node >= 22.19 for `node:sqlite`, and `rg` on `PATH` or in Pi's agent `bin/` directory.
`git` is optional and only improves auto-read-all discovery. npm installs the runtime dependencies
(`diff`, `file-type`, `xxhash-wasm`) with the package.

## How it works

- `read` returns `anchor│content` rows. Page long files with `offset`/`limit`; images attach
  visually, binary files and directories are rejected, and an empty file returns one empty row you
  can replace to seed content.
- `replace` takes `remove_from`/`remove_to` as bare anchors and `replacement_lines` as one string
  per line (`[]` deletes). `insert` adds lines before or after one anchor; the anchor line stays.
- Multiple `replace`/`insert` calls on the same file in one message form one batch with a single
  combined diff and one undo entry. Overlapping ranges abort that file's batch unwritten.
- After an edit, the diff's `+anchor│` and ` anchor│` rows carry fresh anchors, so follow-up edits
  do not need another read. Never anchor on `-anchor│` rows — those anchors were freed.
- Anchors are owned per session. `/clear-anchors` drops the claims; they are re-claimed on the next
  read. A file with more lines than the anchor pool is rejected instead of being partially served.
- Pi's built-in `edit` tool is disabled at session start. With `anchorGrepEnabled`, built-in `grep`
  is replaced by `anchor_grep`, whose hits already carry anchors for direct editing.
- `autoRead` (default on) appends fresh anchors after a `write`, and post-edit diffs after
  `replace`, `insert` or `undo_last_change`, so the model keeps a current view of the file.

## Tools

| Tool | Role |
|---|---|
| `read` | Read a text file as `anchor│content` rows; page with `offset`/`limit`. |
| `replace` | Replace a range of lines by two bare anchors; `[]` deletes, `[""]` is one blank line. |
| `insert` | Insert lines after or before one anchor line; one string per line, no `│` prefixes or embedded newlines. |
| `anchor_grep` | Ripgrep search returning `lineNumber │ anchor│content` hits usable directly in edits. Supports `literal`, `glob`, `context` and `limit`. |
| `find` | Glob-based path discovery; returns paths, not anchors — read a path before editing it. |
| `undo_last_change` | Revert the last `replace`/`insert` on a file, including BOM and line endings. Refuses with `[E_UNDO_STALE]` if the file changed since. |

Tool descriptions and their guideline bullets are loaded from `prompts/*.md`, so the model sees the
same rules documented here.

## Commands

| Command | Effect |
|---|---|
| `/hashline-config` | Open the settings overlay: auto-read, auto-read all and its ignore list, diff context, anchor grep, require-path, strict input. Interactive mode only. |
| `/clear-anchors` | Clear this session's anchor claims; anchors are re-claimed on the next read. |

## Configuration

Config lives outside Pi's `settings.json`, in
`$XDG_CONFIG_HOME/pi-hashline-edit-pro/config.json` (default `~/.config/pi-hashline-edit-pro/config.json`).
The same directory holds `hash-store.sqlite` (anchor/undo snapshots) and `sessions/` (anchor
claims). A corrupt config is renamed to `config.json.corrupt-*`, reset to defaults, and reported as
a warning at startup.

| Key | Default | Effect |
|---|---|---|
| `autoRead` | `true` | Attach anchors after `write` and post-edit diffs after edits. |
| `anchorGrepEnabled` | `true` | Use `anchor_grep` instead of Pi's built-in `grep`. |
| `autoReadAll` | `"off"` | `off`, `on`, or `git`. Attach project files with anchors on the first turn. |
| `autoReadAllIgnore` | `[]` | Extra folders, files or globs to skip, comma-separated. |
| `diffContextLines` | `1` | Surrounding lines in post-edit diffs; 0–10. |
| `requirePath` | `false` | Make `path` required in `replace`/`insert` instead of resolving files by anchor alone (useful in RPC mode). |
| `strictInput` | `false` | Reject auto-fixable input slips instead of fixing them with warnings. |

```json
{
  "autoRead": true,
  "anchorGrepEnabled": true,
  "autoReadAll": "git",
  "autoReadAllIgnore": ["dist", "coverage"],
  "diffContextLines": 2,
  "requirePath": false,
  "strictInput": false
}
```

Changes made in `/hashline-config` apply immediately: edit tools are re-registered and the active
tool set is updated. Startup state is read once at `session_start`.

## Auto-read all

Before the first agent turn, this mode attaches every non-ignored project file with live anchors in
one custom message (`hashline-auto-read-all`), once per session. `git` mode uses `git ls-files` and
attaches nothing outside a git repository; `on` falls back to `rg --files` and then a filesystem
walk. Discovery is capped at 500 files and 200 KB per file, with a total budget between 200 KB and
2 MB derived from the model's context window. `E_AUTO_READ_ALL` on a read means the file is still
exactly as it was when attached.

## Integration

The extension reacts to Pi's `session_start`, `session_shutdown`, `before_agent_start`,
`message_end`, `turn_end`, `tool_call` and `tool_result` events. It also answers the
`chalice:hashline-resolve-target` event on Pi's event bus, which lets another Chalice module resolve
an anchor target to a path without depending on this module's internals.

## Known limitations

- `rg` must be on `PATH` or in Pi's agent `bin/`. The last fallback tries
  `require.resolve("@earendil-works/pi-coding-agent/package.json")`, which Pi's `exports` map
  blocks, so that path currently fails. Install ripgrep or let Pi download it to
  `~/.pi/agent/bin/rg`.
- `undo_last_change` reverts only the last `replace`/`insert` per file; a `write` clears the undo
  record, and an external change makes undo refuse with `[E_UNDO_STALE]`.
- There is no `/chalicesettings` section yet; configuration is `/hashline-config` or `config.json`.
- `node:sqlite` is still experimental on Node 22, so sessions print an ExperimentalWarning.

## Source layout

| Path | Role |
|---|---|
| `index.ts` | Pi wiring, tool registration, session lifecycle, auto-read and batch handling. |
| `src/hashline/` | Anchor alphabet/table, hashing, parsing and stale-anchor resolution. |
| `src/hash-store*` | SQLite snapshots, retries, validation and the legacy JSON store migration. |
| `src/{read,replace,insert,grep,find,replace-undo}.ts` | The six tools. |
| `src/config*.ts` | Config file, locking and the settings overlay. |
| `src/auto-read-all*` | First-turn file discovery and injection. |
| `prompts/` | Tool descriptions, snippets and guideline bullets shown to the model. |

## Development

From the repo root:

```bash
./distro/run-tui.sh                 # launch the distro with this module
node distro/harness.mjs              # load every package alone and together
```

## License and attribution

MIT. Fork of `pi-hashline-edit-pro` 4.4.0; attribution is in [CREDITS.md](../../CREDITS.md).
