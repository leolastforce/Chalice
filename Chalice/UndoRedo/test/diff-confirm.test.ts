import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  type DiffConfirmContext,
  type DiffConfirmRequest,
  type DiffConfirmUi,
  type SnapshotDiff,
  clampScroll,
  confirmRestore,
  diffBodyLines,
  diffHeadLines,
  diffViewportRows,
  summaryText,
  summaryTitle,
  windowRows,
} from "../src/diff-confirm.ts";

const plainTheme = {
  fg: (_color: string, text: string) => text,
  bold: (text: string) => text,
};

function diff(overrides: Partial<SnapshotDiff> = {}): SnapshotDiff {
  return {
    files: [{ path: "src/a.ts", additions: 12, deletions: 4, binary: false }],
    patch: [
      "diff --git a/src/a.ts b/src/a.ts",
      "index 1111111..2222222 100644",
      "--- a/src/a.ts",
      "+++ b/src/a.ts",
      "@@ -1,2 +1,3 @@",
      "-const next = 2;",
      "+const next = 1;",
      " }",
      "",
    ].join("\n"),
    additions: 1,
    deletions: 1,
    skipped: false,
    ...overrides,
  };
}

function request(overrides: Partial<DiffConfirmRequest> = {}): DiffConfirmRequest {
  return { action: "Undo", prompt: "fix the parser\nsecond line", diff: diff(), ...overrides };
}

function fakeContext(result: boolean, hasUI = true): DiffConfirmContext {
  return {
    hasUI,
    ui: {
      custom: (async () => result) as DiffConfirmUi["custom"],
      confirm: async () => result,
      notify: () => {},
      theme: plainTheme,
    },
  };
}

describe("summary", () => {
  it("shows the action, file count and line counts", () => {
    assert.equal(summaryTitle(request()), "Undo · 1 file · +1/-1");
  });

  it("drops line counts when nothing textual changed", () => {
    assert.equal(summaryTitle(request({ diff: diff({ additions: 0, deletions: 0 }) })), "Undo · 1 file");
  });

  it("lists files for the oversized fallback dialog", () => {
    const text = summaryText(request({ diff: diff({ skipped: true }) }));
    assert.match(text, /src\/a\.ts/);
    assert.match(text, /too large to preview/);
  });
});

describe("diffHeadLines", () => {
  it("keeps the first prompt line only", () => {
    const head = diffHeadLines(request(), plainTheme);
    assert.deepEqual(head, ["Undo · 1 file · +1/-1", '"fix the parser"']);
  });

  it("omits the prompt line when the request has none", () => {
    assert.deepEqual(diffHeadLines(request({ prompt: undefined }), plainTheme), ["Undo · 1 file · +1/-1"]);
  });
});

describe("diffBodyLines", () => {
  it("renders file rows and the reverse patch", () => {
    const body = diffBodyLines(request(), plainTheme);
    assert.equal(body[0], "  modify src/a.ts +12/-4");
    assert.ok(body.includes("-const next = 2;"));
    assert.ok(body.includes("+const next = 1;"));
  });

  it("labels files the restore would create and delete", () => {
    const patch = [
      "diff --git a/old.ts b/old.ts",
      "deleted file mode 100644",
      "index 1111111..0000000",
      "--- a/old.ts",
      "+++ /dev/null",
      "@@ -1 +0,0 @@",
      "-gone",
      "diff --git a/fresh.ts b/fresh.ts",
      "new file mode 100644",
      "index 0000000..1111111",
      "--- /dev/null",
      "+++ b/fresh.ts",
      "@@ -0,0 +1 @@",
      "+added",
      "",
    ].join("\n");
    const body = diffBodyLines(
      request({
        diff: diff({
          files: [
            { path: "old.ts", additions: 0, deletions: 1, binary: false },
            { path: "fresh.ts", additions: 1, deletions: 0, binary: false },
          ],
          patch,
        }),
      }),
      plainTheme,
    );
    assert.equal(body[0], "  delete old.ts +0/-1");
    assert.equal(body[1], "  create fresh.ts +1/-0");
  });

  it("marks binary files without line counts", () => {
    const body = diffBodyLines(
      request({
        diff: diff({
          files: [{ path: "logo.png", additions: 0, deletions: 0, binary: true }],
          patch: "diff --git a/logo.png b/logo.png\nBinary files a/logo.png and b/logo.png differ\n",
        }),
      }),
      plainTheme,
    );
    assert.equal(body[0], "  binary logo.png");
  });

  it("explains a skipped patch instead of rendering one", () => {
    const body = diffBodyLines(request({ diff: diff({ skipped: true, patch: "" }) }), plainTheme);
    assert.ok(body.some((line) => line.includes("too large to preview")));
  });

  it("notes an empty patch", () => {
    const body = diffBodyLines(request({ diff: diff({ patch: "" }) }), plainTheme);
    assert.equal(body[body.length - 1], "  No textual changes.");
  });
});

