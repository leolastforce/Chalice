/**
 * Diff confirm overlay for /undo and /redo.
 *
 * The package is a vendored fork that deliberately imports only node builtins, so the host surface
 * used here (component, theme, keybindings, dialog options) is declared structurally instead of
 * importing @earendil-works/pi-tui. Long lines are clipped locally because the TUI cuts overly wide
 * component lines from the left; the right border would silently disappear otherwise.
 */

export type SnapshotDiffFile = {
  path: string;
  additions: number;
  deletions: number;
  binary: boolean;
};

export type SnapshotDiff = {
  files: SnapshotDiffFile[];
  /** Unified reverse diff: "-" lines are the current workspace, "+" lines are what a restore writes. */
  patch: string;
  additions: number;
  deletions: number;
  /** The patch was omitted because the change set exceeded the configured line limit. */
  skipped: boolean;
};

export type DiffLimits = {
  contextLines?: number;
  maxLines?: number;
};

export type DiffConfirmRequest = {
  action: string;
  prompt?: string;
  diff: SnapshotDiff;
};

type DiffTheme = { fg(color: string, text: string): string; bold(text: string): string };
type DiffComponent = { render(width: number): string[]; invalidate?(): void; handleInput(data: string): void };
type DiffKeybindings = { matches(data: string, keybinding: string): boolean };
type DiffTui = { terminal: { rows: number }; requestRender(): void };

export type DiffConfirmUi = {
  custom<T>(
    factory: (tui: DiffTui, theme: DiffTheme, keybindings: DiffKeybindings, done: (result: T) => void) => DiffComponent,
    options?: { overlay?: boolean; overlayOptions?: Record<string, unknown> },
  ): Promise<T>;
  confirm(title: string, message: string): Promise<boolean>;
  notify(message: string, type?: "info" | "warning" | "error"): void;
  theme: DiffTheme;
};

export type DiffConfirmContext = { hasUI: boolean; ui: DiffConfirmUi };

/** Lines of box chrome around the scrollable body, excluding the header rows. */
const OVERLAY_CHROME_ROWS = 5;
const MAX_VIEWPORT_ROWS = 40;
const MIN_VIEWPORT_ROWS = 3;

export async function confirmRestore(ctx: DiffConfirmContext, request: DiffConfirmRequest): Promise<boolean> {
  // The runner's no-op UI answers false for confirm and undefined for custom outside interactive
  // mode, so prompting there would block every /undo. Nothing to ask, so apply.
  if (!ctx.hasUI) return true;
  if (request.diff.files.length === 0) return true;

  if (request.diff.skipped) {
    return ctx.ui.confirm(summaryTitle(request), summaryText(request));
  }

  try {
    const accepted = await ctx.ui.custom<boolean>(
      (tui, theme, keybindings, done) => new DiffConfirmOverlay({ tui, theme, keybindings, done, request }),
      {
        overlay: true,
        overlayOptions: { anchor: "center", width: "95%", minWidth: 50, maxHeight: "85%", margin: 1 },
      },
    );
    return accepted === true;
  } catch (error) {
    ctx.ui.notify(`Pi undo/redo could not show the diff preview (${errorText(error)}); continuing without it`, "warning");
    return true;
  }
}

export function summaryTitle(request: DiffConfirmRequest): string {
  const { diff } = request;
  const count = `${diff.files.length} file${diff.files.length === 1 ? "" : "s"}`;
  const changed = diff.additions + diff.deletions;
  if (changed === 0) return `${request.action} · ${count}`;
  return `${request.action} · ${count} · +${diff.additions}/-${diff.deletions}`;
}

export function summaryText(request: DiffConfirmRequest): string {
  const rows = request.diff.files.map((file) => {
    const status = file.binary ? "binary" : "change";
    const counts = file.binary ? "" : ` +${file.additions}/-${file.deletions}`;
    return `  ${status}  ${file.path}${counts}`;
  });
  return `${rows.join("\n")}\n\nThe change set is too large to preview as a diff.`;
}

export function diffHeadLines(request: DiffConfirmRequest, theme: DiffTheme): string[] {
  const lines = [theme.fg("accent", theme.bold(summaryTitle(request)))];
  const prompt = request.prompt ? firstLine(request.prompt) : "";
  if (prompt) lines.push(theme.fg("dim", `"${prompt}"`));
  return lines;
}

