import type { ExtensionAPI, ExtensionContext, ReadonlyFooterDataProvider } from "@earendil-works/pi-coding-agent";
import {
	CHALICE_SETTINGS_EVENT,
	type ChaliceSettingsSection,
	readChaliceSettings,
	registerChaliceSettingsSection,
	STATUS_LINE_SEGMENTS,
	type StatusLineSegmentKey,
} from "@leolastforce/chalice-shared";
import { StatusFooterComponent } from "./footer.ts";
import { formatCwd, readGitBranch } from "./git.ts";
import { StatusLineComponent, type ModeState, type StatusLineSnapshot, parseModeState } from "./status-line.ts";

const WIDGET_KEY = "chalice-status-line";
/** Emitted by the permission-modes extension whenever the active chalice mode changes. */
const MODE_EVENT = "chalice:mode-state";

const SEGMENT_LABELS: Record<StatusLineSegmentKey, string> = {
	mode: "Mode badge",
	cwd: "Directory",
	branch: "Git branch",
	model: "Model",
	cost: "Cost",
	context: "Context percent",
	contextWindow: "Context window",
	index: "Code index",
};

const STATUS_LINE_SECTION: ChaliceSettingsSection = {
	id: "status-line",
	title: "Status line",
	description: "The line below the editor, and the footer statuses below it.",
	order: 30,
	items: [
		{
			id: "enabled",
			type: "boolean",
			key: "statusLine.enabled",
			label: "Show status line",
			defaultValue: true,
		},
		{
			id: "layout",
			type: "enum",
			key: "statusLine.layout",
			label: "Layout",
			options: [
				{ value: "left", label: "Left" },
				{ value: "center", label: "Center" },
				{ value: "right", label: "Right" },
			],
			defaultValue: "left",
		},
		{
			id: "default-footer",
			type: "boolean",
			key: "statusLine.defaultFooter",
			label: "Use Pi footer",
			description: "Use Pi's built-in footer, which repeats cwd, context and model. Extension statuses (including the code index) render there instead, so the index segment drops out of the status line.",
			defaultValue: false,
		},
		...STATUS_LINE_SEGMENTS.map((key) => ({
			id: `segment-${key}`,
			type: "boolean" as const,
			key: `statusLine.segments.${key}`,
			label: SEGMENT_LABELS[key],
			defaultValue: true,
		})),
	],
};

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
	mode: () => ModeState | undefined,
	cost: () => number,
	statuses: () => ReadonlyMap<string, string> | undefined,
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
			indexStatus: statuses()?.get("code-index"),
		};
	};
}

export default function statusLineExtension(pi: ExtensionAPI): void {
	let modeState: ModeState | undefined;
	let requestRender: (() => void) | undefined;
	let latestCtx: ExtensionContext | undefined;
	/** Footer provider, captured from our own footer factory: it owns setStatus() texts. */
	let latestFooterData: ReadonlyFooterDataProvider | undefined;
	const costCache: CostCache = { entryCount: -1, total: 0 };

	const apply = (ctx: ExtensionContext): void => {
		if (ctx.mode !== "tui") return;
		const { statusLine } = readChaliceSettings(ctx);
		if (!statusLine.enabled) {
			requestRender = undefined;
			ctx.ui.setWidget(WIDGET_KEY, undefined);
			ctx.ui.setFooter(undefined);
			latestFooterData = undefined;
			return;
		}
		const snapshot = createSnapshot(
			ctx,
			() => modeState,
			() => sessionCost(ctx, costCache),
			() => latestFooterData?.getExtensionStatuses(),
		);
		ctx.ui.setWidget(
			WIDGET_KEY,
			(tui, theme) => {
				requestRender = () => tui.requestRender();
				return new StatusLineComponent(theme, snapshot, {
					layout: statusLine.layout,
					segments: statusLine.segments,
				});
			},
			{ placement: "belowEditor" },
		);
		if (statusLine.defaultFooter) {
			ctx.ui.setFooter(undefined);
			latestFooterData = undefined;
		} else {
			// Pi's built-in footer repeats cwd/context/model. Replace it, but keep extension statuses.
			const consumed = statusLine.segments.index === false ? [] : ["code-index"];
			ctx.ui.setFooter((_tui, theme, footerData) => {
				latestFooterData = footerData;
				return new StatusFooterComponent(theme, footerData, consumed);
			});
		}
	};

	registerChaliceSettingsSection(pi, STATUS_LINE_SECTION);

	pi.events.on(MODE_EVENT, (value) => {
		modeState = parseModeState(value);
		requestRender?.();
	});

	pi.on("session_start", (_event, ctx) => {
		latestCtx = ctx;
		apply(ctx);
	});

	pi.events.on(CHALICE_SETTINGS_EVENT, () => {
		if (latestCtx) apply(latestCtx);
	});

	pi.on("session_shutdown", (_event, ctx) => {
		latestCtx = undefined;
		latestFooterData = undefined;
		requestRender = undefined;
		ctx.ui.setWidget(WIDGET_KEY, undefined);
		ctx.ui.setFooter(undefined);
	});
}