describe("scrolling", () => {
  it("clamps at both ends", () => {
    assert.equal(clampScroll(-3, 100, 10), 0);
    assert.equal(clampScroll(1000, 100, 10), 90);
    assert.equal(clampScroll(4000, 8, 10), 0);
    assert.equal(clampScroll(Number.NaN, 100, 10), 0);
  });

  it("returns exactly one viewport of rows", () => {
    const body = Array.from({ length: 50 }, (_, index) => `line ${index}`);
    assert.deepEqual(windowRows(body, 0, 3), ["line 0", "line 1", "line 2"]);
    assert.deepEqual(windowRows(body, 48, 3), ["line 47", "line 48", "line 49"]);
    assert.deepEqual(windowRows(["only"], 0, 2), ["only", ""]);
  });

  it("keeps the whole box inside the terminal", () => {
    assert.equal(diffViewportRows(40, 2) + 2 + 5 + 2 <= 40, true);
    assert.equal(diffViewportRows(200, 2), 40);
    assert.equal(diffViewportRows(10, 2), 3);
  });
});

describe("confirmRestore", () => {
  it("applies without asking when there is no UI", async () => {
    assert.equal(await confirmRestore(fakeContext(false, false), request()), true);
  });

  it("applies without asking when nothing would be written", async () => {
    const empty = request({ diff: diff({ files: [], additions: 0, deletions: 0, patch: "" }) });
    assert.equal(await confirmRestore(fakeContext(false), empty), true);
  });

  it("returns the overlay answer", async () => {
    assert.equal(await confirmRestore(fakeContext(true), request()), true);
    assert.equal(await confirmRestore(fakeContext(false), request()), false);
  });

  it("uses the plain dialog for a skipped patch", async () => {
    const accepted = await confirmRestore(fakeContext(true), request({ diff: diff({ skipped: true }) }));
    assert.equal(accepted, true);
  });

  it("fails open when the overlay throws", async () => {
    const ctx: DiffConfirmContext = {
      hasUI: true,
      ui: {
        custom: (async () => {
          throw new Error("no tty");
        }) as DiffConfirmUi["custom"],
        confirm: async () => false,
        notify: () => {},
        theme: plainTheme,
      },
    };
    assert.equal(await confirmRestore(ctx, request()), true);
  });
});

type TestOverlay = { render(width: number): string[]; handleInput(data: string): void };

const keyTokens = {
  confirm: "\u0000confirm",
  cancel: "\u0000cancel",
  up: "\u0000up",
  down: "\u0000down",
  pageUp: "\u0000pageup",
  pageDown: "\u0000pagedown",
};

const keyTokenFor: Record<string, string> = {
  "tui.select.confirm": keyTokens.confirm,
  "tui.select.cancel": keyTokens.cancel,
  "tui.select.up": keyTokens.up,
  "tui.select.down": keyTokens.down,
  "tui.select.pageUp": keyTokens.pageUp,
  "tui.select.pageDown": keyTokens.pageDown,
};

const fakeKeybindings = {
  matches: (data: string, keybinding: string) => {
    if (keyTokenFor[keybinding] === data) return true;
    // Mirror the defaults the real keybindings resolve: enter confirms, escape cancels.
    if (keybinding === "tui.select.confirm") return data === "\r";
    if (keybinding === "tui.select.cancel") return data === "\u001b";
    return false;
  },
};

