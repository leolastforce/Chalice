import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { IndexEstimate, RuntimeStatus } from "./types.ts";

export function updateFooter(ctx: ExtensionContext, status: RuntimeStatus): void {
	const t = ctx.ui.theme;
	let text: string;
	switch (status.state) {
		case "off":
			text = t.fg("dim", "off");
			break;
		case "not-indexed":
			text = t.fg("warning", "not indexed");
			break;
		case "indexing": {
			const progress = status.filesTotal ? ` ${status.filesDone ?? 0}/${status.filesTotal}` : "";
			const chunks = status.chunks !== undefined ? ` ${status.chunks} chunks` : "";
			text = t.fg("accent", `indexing${progress}${chunks}`);
			break;
		}
		case "ready":
			text = t.fg("success", `ready${status.chunks !== undefined ? ` ${status.chunks} chunks` : ""}`);
			break;
		case "stale":
			text = t.fg("warning", `stale${status.message ? ` ${status.message}` : ""}`);
			break;
		case "bulk-pending":
			text = t.fg("warning", status.message ?? "changes pending · run /index update");
			break;
		case "error":
			text = t.fg("error", "error");
			break;
	}
	ctx.ui.setStatus("code-index", text);
}

export function estimateText(estimate: IndexEstimate): string {
	const cost = estimate.estimatedCost === undefined ? "unknown" : `$${estimate.estimatedCost.toFixed(4)}`;
	return [`Index estimate:`, `- files: ${estimate.files}`, `- chunks: ${estimate.chunks}`, `- estimated input tokens: ${estimate.estimatedTokens.toLocaleString()}`, `- model: ${estimate.model}`, `- estimated cost: ${cost}`].join("\n");
}

export async function confirmEstimate(ctx: ExtensionContext, estimate: IndexEstimate, shouldConfirm: boolean): Promise<boolean> {
	if (!ctx.hasUI) return true;
	if (!shouldConfirm) return true;
	return ctx.ui.confirm("Confirm code indexing", `${estimateText(estimate)}\n\nSource code will be sent to the configured embedding provider unless using a local preset. Proceed?`);
}