export function diffBodyLines(request: DiffConfirmRequest, theme: DiffTheme): string[] {
  const statuses = fileStatuses(request.diff.patch);
  const lines: string[] = [];
  for (const file of request.diff.files) {
    const status = file.binary ? "binary" : (statuses.get(file.path) ?? "modify");
    const counts = file.binary ? "" : theme.fg("dim", ` +${file.additions}/-${file.deletions}`);
    lines.push(`  ${theme.fg(statusColor(status), status.padEnd(6))} ${file.path}${counts}`);
  }
  lines.push("");
  if (request.diff.skipped) {
    lines.push(theme.fg("warning", "  The change set is too large to preview; the file list above is complete."));
    return lines;
  }

  const patchLines = request.diff.patch.split("\n");
  while (patchLines.length > 0 && patchLines[patchLines.length - 1] === "") patchLines.pop();
  if (patchLines.length === 0) {
    lines.push(theme.fg("dim", "  No textual changes."));
    return lines;
  }
  for (const line of patchLines) lines.push(colorPatchLine(line, theme));
  return lines;
}

export function clampScroll(scroll: number, bodyLength: number, viewport: number): number {
  if (!Number.isFinite(scroll)) return 0;
  const maxScroll = Math.max(0, bodyLength - Math.max(0, viewport));
  return Math.min(Math.max(0, Math.floor(scroll)), maxScroll);
}

export function windowRows(body: string[], scroll: number, viewport: number): string[] {
  const top = clampScroll(scroll, body.length, viewport);
  const shown = body.slice(top, top + viewport);
  while (shown.length < viewport) shown.push("");
  return shown;
}

export function diffViewportRows(terminalRows: number, headCount: number): number {
  const rows = Number.isFinite(terminalRows) && terminalRows > 0 ? Math.floor(terminalRows) : 32;
  // Two rows of breathing room below maxHeight keep the box from touching the prompt.
  const available = rows - headCount - OVERLAY_CHROME_ROWS - 2;
  return Math.max(MIN_VIEWPORT_ROWS, Math.min(MAX_VIEWPORT_ROWS, available));
}

function firstLine(text: string): string {
  const line = text.split("\n", 1)[0] ?? "";
  return line.length > 120 ? `${line.slice(0, 117)}...` : line;
}

function statusColor(status: string): string {
  if (status === "create") return "success";
  if (status === "delete") return "error";
  if (status === "binary") return "muted";
  return "accent";
}

/** Reverse diffs report a file that does not exist in the target snapshot as deleted. */
function fileStatuses(patch: string): Map<string, "create" | "delete"> {
  const statuses = new Map<string, "create" | "delete">();
  let pending: "create" | "delete" | undefined;
  for (const line of patch.split("\n")) {
    if (line.startsWith("diff --git ")) pending = undefined;
    else if (line.startsWith("new file mode ")) pending = "create";
    else if (line.startsWith("deleted file mode ")) pending = "delete";
    else if (pending && (line.startsWith("+++ b/") || line.startsWith("--- a/"))) {
      const path = unquoteDiffPath(line.slice(6));
      if (path) statuses.set(path, pending);
      pending = undefined;
    }
  }
  return statuses;
}

function unquoteDiffPath(value: string): string {
  const trimmed = value.split("\t", 1)[0] ?? "";
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) return trimmed.slice(1, -1);
  return trimmed;
}

function colorPatchLine(line: string, theme: DiffTheme): string {
  if (line.startsWith("@@")) return theme.fg("accent", line);
  if (
    line.startsWith("diff --git ") ||
    line.startsWith("index ") ||
    line.startsWith("--- ") ||
    line.startsWith("+++ ") ||
    line.startsWith("new file mode ") ||
    line.startsWith("deleted file mode ") ||
    line.startsWith("old mode ") ||
    line.startsWith("new mode ") ||
    line.startsWith("similarity index ") ||
    line.startsWith("Binary files ")
  ) {
    return theme.fg("dim", line);
  }
  if (line.startsWith("+")) return theme.fg("success", line);
  if (line.startsWith("-")) return theme.fg("error", line);
  return line;
}

