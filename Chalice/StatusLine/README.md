> This is a chalice package, check out github.com/leolastforce/Chalice

> note: stuff below here is generated doc.

# Status line

One flat line below the editor showing the mode, directory, git branch, model, session cost and
context usage. It also replaces Pi's built-in footer with a thin one that shows only extension

## What it displays

Segments are joined with `·` and only appear when their data is available.

| Segment | Content |
|---|---|
| `mode` | Active Chalice mode, e.g. `Build`, `Plan`, `Ask`, `YOLO`. Only when `PermissionModes` is installed. |
| `cwd` | Working directory, with the home directory shortened to `~`. |
| `branch` | Git branch, read straight from `.git/HEAD` (including worktree `.git` files). No `git` binary needed; cached for one second. Detached HEAD shows `detached`. |
| `model` | Model id, plus the thinking level when the model supports reasoning. |
| `cost` | Session cost from usage entries, e.g. `$0.012`. Hidden at zero. |
| `context` | Context used as a percentage. Turns red above 90%. |
| `context` | Context used as a percentage. Uses the error color above 90%. |
| `index` | Status reported by the code index extension. `not indexed`, `stale`, `error` and `changes pending` use the error color; `off` is dimmed. |

## Layout

`left` (default) and `right` keep all segments together. `center` pins the model segment in the
middle and alternates the rest around it; if there is no model segment, the middle segment is
pinned instead. Overflow is truncated with an ellipsis.

## Footer

By default Pi's built-in footer (which repeats cwd, context and model) is replaced with a footer
that renders only statuses other extensions set through `ctx.ui.setStatus()`, sorted by key and
collapsed to one line. The `code-index` status is consumed into the `index` segment so it is not
printed twice; turning that segment off puts it back in the footer.

Set `defaultFooter: true` to restore Pi's footer. Extension statuses then render there, and the
`index` segment drops out of the status line.

## Settings

All keys live under `chalice.statusLine` in `~/.pi/agent/settings.json`, or in a trusted project's
`.pi/settings.json`. All of them are also editable in the **Status line** section of
`/chalicesettings` when the `chalice-settings` module is installed. Without it, edit the file.

| Key | Type | Default | Effect |
|---|---|---|---|
| `enabled` | boolean | `true` | Show the line. `false` removes both the widget and the custom footer. |
| `layout` | `left` \| `center` \| `right` | `left` | Segment placement. `middle` is accepted as a legacy alias for `center`. |
| `defaultFooter` | boolean | `false` | Keep Pi's built-in footer instead of the replacement. |
| `segments.<key>` | boolean | `true` | Toggle an individual segment; see the table above for keys. |

```json
{
  "chalice": {
    "statusLine": {
      "layout": "center",
      "defaultFooter": false,
      "segments": { "cost": false, "contextWindow": false }
    }
  }
}
```

Legacy configuration is still read as a fallback, in this order: the fork's top-level `ribbon`
key, then `~/.pi/agent/chalice-settings.json` with a `statusLine` object, then `chalice.statusLine`
(the current value always wins). Writing a setting through `/chalicesettings` moves it into the
`chalice` namespace.

## Standalone behavior

Modules communicate over Pi's event bus, so nothing here hard-depends on the rest of the distro:

- No `PermissionModes` → no mode badge (listens on `chalice:mode-state`).
- No `CodeIndex` → no index segment.
- No `chalice-settings` → no settings UI; the section registration is a no-op.
- Settings changes (`chalice:settings-changed`) reapply the widget and footer immediately.

Only the interactive TUI is affected; RPC and print modes are untouched. On session shutdown the
widget and footer are removed.

## Source layout

| File | Role |
|---|---|
| `index.ts` | Pi wiring, settings section, session cost cache, footer/widget setup. |
| `status-line.ts` | Segment building, layouts, line composition, TUI component. |
| `footer.ts` | Minimal footer that renders extension statuses only. |
| `git.ts` | Branch lookup without a subprocess, cwd formatting. |

The component reads a fresh snapshot on every render, so the host does not have to push updates.

## Development

From the repo root:

```bash
./distro/run-tui.sh                 # launch the distro with this module
node distro/harness.mjs              # load every package alone and together
```

## License

MIT.
