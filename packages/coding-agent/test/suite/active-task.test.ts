import { fauxAssistantMessage, fauxToolCall } from "@earendil-works/pi-ai";
import type { Component, TUI } from "@earendil-works/pi-tui";
import { visibleWidth } from "@earendil-works/pi-tui";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import activeTaskExtension from "../../../../Chalice/ActiveTask/index.ts";
import { initTheme, theme } from "../../src/modes/interactive/theme/theme.ts";
import { stripAnsi } from "../../src/utils/ansi.ts";
import { createHarness, createTestUiContext, getToolResult, type Harness } from "./harness.ts";

describe("Current activity", () => {
	const harnesses: Harness[] = [];
	const widgets = new Set<Component & { dispose?(): void }>();

	beforeAll(() => initTheme("dark"));

	afterEach(() => {
		while (harnesses.length > 0) harnesses.pop()?.cleanup();
		for (const widget of widgets) widget.dispose?.();
		widgets.clear();
	});

	async function setup() {
		let widget: (Component & { dispose?(): void }) | undefined;
		const turnStarts: Array<string[] | undefined> = [];
		const promptStarts: Array<string[] | undefined> = [];
		const toolResults: Array<string[] | undefined> = [];
		const layouts: string[][][] = [];
		const render = (width = 80) => widget?.render(width).map(stripAnsi);
		const harness = await createHarness({
			tools: [],
			extensionFactories: [
				activeTaskExtension,
				(pi) => {
					// Registered after the extension, so this sees the state a new prompt starts with.
					pi.on("before_agent_start", () => {
						promptStarts.push(render());
					});
					pi.on("turn_start", () => {
						turnStarts.push(render());
					});
					pi.on("tool_result", () => {
						toolResults.push(render());
						layouts.push([1, 8, 18, 80].map((width) => render(width) ?? []));
					});
				},
			],
		});
		harnesses.push(harness);
		const uiContext = createTestUiContext({
			setWidget(key, content, options) {
				expect(key).toBe("active-task");
				widget?.dispose?.();
				if (typeof content === "function") {
					expect(options).toEqual({ placement: "aboveEditor" });
					widget = content({ requestRender: vi.fn() } as unknown as TUI, theme);
					widgets.add(widget);
				} else {
					expect(content).toBeUndefined();
					widget = undefined;
				}
			},
		});
		await harness.session.bindExtensions({ uiContext, mode: "tui" });
		return { harness, render, turnStarts, promptStarts, toolResults, layouts };
	}

	async function setActivity(harness: Harness, text: string) {
		harness.setResponses([
			fauxAssistantMessage(fauxToolCall("active_task", { text }), { stopReason: "toolUse" }),
			fauxAssistantMessage("done"),
		]);
		await harness.session.prompt("Continue working");
	}

	it("keeps the activity for the whole request and resets it on the next prompt", async () => {
		const { harness, render, turnStarts, promptStarts, toolResults } = await setup();
		expect(render()).toBeUndefined();
		await setActivity(harness, "Investigating session restoration");
		expect(toolResults).toEqual([["· Investigating session restoration ·"]]);
		// The activity set in the first turn is still there when the second turn starts.
		expect(promptStarts).toEqual([undefined]);
		expect(turnStarts).toEqual([undefined, ["· Investigating session restoration ·"]]);
		expect(render()).toBeUndefined();
	});

	it("starts a new request empty even when an earlier request set an activity", async () => {
		const { harness, render, promptStarts } = await setup();
		await setActivity(harness, "Verifying the fix");
		harness.setResponses([fauxAssistantMessage("Another answer")]);
		await harness.session.prompt("Quick question");
		expect(promptStarts).toEqual([undefined, undefined]);
		expect(render()).toBeUndefined();
	});

	it("normalizes whitespace and fits one terminal-width-aware line", async () => {
		const { harness, toolResults, layouts } = await setup();
		await setActivity(harness, "  Investigating\n\t日本語 session restoration  ");
		expect(getToolResult(harness, "active_task").details).toEqual({
			text: "Investigating 日本語 session restoration",
		});
		expect(toolResults).toEqual([["· Investigating 日本語 session restoration ·"]]);
		for (const [index, lines] of layouts[0]!.entries()) {
			const width = [1, 8, 18, 80][index]!;
			expect(lines).toHaveLength(1);
			expect(visibleWidth(lines[0] ?? "")).toBeLessThanOrEqual(width);
		}
	});

	it("clears the line with empty text", async () => {
		const { harness, render, toolResults } = await setup();
		await setActivity(harness, "Reading code");
		await setActivity(harness, "");
		expect(getToolResult(harness, "active_task").details).toEqual({ text: "" });
		expect(toolResults).toEqual([["· Reading code ·"], undefined]);
		expect(render()).toBeUndefined();
	});

	it("does not leak activity from another branch into the next request", async () => {
		const { harness, render, promptStarts } = await setup();
		await setActivity(harness, "Investigating");
		const firstLeaf = harness.sessionManager.getLeafId();
		expect(firstLeaf).not.toBeNull();
		await setActivity(harness, "Verifying");
		await harness.session.navigateTree(firstLeaf!, { summarize: false });
		expect(render()).toBeUndefined();
		await harness.session.reload();
		expect(render()).toBeUndefined();

		const before = promptStarts.length;
		harness.setResponses([fauxAssistantMessage("done")]);
		await harness.session.prompt("Resume work");
		expect(promptStarts[before]).toBeUndefined();
	});

	it("works without UI and keeps the legacy todo state untouched", async () => {
		const harness = await createHarness({ tools: [], extensionFactories: [activeTaskExtension] });
		harnesses.push(harness);
		harness.sessionManager.appendCustomEntry("todo-state", {
			todos: [{ id: 1, text: "Old", done: false }],
			nextId: 2,
		});
		await harness.session.bindExtensions({});
		await setActivity(harness, "Reading code");
		expect(getToolResult(harness, "active_task").details).toEqual({ text: "Reading code" });
		expect(harness.sessionManager.getBranch()).toContainEqual(
			expect.objectContaining({
				type: "custom",
				customType: "active-task",
				data: "Reading code",
			}),
		);
	});

	it("includes activity guidance only while the tool is active, without TODO instructions", async () => {
		const prompts: string[] = [];
		const harness = await createHarness({
			tools: [],
			extensionFactories: [
				activeTaskExtension,
				(pi) => {
					pi.on("before_agent_start", (event) => {
						prompts.push(event.systemPrompt);
					});
				},
			],
		});
		harnesses.push(harness);
		harness.setResponses([fauxAssistantMessage("done"), fauxAssistantMessage("done")]);
		harness.session.setActiveToolsByName([]);
		await harness.session.prompt("Quick answer");
		harness.session.setActiveToolsByName(["active_task"]);
		await harness.session.prompt("Investigate");
		expect(prompts[0]).not.toContain("Use active_task");
		expect(prompts[1]).toContain("Use active_task when starting meaningful work");
		expect(prompts[1]).toContain("resets at the start of every new prompt");
		expect(prompts[1]).toContain("Skip updates for trivial answers");
		expect(prompts[1]).not.toContain("Use todo proactively");
		expect(prompts[1]).not.toContain("user-visible TODO list");
	});
});
