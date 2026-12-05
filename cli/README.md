# chalice

Installer for the [Chalice](https://github.com/leolastforce/Chalice) distro. Chalice is a set of Pi
extension packages, not a fork, so installing it means installing packages into an existing Pi.

```bash
npx @leolastforce/chalice-cli install
```

## Requirements

Pi itself:

```bash
npm i -g @earendil-works/pi-coding-agent
```

The CLI shells out to the `pi` binary, so `pi` must be on `PATH`. It does not write Pi's settings
file itself; Pi owns installation, reconciliation and caching.

## Commands

| Command | Effect |
|---|---|
| `chalice install` | Install all 16 modules. |
| `chalice install <module...>` | Install only those modules. |
| `chalice remove <module...>` | Remove modules. |
| `chalice list` | List installed Pi packages (`pi list`). |
| `chalice modules` | List installable modules with package names and versions. |
| `chalice --help` | Usage. |

Flags: `--dry-run` prints the `pi` commands without running them, `--local` writes to the project's
`.pi/settings.json` instead of the global config.

## Modules

| Name | Package |
|---|---|
| `active-task` | `@leolastforce/chalice-active-task` |
| `basics` | `@leolastforce/chalice-basics` |
| `code-index` | `@leolastforce/chalice-code-index` |
| `conversation-history` | `@leolastforce/chalice-conversation-history` |
| `hashline` | `@leolastforce/chalice-hashline-edit` |
| `header` | `@leolastforce/chalice-welcome-screen` |
| `memory` | `@leolastforce/chalice-memory` |
| `model-selector` | `@leolastforce/chalice-model-selector` |
| `modes` | `@leolastforce/chalice-permission-modes` |
| `settings` | `@leolastforce/chalice-settings` |
| `status-line` | `@leolastforce/chalice-status-line` |
| `subagents` | `@leolastforce/chalice-subagents` |
| `tests` | `@leolastforce/chalice-test-methods` |
| `themes` | `@leolastforce/chalice-themes` |
| `undo` | `@leolastforce/chalice-undo-redo` |
| `web` | `@leolastforce/chalice-web-search` |

`all` is accepted as a name, and the npm package names work too. `chalice-shared` is a dependency of
every module and is never installed directly.

## Migration from the fork

The old `@leolastforce/chalice` package is the legacy fork and owns the `chalice` binary name.
Remove it before installing this CLI globally:

```bash
npm rm -g @leolastforce/chalice
npm i -g @leolastforce/chalice-cli
```

Settings moved into Pi's own config: `~/.pi/agent/settings.json` under `chalice.*`. `/chalicesettings`
in Pi edits them.

## Development

```bash
node index.mjs --help
node index.mjs modules
node index.mjs install header --dry-run
```

Test against a throwaway config so the real one is untouched:

```bash
PI_CODING_AGENT_DIR=/tmp/chalice-test node index.mjs install header
```

## License

MIT.
