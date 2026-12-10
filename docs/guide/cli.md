---
title: "Install and CLI"
description: "Install Chalice and manage its modules with the chalice CLI."
---

# Install and CLI
> PLEASE don't confused @leolastforce/chalice as the installer, that is the old fork of pi which was edited directly from source instead of being a group of extensions, it is referred to as "ogchalice"

Installer for the [Chalice](https://github.com/leolastforce/Chalice) extension bundle.

> You must have pi installed first of course
- Your cli command for pi must also be "pi"
```bash
npx @leolastforce/chalice-cli install
```

# Documentation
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

---

Source: [`cli/README.md`](https://github.com/leolastforce/Chalice/blob/main/cli/README.md)
