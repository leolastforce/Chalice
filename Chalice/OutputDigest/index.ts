import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { digestToolResult, type ToolOutputGuardInfo } from "./digest.ts";

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Tools that save their full output (bash on stock Pi and the fork) expose this in details. */
function fullOutputPathOf(details: unknown): string | undefined {
	if (!isRecord(details)) return undefined;
	const path = details.fullOutputPath;
	return typeof path === "string" && path.length > 0 ? path : undefined;
}

function withGuard(details: unknown, guard: ToolOutputGuardInfo): Record<string, unknown> | undefined {
	if (details === undefined) return { outputGuard: guard };
	if (isRecord(details)) return { ...details, outputGuard: guard };
	return undefined;
}

export default function outputDigestExtension(pi: ExtensionAPI): void {
	pi.on("tool_result", async (event) => {
		// Guard against the same result being processed twice (built-in plus installed copy).
		if (isRecord(event.details) && isRecord(event.details.outputGuard)) return undefined;

		const result = await digestToolResult({
			toolName: event.toolName,
			content: event.content,
			fullOutputPath: fullOutputPathOf(event.details),
		});
		if (!result) return undefined;

		const details = withGuard(event.details, result.guard);
		return {
			content: result.content,
			...(details ? { details } : {}),
			// Replacing content drops structured content unless it is returned again. The digest only
			// changes the display text, so tools with an output schema keep their machine-readable result.
			...(event.structuredContent === undefined ? {} : { structuredContent: event.structuredContent }),
		};
	});
}