function plainWidth(text: string): number {
  return [...text.replace(/\x1b\[[0-9;]*m/g, "")].length;
}

/** Creates the real overlay through confirmRestore and exposes it for rendering and input. */
function overlayHarness(request: DiffConfirmRequest, rows = 30) {
  let overlay: TestOverlay | undefined;
  const context: DiffConfirmContext = {
    hasUI: true,
    ui: {
      custom: ((
        factory: (
          tui: { terminal: { rows: number }; requestRender: () => void },
          theme: typeof plainTheme,
          keybindings: typeof fakeKeybindings,
          done: (result: boolean) => void,
        ) => TestOverlay,
      ) =>
        new Promise<boolean>((resolve) => {
          overlay = factory({ terminal: { rows }, requestRender: () => {} }, plainTheme, fakeKeybindings, resolve);
        })) as DiffConfirmUi["custom"],
      confirm: async () => false,
      notify: () => {},
      theme: plainTheme,
    },
  };
  const answer = confirmRestore(context, request);
  const get = (): TestOverlay => {
    if (!overlay) throw new Error("overlay was not created");
    return overlay;
  };
  return { answer, overlay: get };
}

function patchWithLines(count: number): string {
  const lines = ["diff --git a/src/a.ts b/src/a.ts", "--- a/src/a.ts", "+++ b/src/a.ts", "@@ -1,1 +1,1 @@"];
  for (let index = 0; index < count; index++) lines.push(`-old ${index}`, `+new ${index}`);
  return `${lines.join("\n")}\n`;
}

describe("overlay", () => {
  it("renders a viewport that fits the terminal", async () => {
    const { answer, overlay } = overlayHarness(request(), 30);
    const lines = overlay().render(80);

    assert.ok(lines.length <= 30);
    assert.match(lines[0] ?? "", /^╭─+╮$/);
    assert.match(lines[lines.length - 1] ?? "", /^╰─+╯$/);
    assert.ok(lines.some((line) => line.includes("Undo · 1 file · +1/-1")));
    assert.ok(lines.some((line) => line.includes("+const next = 1;")));
    assert.ok(lines.every((line) => plainWidth(line) <= 80));

    overlay().handleInput("y");
    assert.equal(await answer, true);
  });

  it("scrolls the patch while keeping the header and footer in place", async () => {
    const big = diff({ patch: patchWithLines(40), additions: 40, deletions: 40 });
    const { answer, overlay } = overlayHarness(request({ diff: big }), 24);
    const render = () => overlay().render(80);

    const first = render();
    assert.ok(first.some((line) => line.includes("-old 0")));
    assert.ok(!first.some((line) => line.includes("-old 39")));
    assert.ok(first.some((line) => line.includes("Undo · 1 file")));

    overlay().handleInput(keyTokens.down);
    assert.notEqual(render().join("\n"), first.join("\n"));

    overlay().handleInput("G");
    const bottom = render();
    assert.ok(bottom.some((line) => line.includes("+new 39")));
    assert.ok(bottom.some((line) => line.includes("Undo · 1 file")));
    assert.ok(bottom.some((line) => line.includes("esc cancel")));

    overlay().handleInput("g");
    assert.ok(render().some((line) => line.includes("-old 0")));

    overlay().handleInput(keyTokens.pageDown);
    assert.ok(!render().some((line) => line.includes("-old 0")));

    overlay().handleInput("n");
    assert.equal(await answer, false);
  });

  it("answers on confirm, y, n, escape and ctrl+c", async () => {
    const cases: Array<[string, boolean]> = [
      [keyTokens.confirm, true],
      ["y", true],
      [keyTokens.cancel, false],
      ["n", false],
      ["\u001b", false],
      ["\u0003", false],
    ];
    for (const [key, expected] of cases) {
      const { answer, overlay } = overlayHarness(request());
      overlay().handleInput(key);
      assert.equal(await answer, expected, `key ${JSON.stringify(key)}`);
    }
  });

  it("clips long patch lines without dropping the box edges", async () => {
    const long = "x".repeat(300);
    const { answer, overlay } = overlayHarness(
      request({ diff: diff({ patch: `diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@\n-${long}\n+${long}\n` }) }),
      30,
    );
    const lines = overlay().render(60);

    assert.ok(lines.every((line) => plainWidth(line) <= 60));
    assert.ok(lines.slice(1, -1).every((line) => plainWidth(line) === 60));

    overlay().handleInput("n");
    assert.equal(await answer, false);
  });
});
