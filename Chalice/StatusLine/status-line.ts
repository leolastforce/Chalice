import type { Theme, ThemeColor } from "@earendil-works/pi-coding-agent";
import { type Component, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import type { StatusLineLayout, StatusLineSegmentKey } from "@leolastforce/chalice-shared";

export type { StatusLineSegmentKey };

export interface StatusLineSegment {
	key: StatusLineSegmentKey;
	/** Plain text, used by callers that need a width without styling. */
	text: string;
	styled: string;
	color: ThemeColor;
}

/** One workflow option in the status-line mode badge. */
export interface ModeOption {
	name: string;
	label: string;
}

/** Structured mode badge emitted by the permission-modes extension. */
export interface ModeBadge {
	workflow: string;
	options: ModeOption[];
	policy: string;
	policyLabel: string;
}

/** Structured payload, or a legacy plain mode label string. */
export type ModeState = ModeBadge | string;

/** Validate and normalize the `chalice:mode-state` event payload. */
export function parseModeState(value: unknown): ModeState | undefined {
	if (typeof value === "string") return value;
	if (!value || typeof value !== "object") return undefined;
	const record = value as Record<string, unknown>;
	if (typeof record.workflow !== "string" || typeof record.policy !== "string" || typeof record.policyLabel !== "string") return undefined;
	if (!Array.isArray(record.options)) return undefined;
	const options: ModeOption[] = [];
	for (const raw of record.options) {
		if (!raw || typeof raw !== "object") continue;
		const option = raw as Record<string, unknown>;
		if (typeof option.name === "string" && typeof option.label === "string") {
			options.push({ name: option.name, label: option.label });
		}
	}
	if (options.length === 0) return undefined;
	return { workflow: record.workflow, options, policy: record.policy, policyLabel: record.policyLabel };
}

export interface StatusLineSnapshot {
	mode?: ModeState;
	cwd: string;
	branch?: string;
	modelId?: string;
	thinkingLevel?: string;
	cost: number;
	contextPercent?: number;
	contextWindow?: number;
	/** Code index status reported by the index extension through ctx.ui.setStatus(). */
	indexStatus?: string;
}

export interface StatusLineOptions {
	layout?: StatusLineLayout;
	segments?: Record<string, boolean>;
}

/** Display labels for chalice modes whose config name is not simply title-cased. */
const MODE_LABELS: Record<string, string> = { yolo: "YOLO" };

function modeLabel(value: string): string {
	const known = MODE_LABELS[value.toLowerCase()];
	if (known) return known;
	return value.charAt(0).toUpperCase() + value.slice(1);
}

/** Build the mode badge segment: workflow options (● active / ○ inactive) and the policy. */
function modeSegment(mode: ModeState, theme: Theme): StatusLineSegment {
	if (typeof mode === "string") {
		const label = modeLabel(mode);
		return { key: "mode", text: label, styled: theme.bold(theme.fg("accent", label)), color: "accent" };
	}
	const options = mode.options.map((option) => {
		const active = option.name === mode.workflow;
		const label = `${active ? "●" : "○"} ${option.label}`;
		return {
			text: label,
			styled: active ? theme.bold(theme.fg("accent", label)) : theme.fg("muted", label),
		};
	});
	const policyText = `▶▶ ${mode.policyLabel}`;
	return {
		key: "mode",
		text: `${options.map((option) => option.text).join(" ")}  ${policyText}`,
		styled: `${options.map((option) => option.styled).join(" ")}  ${theme.bold(theme.fg("accent", policyText))}`,
		color: "accent",
	};
}

/** Compact token counts, matching Pi's own footer formatting. */
export function formatTokens(count: number): string {
	if (count < 1000) return count.toString();
	if (count < 10000) return `${(count / 1000).toFixed(1)}k`;
	if (count < 1000000) return `${Math.round(count / 1000)}k`;
	if (count < 10000000) return `${(count / 1000000).toFixed(1)}M`;
	return `${Math.round(count / 1000000)}M`;
}

/** Strip SGR sequences so status text can be re-themed and measured as plain text. */
function stripSgr(text: string): string {
	return text.replace(/\x1b\[[0-9;]*m/g, "");
}

/** Collapse newlines and runs of spaces so a status cannot break the single-line layout. */
function sanitizeStatus(text: string): string {
	return stripSgr(text).replace(/[\r\n\t]+/g, " ").replace(/ +/g, " ").trim();
}

/** Index states that ask the user to reindex. */
const INDEX_NEEDS_ACTION = /^(not indexed|stale|error|changes pending)\b/i;
export function buildSegments(
	snapshot: StatusLineSnapshot,
	theme: Theme,
	visible: (key: StatusLineSegmentKey) => boolean,
): StatusLineSegment[] {
	const segments: StatusLineSegment[] = [];
	if (visible("mode") && snapshot.mode) {
		segments.push(modeSegment(snapshot.mode, theme));
	}
	if (visible("cwd") && snapshot.cwd) {
		segments.push({ key: "cwd", text: snapshot.cwd, styled: theme.fg("muted", snapshot.cwd), color: "muted" });
	}
	if (visible("branch") && snapshot.branch) {
		segments.push({
			key: "branch",
			text: snapshot.branch,
			styled: theme.fg("success", snapshot.branch),
			color: "success",
		});
	}
	if (visible("model") && snapshot.modelId) {
		const { modelId, thinkingLevel } = snapshot;
		const text = thinkingLevel ? `${modelId} · ${thinkingLevel}` : modelId;
		const styled = thinkingLevel
			? `${theme.fg("text", modelId)}${theme.fg("muted", " · ")}${theme.fg("warning", thinkingLevel)}`
			: theme.fg("text", modelId);
		segments.push({ key: "model", text, styled, color: "text" });
	}
	if (visible("cost") && snapshot.cost > 0) {
		const cost = `$${snapshot.cost.toFixed(3)}`;
		segments.push({ key: "cost", text: cost, styled: theme.fg("warning", cost), color: "warning" });
	}
	if (visible("context") && snapshot.contextPercent !== undefined) {
		const percent = `${snapshot.contextPercent.toFixed(1)}%`;
		const high = snapshot.contextPercent > 90;
		const color: ThemeColor = high ? "error" : "warning";
		segments.push({ key: "context", text: percent, styled: theme.fg(color, percent), color });
	}
	if (visible("contextWindow") && snapshot.contextWindow) {
		const window = formatTokens(snapshot.contextWindow);
		segments.push({ key: "contextWindow", text: window, styled: theme.fg("dim", window), color: "dim" });
	}
	if (visible("index") && snapshot.indexStatus) {
		const status = sanitizeStatus(snapshot.indexStatus);
		if (status) {
			const color: ThemeColor = INDEX_NEEDS_ACTION.test(status)
				? "error"
				: status === "off"
					? "dim"
					: "accent";
			segments.push({ key: "index", text: status, styled: theme.fg(color, status), color });
		}
	}
	return segments;
}

function join(segments: readonly StatusLineSegment[], theme: Theme): string {
	return segments.map((segment) => segment.styled).join(theme.fg("dim", " · "));
}

export interface StatusLineParts {
	left: string;
	center?: string;
	right: string;
}

/**
 * Split stats across the line. "left" and "right" keep them together; "center" pins the model
 * segment in the middle and alternates the remaining stats around it.
 */
export function placeSegments(segments: readonly StatusLineSegment[], layout: StatusLineLayout, theme: Theme): StatusLineParts {
	if (layout === "left") return { left: join(segments, theme), right: "" };
	if (layout === "right") return { left: "", right: join(segments, theme) };
	const pinned = segments.find((segment) => segment.key === "model") ?? segments[Math.floor(segments.length / 2)];
	const others = segments.filter((segment) => segment !== pinned);
	return {
		left: join(
			others.filter((_segment, index) => index % 2 === 0),
			theme,
		),
		center: pinned ? join([pinned], theme) : undefined,
		right: join(
			others.filter((_segment, index) => index % 2 === 1),
			theme,
		),
	};
}

/** Lay out one line of `width` columns, padding between the groups and truncating overflow. */
export function composeLine(parts: StatusLineParts, width: number): string {
	const leftWidth = visibleWidth(parts.left);
	const rightWidth = visibleWidth(parts.right);
	if (parts.center === undefined) {
		const gap = Math.max(0, width - leftWidth - rightWidth);
		return truncateToWidth(`${parts.left}${" ".repeat(gap)}${parts.right}`, width, "…");
	}
	const centerWidth = visibleWidth(parts.center);
	const centerStart = Math.max(leftWidth, Math.floor((width - centerWidth) / 2));
	const rightStart = Math.max(centerStart + centerWidth, width - rightWidth);
	const beforeCenter = " ".repeat(Math.max(0, centerStart - leftWidth));
	const beforeRight = " ".repeat(Math.max(0, rightStart - centerStart - centerWidth));
	return truncateToWidth(`${parts.left}${beforeCenter}${parts.center}${beforeRight}${parts.right}`, width, "…");
}

/**
 * Status line component. Every value is read from the snapshot on render, so the host does not have
 * to push updates: the TUI repaints the widget whenever the frame changes.
 */
export class StatusLineComponent implements Component {
	private readonly theme: Theme;
	private readonly snapshot: () => StatusLineSnapshot;
	private readonly layout: StatusLineLayout;
	private readonly visible: (key: StatusLineSegmentKey) => boolean;

	constructor(theme: Theme, snapshot: () => StatusLineSnapshot, options: StatusLineOptions = {}) {
		this.theme = theme;
		this.snapshot = snapshot;
		this.layout = options.layout ?? "left";
		this.visible = (key) => options.segments?.[key] !== false;
	}

	invalidate(): void {}

	render(width: number): readonly string[] {
		if (width <= 0) return [];
		const segments = buildSegments(this.snapshot(), this.theme, this.visible);
		if (segments.length === 0) return [];
		return [composeLine(placeSegments(segments, this.layout, this.theme), width)];
	}
}
