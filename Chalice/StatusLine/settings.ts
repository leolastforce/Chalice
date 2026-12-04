import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";

/** File holding Chalice-only settings, stored next to Pi's own settings. */
export const CHALICE_SETTINGS_FILE = "chalice-settings.json";

export type StatusLineLayout = "left" | "center" | "right";

export interface StatusLineSettings {
	/** Set to false to hide the line entirely. */
	enabled?: boolean;
	/** Where the stats sit on the line. "center" pins the model segment in the middle. */
	layout?: StatusLineLayout;
	/** Per-segment visibility. Omitted segments stay visible. */
	segments?: Record<string, boolean>;
	/** Keep Pi's built-in footer (cwd, context, model). Default false: only extension statuses render. */
	defaultFooter?: boolean;
}

export interface ChaliceSettings {
	statusLine?: StatusLineSettings;
	[key: string]: unknown;
}

export function chaliceSettingsPath(agentDir: string = getAgentDir()): string {
	return join(agentDir, CHALICE_SETTINGS_FILE);
}

/**
 * Read Chalice settings. Unknown keys and sections belonging to other extensions are preserved by
 * callers that write the file back, so this stays a plain JSON document rather than a fixed schema.
 */
export function readChaliceSettings(agentDir?: string): ChaliceSettings {
	let raw: string;
	try {
		raw = readFileSync(chaliceSettingsPath(agentDir), "utf8");
	} catch {
		return {};
	}
	try {
		const parsed: unknown = JSON.parse(raw);
		if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return {};
		return parsed as ChaliceSettings;
	} catch {
		return {};
	}
}

export function readStatusLineSettings(agentDir?: string): StatusLineSettings {
	const settings = readChaliceSettings(agentDir).statusLine;
	if (settings === null || typeof settings !== "object") return {};
	return settings;
}
