> This is a chalice package, check out github.com/leolastforce/Chalice

# Output digest

Keeps the useful parts of oversized tool output instead of one end of it.

Plain truncation keeps a head or a tail. A 20k-line test run then either loses the first failure or
the final summary. This module replaces results above the guard limits with:

- the first lines (command banner, configuration, first errors),
- notable lines from the omitted middle (errors, failures, warnings, test summaries),
- the last lines (final errors, exit summaries).

The omitted ranges are marked with their line numbers, and the full output stays available in a
temp file that the notice points to.

## Behavior

- Fires on `tool_result`, so it covers built-in, MCP, and custom tools.
- Threshold: 66KB (`50KB + 16KB` slack) or 2200 lines (`2000 + 200` slack). Results below the
  threshold pass through untouched, including results the built-in tools already sized.
- When the tool saved its full output (`details.fullOutputPath`, as bash does), that file is the
  digest source. Stock Pi's bash content is tail-only, so the digest can recover the head and the
  noteworthy middle from the complete output. The existing file is reused, not copied.
- Tool status lines appended after a truncation notice (for example `Command exited with code 1`)
  are preserved.
- Images pass through unchanged, and `structuredContent` is kept when content is replaced.
- `details.outputGuard` records `{ totalLines, totalBytes, fullOutputPath?, writeError? }`.

On this fork's build, bash already produces a digest with the same head/middle/tail shape. The
module recognizes that (the visible result already starts with the output's first lines) and does
not digest it again.

Full-output files above 16MB are not read into memory; the result content is digested instead.

## Install

```bash
npx @leolastforce/chalice-cli install output-digest
```

Or load it directly:

```bash
pi -e /path/to/Chalice/OutputDigest
```
