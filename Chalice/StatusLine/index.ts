import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { StatusFooterComponent } from "./footer.ts";
import { formatCwd, readGitBranch } from "./git.ts";
import { readStatusLineSettings } from "./settings.ts";
import { StatusLineComponent, type StatusLineSnapshot } from "./status-line.ts";

const WIDGET_KEY = "chalice-status-line";
/** Emitted by the permission-modes extension whenever the active chalice mode changes. */
const MODE_EVENT = "chalice:mode-state";

interface CostCache {
	entryCount: number;
	total: number;
}

/**
 * Session cost, summed from usage entries. Entries are append-only, so the result only has to be
 * recomputed when the entry count changes.
 */
function sessionCost(ctx: ExtensionContext, cache: CostCache): number {
	const entries = ctx.sessionManager.getEntries();
	if (entries.length === cache.entryCount) return cache.total;
	let total = 0;
	for (const entry of entries) {
		if (entry === null || typeof entry !== "object") continue;
		const record = entry as { type?: unknown; usage?: unknown; message?: unknown };
		const usage = record.type === "message" ? (record.message as { usage?: unknown } | undefined)?.usage : record.usage;
		const cost = (usage as { cost?: { total?: unknown } } | undefined)?.cost?.total;
		if (typeof cost === "number") total += cost;
	}
	cache.entryCount = entries.length;
	cache.total = total;
	return total;
}

function createSnapshot(
	ctx: ExtensionContext,
	mode: () => string | undefined,
	cost: () => number,
): () => StatusLineSnapshot {
	return () => {
		const usage = ctx.getContextUsage();
		const model = ctx.model;
		return {
			mode: mode(),
			cwd: formatCwd(ctx.cwd, process.env.HOME),
			branch: readGitBranch(ctx.cwd),
			modelId: model?.id,
			thinkingLevel: model?.reasoning ? ctx.thinkingLevel : undefined,
			cost: cost(),
			contextPercent: usage?.percent ?? undefined,
			contextWindow: usage?.contextWindow ?? model?.contextWindow,
		};
	};
}

export default function statusLineExtension(pi: ExtensionAPI): void {
	let modeName: string | undefined;
	let requestRender: (() => void) | undefined;
	const costCache: CostCache = { entryCount: -1, total: 0 };

	pi.events.on(MODE_EVENT, (value) => {
		modeName = typeof value === "string" ? value : undefined;
		requestRender?.();
	});

	pi.on("session_start", (_event, ctx) => {
		if (ctx.mode !== "tui") return;
		const settings = readStatusLineSettings();
		if (settings.enabled === false) return;
		const snapshot = createSnapshot(
			ctx,
			() => modeName,
			() => sessionCost(ctx, costCache),
		);
		ctx.ui.setWidget(
			WIDGET_KEY,
			(tui, theme) => {
				requestRender = () => tui.requestRender();
				return new StatusLineComponent(theme, snapshot, { layout: settings.layout, segments: settings.segments });
			},
			{ placement: "belowEditor" },
		);
		// Pi's built-in footer repeats cwd/context/model. Replace it, but keep extension statuses.
		if (settings.defaultFooter !== true) {
			ctx.ui.setFooter((_tui, theme, footerData) => new StatusFooterComponent(theme, footerData));
		}
	});

	pi.on("session_shutdown", (_event, ctx) => {
		requestRender = undefined;
		ctx.ui.setWidget(WIDGET_KEY, undefined);
		ctx.ui.setFooter(undefined);
	});
}
