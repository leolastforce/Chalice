> This is a chalice package, check out github.com/leolastforce/Chalice

> This is a heavily modified fork of pi-kaush's welcome screen (it was used as the foundation)

> Text past here is generated docs

# Header screen

Replaces Pi's startup header (the banner above the chat) with Chalice's own. Four banner modes,
two logos, four logo color schemes, a rotating tip, recent sessions, and startup health warnings
for installed extension packages. Works on stock Pi and installs on its own.

## Banner modes

Set with `chalice.headerBanner`.

| Mode | What it draws |
|---|---|
| `full` (default) | Centered framed header: logo, version and optional welcome line on the left; `[Line Operators]`, `[Recent Sessions]` and the tip on the right. On narrow terminals the two columns stack. |
| `simple` | Centered logo, version/welcome line and the tip. No frame, no sessions, no operators. |
| `compact` | A small box with `Chalice v<version>`, the model and the working directory. |
| `none` | No banner at all. |

All modes detach Pi's native startup resource sections (`[Context]`, `[Skills]`, `[Prompts]`,
`[Extensions]`, `[Themes]`) once the panel has finished populating, and restore them when the
header is disposed. Set `chalice.showResources` to `true` to keep that list instead. The parsed
extension names feed the health check described below. If Pi's resource panel layout cannot be
recognized, `full` shows a layout notice and leaves the native panel alone.

## Logo

`chalice.logoType` selects the art:

| Value | Art |
|---|---|
| `square` (default) | A 12-column hollow square. |
| `pi` | A compact Pi glyph. |

`chalice.logoColor` selects how it is tinted:

| Value | Effect |
|---|---|
| `gradient` (default) | The theme accent, brightened toward the middle of the logo. Needs a 24-bit accent; falls back to flat accent otherwise. |
| `accent` | Flat theme accent. |
| `white` | Fixed near-white, independent of the theme. |
| `pi` | Pi's brand ramp (coral → blue → yellow) along the diagonal, independent of the theme. |

## What full mode shows

- **Brand block:** `v<version> [theme name]`, and `Welcome back, <name>` when a username is set.
- **[Line Operators]:** `/` commands, skills and prompts; `@` file references; `!` shell output to
  the model; `!!` shell output without sending it.
- **[Recent Sessions]:** up to three other sessions in this project, newest first, with a compact
  age (`now`, `3h`, `2d`, `5mo`, `1y`). A session's name is used, or its first message when unnamed.
- **Tip:** one per startup, cycling through a persisted pool.

## Extension health check

After Pi's startup resources are captured, npm-installed extension packages are checked in the
background. The registry's latest version is fetched with a 3-second timeout and compared against
the installed version and the pinned range. The check also looks for missing declared dependencies
and bare imports that are not in `dependencies`/`peerDependencies`.

| Severity | Meaning |
|---|---|
| `blocked` | The pinned range cannot reach the latest major, or a dependency is missing. |
| `behind` | A newer version is available. |
| `odd` | The entry point has undeclared imports. |
| `ok` | Nothing to report. |

Problems are shown through `ctx.ui.notify` as a warning, or as an error if anything is blocked.
Local and source-path extensions are skipped, as is the loader-backed `@earendil-works` scope.
The check is best-effort: it never blocks the header from rendering, ignores an unreachable
registry, and is aborted when the header is disposed.

## Settings

All keys live under `chalice` in `~/.pi/agent/settings.json`, or in a trusted project's
`.pi/settings.json`. They are also in the **Header** section of `/chalicesettings` when the
`chalice-settings` module is installed. Changes apply immediately — the header is recreated on
`chalice:settings-changed` without restarting the session.

| Key | Type | Default | Options |
|---|---|---|---|
| `headerBanner` | enum | `full` | `full`, `simple`, `compact`, `none` |
| `logoType` | enum | `square` | `square`, `pi` |
| `logoColor` | enum | `gradient` | `gradient`, `accent`, `white`, `pi` |
| `showResources` | boolean | `false` | `true`, `false` |

`showResources` keeps Pi's own startup list visible below the header instead of detaching it.
Toggle it in the **Header** section of `/chalicesettings`, or set `chalice.showResources`.

```json
{
  "chalice": {
    "headerBanner": "simple",
    "logoType": "pi",
    "logoColor": "pi"
  }
}
```

## Tips

Tips cycle through a pool, with the cursor persisted so each startup shows the next one. Override
the built-in list in `~/.pi/agent/extensions/welcome-screen/welcome.json`:

```json
{
  "tips": ["Your tip here", "Another one"],
  "tipIndex": 0
}
```

`tips` must be a non-empty array of strings; a missing or malformed file falls back to the built-in
list. `tipIndex` is advanced by the module on each startup. Tips are hidden in `compact` and `none`
modes.

## Standalone behavior

- No `chalice-basics` → no username, so no `Welcome back` line.
- No `chalice-settings` → no settings UI; the section registration is a no-op, so edit the JSON.
- No other Chalice module is required. The header reads Pi's own startup resource panel, which it
  handles across the older (0.80–0.84) and current (1.5+) component shapes.
- Only the interactive TUI is affected; RPC and print modes are untouched.

## Source layout

Everything lives in `src/index.ts` (~2000 lines): Pi wiring and the settings section, banner art and
ANSI coloring, the resource-panel bridge, the four render functions, recent-session loading, tip
persistence, and the health check.

## Development

From the repo root:

```bash
./distro/run-tui.sh                 # launch the distro with this module
node distro/harness.mjs              # load every package alone and together
```

## License

MIT. This is a heavily modified fork of `@pi-kaush/pi-welcome-screen` 0.1.10 by Kaushik Gopal;
attribution is in [CREDITS.md](../../CREDITS.md).
