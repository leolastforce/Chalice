import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import type { ExtensionAPI, ToolResultEvent, ToolResultEventResult } from "@earendil-works/pi-coding-agent";
import { DEFAULT_MAX_BYTES } from "@earendil-works/pi-coding-agent";
import { digestText, digestToolResult, NotableLineCollector } from "../digest.ts";
import outputDigestExtension from "../index.ts";

const workDir = mkdtempSync(join(tmpdir(), "chalice-output-digest-"));
after(() => rmSync(workDir, { recursive: true, force: true }));

function lines(count: number, render: (line: number) => string): string {
	return Array.from({ length: count }, (_, index) => render(index + 1)).join("\n");
}

function tailLines(text: string, count: number): string {
	return text.split("\n").slice(-count).join("\n");
}

describe("NotableLineCollector", () => {
	it("tracks line numbers across chunk boundaries and strips ANSI escapes", () => {
		const collector = new NotableLineCollector();
		collector.push("ok\nfirst ");
		collector.push("line\n\u001b[31mFAIL\u001b[0m src/a.test.ts\nTests: 3 passed, 1 fai");
		collector.push("led\n");
		collector.finish();

		assert.deepEqual(collector.inRange(1, 10), [
			{ line: 3, text: "FAIL src/a.test.ts" },
			{ line: 4, text: "Tests: 3 passed, 1 failed" },
		]);
		assert.equal(collector.total, 2);
	});
});

describe("digestText", () => {
	it("returns small text unchanged", () => {
		assert.equal(digestText("a\nb").truncated, false);
	});

	it("keeps raw byte ranges for a single huge line", () => {
		const text = `{"data":"${"x".repeat(200_000)}"}`;
		const digest = digestText(text);

		assert.equal(digest.truncated, true);
		assert.equal(digest.content.startsWith('{"data":"xxx'), true);
		assert.equal(digest.content.endsWith('xxx"}'), true);
		assert.equal(digest.content.includes("omitted] ..."), true);
		assert.ok(Buffer.byteLength(digest.content, "utf-8") <= DEFAULT_MAX_BYTES);
	});
});

describe("digestToolResult", () => {
	it("digests oversized content and saves the full text", async () => {
		const text = lines(20_000, (line) => (line === 9_000 ? "ERROR: database connection refused" : `row ${line}`));
		const result = await digestToolResult({
			toolName: "dump",
			content: [{ type: "text", text }],
			tempDir: workDir,
		});
		assert.ok(result);

		const output = result.content.map((block) => (block.type === "text" ? block.text : "")).join("");
		assert.ok(Buffer.byteLength(output, "utf-8") < DEFAULT_MAX_BYTES + 1024);
		assert.ok(output.includes("row 1\n"));
		assert.ok(output.includes("row 20000"));
		assert.ok(output.includes("9000: ERROR: database connection refused"));
		assert.ok(output.includes(`Full output: ${result.guard.fullOutputPath}`));
		assert.equal(result.guard.totalLines, 20_000);
		assert.equal(readFileSync(result.guard.fullOutputPath!, "utf-8"), text);
	});

	it("leaves content within the limits untouched", async () => {
		const text = lines(100, (line) => `row ${line}`);
		assert.equal(await digestToolResult({ toolName: "small", content: [{ type: "text", text }] }), undefined);
	});

	it("reuses a tools full-output file and preserves the exit status footer", async () => {
		const full = lines(12_000, (line) => {
			if (line === 1) return "> vitest run";
			if (line === 6_000) return "AssertionError: expected 1 to be 2";
			return `test ${line} ok`;
		});
		const path = join(workDir, "bash-full.log");
		writeFileSync(path, full, "utf-8");
		const content = `${tailLines(full, 60)}\n\n[Showing lines 11941-12000 of 12000. Full output: ${path}]\n\nCommand exited with code 1`;

		const result = await digestToolResult({
			toolName: "bash",
			content: [{ type: "text", text: content }],
			fullOutputPath: path,
			tempDir: workDir,
		});
		assert.ok(result);

		const output = result.content.map((block) => (block.type === "text" ? block.text : "")).join("");
		assert.ok(output.startsWith("> vitest run"));
		assert.ok(output.includes("6000: AssertionError: expected 1 to be 2"));
		assert.ok(output.endsWith("Command exited with code 1"));
		assert.equal(result.guard.fullOutputPath, path);
		assert.equal(result.guard.totalLines, 12_000);
	});

	it("does not digest a result that already keeps the output head", async () => {
		const full = lines(12_000, (line) => `test ${line} ok`);
		const path = join(workDir, "already-digested.log");
		writeFileSync(path, full, "utf-8");
		const digest = digestText(full);
		const content = `${digest.content}\n\n[Showing lines 1-800 and 11800-12000 of 12000. Full output: ${path}]`;

		assert.equal(
			await digestToolResult({
				toolName: "bash",
				content: [{ type: "text", text: content }],
				fullOutputPath: path,
			}),
			undefined,
		);
	});

	it("falls back to the result content when the full-output file is missing", async () => {
		const text = lines(20_000, (line) => (line === 9_000 ? "ERROR: vanished file" : `row ${line}`));
		const result = await digestToolResult({
			toolName: "bash",
			content: [{ type: "text", text }],
			fullOutputPath: join(workDir, "missing.log"),
			tempDir: workDir,
		});
		assert.ok(result);
		assert.equal(result.guard.totalLines, 20_000);
		assert.notEqual(result.guard.fullOutputPath, join(workDir, "missing.log"));
	});

	it("keeps image blocks when it replaces text", async () => {
		const text = lines(20_000, (line) => `row ${line}`);
		const image = { type: "image" as const, data: "eA==", mimeType: "image/png" };
		const result = await digestToolResult({
			toolName: "mixed",
			content: [{ type: "text", text }, image],
			tempDir: workDir,
		});
		assert.ok(result);
		assert.deepEqual(result.content.at(-1), image);
	});
});

