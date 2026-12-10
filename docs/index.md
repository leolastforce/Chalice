# Chalice

An opinionated and unified bundle of extensions for the Pi agent harness.

- **Control** — permission modes, planning, undo/redo, steering.
- **Looks** — banner, status line, and themes that fit together.
- **Quality of life** — memory, session search, a settings hub.
- **Token efficiency** — semantic search, anchor-based editing, output truncation.
- **Mix and match** — every module installs and runs on its own.

## Install

Pi is required first. Then:

```bash
npx @leolastforce/chalice-cli install
```

To pick modules:

```bash
npm install -g @leolastforce/chalice-cli
chalice install memory subagents
```

See [Install and CLI](/guide/cli) for flags and the full module list, and [Modules](/modules/) for what each one does.

## Repository

Source, issues, and the original README live at
[github.com/leolastforce/Chalice](https://github.com/leolastforce/Chalice). Several modules are
forks of existing Pi extensions; each module page says what it is based on.
