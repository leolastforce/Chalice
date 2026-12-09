# Development Rules
- NEVER edit the README.md without explicit confirmation

## Repository Layout

Chalice is a bundle of Pi extension packages, not a Pi fork. There is no vendored Pi here:
each module under `Chalice/` is a standalone package published as
`@leolastforce/chalice-<name>` and installed into an existing Pi with `chalice install`
(`cli/`). Host packages (`@earendil-works/pi-*`, `typebox`) are supplied by Pi at run time and
belong in `peerDependencies` with `*`, never in `dependencies`.

- `Chalice/` — extension modules, one directory per package. `Shared` is a library, not a Pi package.
- `cli/` — `@leolastforce/chalice-cli`, shelling out to `pi install` / `pi remove` / `pi list`.
- `scripts/check-chalice-packages.mjs` — validates every module manifest.
- `.chalice/settings.json` — optional, project-scoped packages only. A module that must load
  everywhere is a published package listed by the CLI, not an entry in a project settings file.

## Conversational Style

- Keep answers short and concise
- No emojis in commits, issues, PR comments, or code
- No fluff or cheerful filler text (e.g., "Thanks @user" not "Thanks so much @user!")
- Technical prose only, be direct
- Use concise, clear, simple language. Define unavoidable jargon before using it.
- Explain non-trivial designs and problems as: problem, concrete example or short trace, then solution. State why the solution is necessary and distinguish it from optional complexity.
- Prefer concrete behavior and small illustrations over abstract summaries, dense terminology, or unexplained lists of changes.
- When the user asks a question, answer it first before making edits or running implementation commands.
- When responding to user feedback or an analysis, explicitly say whether you agree or disagree before saying what you changed.

## Code Quality

- Read files in full before wide-ranging changes, before editing files you have not fully inspected, and when asked to investigate or audit. Do not rely on search snippets for broad changes.
- No `any` unless absolutely necessary.
- Check node_modules for external API types; don't guess.
- **No inline imports** (`await import()`, `import("pkg").Type`, dynamic type imports). Top-level imports only.
- Never remove or downgrade code to fix type errors from outdated deps; upgrade the dep instead.
- Always ask before removing functionality or code that appears intentional.
- Do not preserve backward compatibility unless the user asks for it.
- Vendored modules (`HashlineEditing`, `HeaderFull`, `ModelSelector`, `SubAgents`, `UndoRedo`, `WebAccess`) keep their upstream layout and version numbers; don't reformat them or rename their exports.

## Commands

- After code changes (not docs): `npm run check`. Fix all errors before committing. It runs Biome over
  `cli/` and `scripts/` and validates the module manifests; it does not run tests.
- A module's own tests run from its directory (`npm test` inside `Chalice/<Module>`).
- If you create or modify a test file, run it and iterate until it passes.
- For ad-hoc scripts, `write` them to a temp file (e.g. `/tmp`), run, edit if needed, remove when done. Don't embed multi-line scripts in `bash` commands.
- Never commit unless the user asks.

## Dependency and Install Security

- Treat npm dep and lockfile changes as reviewed code. Direct external deps stay pinned to exact versions.
- Hydrate/update locally with `npm install --ignore-scripts`; clean/CI-style with `npm ci --ignore-scripts`. Don't run lifecycle scripts unless the user asks.
- `.npmrc` sets `legacy-peer-deps=true`: npm 10 aborts (`edgesOut`) resolving vitest's peer set inside
  `Chalice/HashlineEditing`, and the modules' host peers are informational because Pi supplies them at run time.
- If dep metadata changes, refresh `package-lock.json` with `npm install --package-lock-only --ignore-scripts`.

## Git

Multiple pi sessions may be running in this cwd at the same time, each modifying different files. Git operations that touch unstaged, staged, or untracked files outside your own changes will stomp on other sessions' work. Follow these rules:

Committing:

- Only commit files YOU changed in THIS session.
- Stage explicit paths (`git add <path1> <path2>`); never `git add -A` / `git add .`.
- Before committing, run `git status` and verify you are only staging your files.
- Message format: `{feat,fix,docs}(<module>): <commit message>`. Message is informative and concise.

Never run (destroys other agents' work or bypasses checks):

- `git reset --hard`, `git checkout .`, `git clean -fd`, `git stash`, `git add -A`, `git add .`, `git commit --no-verify`.

If rebase conflicts occur:

- Resolve conflicts only in files you modified.
- If a conflict is in a file you did not modify, abort and ask the user.
- Never force push.

## Issues and PRs

When reviewing PRs:

- Do not run `gh pr checkout`, `git switch`, or otherwise move the worktree to the PR branch unless the user explicitly asks.
- Use `gh pr view`, `gh pr diff`, `gh api`, and local `git show`/`git diff` against fetched refs to inspect PR metadata, commits, and patches without changing branches.

When posting issue/PR comments:

- Write the comment to a temp file and post with `gh issue/pr comment --body-file` (never multi-line markdown via `--body`).
- Keep comments concise, technical, in the user's tone.

When closing issues via commit:

- Include `fixes #<number>` or `closes #<number>` in the message so merging auto-closes the issue. For multiple issues, repeat the keyword per issue (`closes #1, closes #2`).

## Testing pi Interactive Mode with tmux

For testing pi's interactive mode, load and follow [.pi/skills/interactive-testing.md](.pi/skills/interactive-testing.md).

## User Override

If the user's instructions conflict with any rule in this document, ask for explicit confirmation before overriding. Only then execute their instructions.