const ANSI_PATTERN = /\x1b\[[0-9;]*m/g;

function displayWidth(text: string): number {
  return [...text.replace(ANSI_PATTERN, "")].length;
}

function clipToWidth(text: string, maxWidth: number): string {
  if (displayWidth(text) <= maxWidth) return text;
  let width = 0;
  let output = "";
  let index = 0;
  while (index < text.length && width < maxWidth) {
    if (text[index] === "\x1b") {
      const end = text.indexOf("m", index);
      if (end === -1) break;
      output += text.slice(index, end + 1);
      index = end + 1;
      continue;
    }
    output += text[index];
    width++;
    index++;
  }
  return `${output}\x1b[0m`;
}

function padRow(theme: DiffTheme, innerWidth: number, content: string): string {
  const clipped = clipToWidth(content, innerWidth);
  const pad = " ".repeat(Math.max(0, innerWidth - displayWidth(clipped)));
  return `${theme.fg("border", "│")}${clipped}${pad}${theme.fg("border", "│")}`;
}

type OverlayInit = {
  tui: DiffTui;
  theme: DiffTheme;
  keybindings: DiffKeybindings;
  done: (result: boolean) => void;
  request: DiffConfirmRequest;
};

class DiffConfirmOverlay implements DiffComponent {
  private readonly opts: OverlayInit;
  private readonly head: string[];
  private readonly body: string[];
  private scroll = 0;

  constructor(opts: OverlayInit) {
    this.opts = opts;
    this.head = diffHeadLines(opts.request, opts.theme);
    this.body = diffBodyLines(opts.request, opts.theme);
  }

  render(width: number): string[] {
    const theme = this.opts.theme;
    const innerWidth = Math.max(4, width - 2);
    const viewport = this.viewport();
    this.scroll = clampScroll(this.scroll, this.body.length, viewport);
    const shown = windowRows(this.body, this.scroll, viewport);
    const range =
      this.body.length > viewport
        ? `lines ${this.scroll + 1}-${this.scroll + viewport}/${this.body.length}`
        : `${this.body.length} line${this.body.length === 1 ? "" : "s"}`;
    const edge = (text: string) => theme.fg("border", text);
    return [
      edge(`╭${"─".repeat(innerWidth)}╮`),
      ...this.head.map((line) => padRow(theme, innerWidth, ` ${line}`)),
      edge(`├${"─".repeat(innerWidth)}┤`),
      ...shown.map((line) => padRow(theme, innerWidth, line)),
      edge(`├${"─".repeat(innerWidth)}┤`),
      padRow(
        theme,
        innerWidth,
        theme.fg("dim", ` j/k scroll · space page · g/G ends · enter apply · esc cancel · ${range}`),
      ),
      edge(`╰${"─".repeat(innerWidth)}╯`),
    ];
  }

  invalidate(): void {
    // Stateless render: colors are resolved per frame from the current theme.
  }

  handleInput(data: string): void {
    const keys = this.opts.keybindings;
    if (keys.matches(data, "tui.select.confirm") || data === "y") {
      this.opts.done(true);
      return;
    }
    if (keys.matches(data, "tui.select.cancel") || data === "n" || data === "q" || data === "\x03") {
      this.opts.done(false);
      return;
    }
    if (keys.matches(data, "tui.select.up") || data === "k") {
      this.scrollTo(this.scroll - 1);
      return;
    }
    if (keys.matches(data, "tui.select.down") || data === "j") {
      this.scrollTo(this.scroll + 1);
      return;
    }
    if (keys.matches(data, "tui.select.pageUp") || data === "b") {
      this.scrollTo(this.scroll - this.pageSize());
      return;
    }
    if (keys.matches(data, "tui.select.pageDown") || data === " ") {
      this.scrollTo(this.scroll + this.pageSize());
      return;
    }
    if (data === "g") this.scrollTo(0);
    else if (data === "G") this.scrollTo(this.body.length);
  }

  private pageSize(): number {
    return Math.max(1, this.viewport() - 1);
  }

  private viewport(): number {
    return diffViewportRows(this.opts.tui.terminal?.rows ?? 32, this.head.length);
  }

  private scrollTo(next: number): void {
    const clamped = clampScroll(next, this.body.length, this.viewport());
    if (clamped === this.scroll) return;
    this.scroll = clamped;
    this.opts.tui.requestRender();
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
