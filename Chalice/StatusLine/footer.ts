import type { ReadonlyFooterDataProvider, Theme } from "@earendil-works/pi-coding-agent";
import { type Component, truncateToWidth } from "@earendil-works/pi-tui";

/** Collapse newlines/tabs so a multi-line status cannot break the footer layout. */
function sanitize(text: string): string {
	return text.replace(/[\r\n\t]+/g, " ").trim();
}

/**
 * Footer replacement that keeps only extension statuses. Pi's built-in footer duplicates the
 * status line (cwd, context, model) and is hidden; statuses from setStatus() still need a home.
 */
export class StatusFooterComponent implements Component {
	private readonly theme: Theme;
	private readonly footerData: ReadonlyFooterDataProvider;
	/** Status keys rendered as status line segments instead of here. */
	private readonly consumedKeys: ReadonlySet<string>;

	constructor(theme: Theme, footerData: ReadonlyFooterDataProvider, consumedKeys: readonly string[] = []) {
		this.theme = theme;
		this.footerData = footerData;
		this.consumedKeys = new Set(consumedKeys);
	}

	invalidate(): void {}

	render(width: number): string[] {
		if (width <= 0) return [];
		const statuses = [...this.footerData.getExtensionStatuses().entries()]
			.filter(([key]) => !this.consumedKeys.has(key))
			.sort(([left], [right]) => left.localeCompare(right))
			.map(([, text]) => sanitize(text))
			.filter((text) => text.length > 0);
		if (statuses.length === 0) return [];
		return [truncateToWidth(statuses.join(" "), width, this.theme.fg("dim", "..."))];
	}
}