describe("tool_result handler", () => {
	it("replaces oversized content, merges details, and keeps structured content", async () => {
		type Handler = (event: ToolResultEvent) => Promise<ToolResultEventResult | undefined>;
		let handler: Handler | undefined;
		const pi = {
			on(event: string, registered: Handler) {
				assert.equal(event, "tool_result");
				handler = registered;
				return () => {};
			},
		} as unknown as ExtensionAPI;
		outputDigestExtension(pi);
		assert.ok(handler);

		const structuredContent = { output: "machine readable", truncated: false };
		const result = await handler({
			type: "tool_result",
			toolName: "dump",
			toolCallId: "call-1",
			input: {},
			content: [{ type: "text", text: lines(20_000, (line) => `row ${line}`) }],
			details: { source: "dump" },
			structuredContent,
			isError: false,
		});
		assert.ok(result);

		const details = result.details as { source: string; outputGuard: { totalLines: number } };
		assert.equal(details.source, "dump");
		assert.equal(details.outputGuard.totalLines, 20_000);
		assert.deepEqual(result.structuredContent, structuredContent);
	});

	it("leaves small results untouched", async () => {
		type Handler = (event: ToolResultEvent) => Promise<ToolResultEventResult | undefined>;
		let handler: Handler | undefined;
		const pi = {
			on(_event: string, registered: Handler) {
				handler = registered;
				return () => {};
			},
		} as unknown as ExtensionAPI;
		outputDigestExtension(pi);
		assert.ok(handler);

		assert.equal(
			await handler({
				type: "tool_result",
				toolName: "read",
				toolCallId: "call-2",
				input: {},
				content: [{ type: "text", text: "small\nresult" }],
				details: undefined,
				isError: false,
			}),
			undefined,
		);
	});

	it("does not process a result that already has outputGuard", async () => {
		type Handler = (event: ToolResultEvent) => Promise<ToolResultEventResult | undefined>;
		let handler: Handler | undefined;
		const pi = {
			on(_event: string, registered: Handler) {
				handler = registered;
				return () => {};
			},
		} as unknown as ExtensionAPI;
		outputDigestExtension(pi);
		assert.ok(handler);

		assert.equal(
			await handler({
				type: "tool_result",
				toolName: "dump",
				toolCallId: "call-3",
				input: {},
				content: [{ type: "text", text: lines(20_000, (line) => `row ${line}`) }],
				details: { outputGuard: { totalLines: 20_000, totalBytes: 100_000 } },
				isError: false,
			}),
			undefined,
		);
	});
});
