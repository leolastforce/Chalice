import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
	getAgentDir,
	SettingsManager,
	type ExtensionAPI,
	type ExtensionContext,
} from "@earendil-works/pi-coding-agent";

/** Emitted after Chalice settings are written. */
export const CHALICE_SETTINGS_EVENT = "chalice:settings-changed";
/** Extensions announce their settings sections on this channel. */
export const CHALICE_SETTINGS_COLLECT_EVENT = "chalice:settings:collect";

export type HeaderBannerMode = "full" | "simple" | "compact" | "none";
/** How the header logo is colored: accent gradient, flat accent, white, or Pi's brand ramp. */
export type LogoColorMode = "gradient" | "accent" | "white" | "pi";
/** Which art the header logo uses. */
export type LogoTypeMode = "square" | "pi" | "cat" | "cats" | "penguin";
export type StatusLineLayout = "left" | "center" | "right";

export interface StatusLineSettings {
	/** Set to false to hide the line entirely. */
	enabled?: boolean;
	/** Where the stats sit on the line. "center" pins the model segment in the middle. */
	layout?: StatusLineLayout;
	/** Per-segment visibility. Omitted segments stay visible. */
	segments?: Record<string, boolean>;
	/** Keep Pi's built-in footer. Default false: only extension statuses render. */
	defaultFooter?: boolean;
}

export interface ChaliceSettings {
	username?: string;
	usernameEnabled?: boolean;
	headerBanner?: HeaderBannerMode;
	logoColor?: LogoColorMode;
	logoType?: LogoTypeMode;
	/** Keep Pi's native startup resource list visible below the custom header. */
	showResources?: boolean;
	memorySaving?: boolean;
	conversationSearch?: boolean;
	statusLine?: StatusLineSettings;
}

export interface ResolvedStatusLineSettings {
	enabled: boolean;
	layout: StatusLineLayout;
	segments: Record<string, boolean>;
	defaultFooter: boolean;
}

export interface ResolvedChaliceSettings {
	username: string | undefined;
	usernameEnabled: boolean;
	headerBanner: HeaderBannerMode;
	logoColor: LogoColorMode;
	logoType: LogoTypeMode;
	showResources: boolean;
	memorySaving: boolean;
	conversationSearch: boolean;
	statusLine: ResolvedStatusLineSettings;
}

export interface ChaliceSettingsChangedEvent {
	settings: ResolvedChaliceSettings;
	patch: Record<string, unknown>;
}

export interface ChaliceSettingsCollectEvent {
	add(section: ChaliceSettingsSection): void;
}

export interface ChaliceBooleanSetting {
	id: string;
	type: "boolean";
	key: string;
	label: string;
	description?: string;
	defaultValue: boolean;
}

export interface ChaliceEnumSetting {
	id: string;
	type: "enum";
	key: string;
	label: string;
	description?: string;
	options: ReadonlyArray<{ value: string; label: string }>;
	defaultValue: string;
}

export interface ChaliceStringSetting {
	id: string;
	type: "string";
	key: string;
	label: string;
	description?: string;
	defaultValue?: string;
	placeholder?: string;
}

/**
 * Setting whose storage lives outside the `chalice.*` namespace, such as a module's own config
 * file. `get` must be synchronous because settings rows render in a single frame; `set` may be
 * asynchronous and returns an error message to reject the change.
 */
export interface ChaliceCustomSetting {
	id: string;
	type: "custom";
	label: string;
	description?: string;
	/** "input" opens a text field, "select" picks one of `values`. */
	edit: "input" | "select";
	values?: readonly string[];
	placeholder?: string;
	get(ctx: ExtensionContext): string;
	set(ctx: ExtensionContext, pi: ExtensionAPI, display: string): string | undefined | Promise<string | undefined>;
}

export type ChaliceSettingItem =
	| ChaliceBooleanSetting
	| ChaliceEnumSetting
	| ChaliceStringSetting
	| ChaliceCustomSetting;

export interface ChaliceSettingsSection {
	id: string;
	title: string;
	description?: string;
	/** Lower numbers appear first. Sections without an order sort by title. */
	order?: number;
	items: readonly ChaliceSettingItem[];
}

export const STATUS_LINE_SEGMENTS = [
	"mode",
	"cwd",
	"branch",
	"model",
	"cost",
	"context",
	"contextWindow",
	"index",
] as const;

export type StatusLineSegmentKey = (typeof STATUS_LINE_SEGMENTS)[number];

const DEFAULT_SEGMENTS: Record<StatusLineSegmentKey, boolean> = {
	mode: true,
	cwd: true,
	branch: true,
	model: true,
	cost: true,
	context: true,
	contextWindow: true,
	index: true,
};

export const CHALICE_DEFAULTS: ResolvedChaliceSettings = {
	username: undefined,
	usernameEnabled: true,
	headerBanner: "full",
	logoColor: "gradient",
	logoType: "square",
	showResources: false,
	memorySaving: true,
	conversationSearch: true,
	statusLine: {
		enabled: true,
		layout: "left",
		segments: { ...DEFAULT_SEGMENTS },
		defaultFooter: false,
	},
};

const LEGACY_STATUS_LINE_FILE = "chalice-settings.json";

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringValue(value: unknown): string | undefined {
	return typeof value === "string" ? value : undefined;
}

function booleanValue(value: unknown, fallback: boolean): boolean {
	return typeof value === "boolean" ? value : fallback;
}

function normalizeBanner(value: unknown): HeaderBannerMode {
	return value === "full" || value === "simple" || value === "compact" || value === "none"
		? value
		: CHALICE_DEFAULTS.headerBanner;
}

function normalizeLogoColor(value: unknown): LogoColorMode {
	return value === "gradient" || value === "accent" || value === "white" || value === "pi"
		? value
		: CHALICE_DEFAULTS.logoColor;
}

function normalizeLogoType(value: unknown): LogoTypeMode {
	return value === "square" ||
		value === "pi" ||
		value === "cat" ||
		value === "cats" ||
		value === "penguin"
		? value
		: CHALICE_DEFAULTS.logoType;
}

function normalizeLayout(value: unknown): StatusLineLayout {
	if (value === "middle") return "center";
	return value === "left" || value === "center" || value === "right" ? value : CHALICE_DEFAULTS.statusLine.layout;
}

function normalizeSegments(value: unknown): Record<string, boolean> {
	const segments: Record<string, boolean> = { ...DEFAULT_SEGMENTS };
	if (!isRecord(value)) return segments;
	for (const key of STATUS_LINE_SEGMENTS) {
		const entry = value[key];
		if (typeof entry === "boolean") segments[key] = entry;
	}
	return segments;
}

/** Read the pre-namespace StatusLine settings file, if it exists. */
function readLegacyStatusLine(): Record<string, unknown> | undefined {
	try {
		const parsed: unknown = JSON.parse(readFileSync(join(getAgentDir(), LEGACY_STATUS_LINE_FILE), "utf8"));
		if (!isRecord(parsed)) return undefined;
		return isRecord(parsed.statusLine) ? parsed.statusLine : undefined;
	} catch {
		return undefined;
	}
}

/** Map the fork's `ribbon` settings onto the distro status line shape. */
function ribbonToStatusLine(value: unknown): Record<string, unknown> | undefined {
	if (!isRecord(value)) return undefined;
	const segments: Record<string, boolean> = {};
	const map: Array<[string, string]> = [
		["mode", "mode"],
		["directory", "cwd"],
		["branch", "branch"],
		["model", "model"],
		["cost", "cost"],
		["contextPercent", "context"],
		["contextWindow", "contextWindow"],
	];
	for (const [from, to] of map) {
		const entry = value[from];
		if (typeof entry === "boolean") segments[to] = entry;
	}
	return {
		enabled: true,
		layout: value.layout,
		segments,
		defaultFooter: false,
	};
}

/** Merge the `chalice` namespace with legacy top-level keys and the old StatusLine file. */
export function resolveChaliceSettings(settings: Record<string, unknown>): ResolvedChaliceSettings {
	const raw = isRecord(settings.chalice) ? settings.chalice : {};
	const ribbonStatusLine = ribbonToStatusLine(settings.ribbon);
	const legacyStatusLine = readLegacyStatusLine();
	const currentStatusLine = isRecord(raw.statusLine) ? raw.statusLine : {};
	const statusLineRaw = { ...(ribbonStatusLine ?? {}), ...(legacyStatusLine ?? {}), ...currentStatusLine };
	const mergedSegments = {
		...(isRecord(ribbonStatusLine?.segments) ? ribbonStatusLine.segments : {}),
		...(isRecord(legacyStatusLine?.segments) ? legacyStatusLine.segments : {}),
		...(isRecord(currentStatusLine.segments) ? currentStatusLine.segments : {}),
	};

	return {
		username: stringValue(raw.username) ?? stringValue(settings.username),
		usernameEnabled: booleanValue(
			raw.usernameEnabled,
			booleanValue(settings.usernameEnabled, CHALICE_DEFAULTS.usernameEnabled),
		),
		headerBanner: normalizeBanner(raw.headerBanner ?? settings.headerBanner),
		logoColor: normalizeLogoColor(raw.logoColor ?? settings.logoColor),
		logoType: normalizeLogoType(raw.logoType ?? settings.logoType),
		showResources: booleanValue(
			raw.showResources,
			booleanValue(settings.showResources, CHALICE_DEFAULTS.showResources),
		),
		memorySaving: booleanValue(
			raw.memorySaving,
			booleanValue(settings.chaliceMemorySaving, CHALICE_DEFAULTS.memorySaving),
		),
		conversationSearch: booleanValue(
			raw.conversationSearch,
			booleanValue(settings.chaliceConversationSearch, CHALICE_DEFAULTS.conversationSearch),
		),
		statusLine: {
			enabled: booleanValue(statusLineRaw.enabled, CHALICE_DEFAULTS.statusLine.enabled),
			layout: normalizeLayout(statusLineRaw.layout),
			segments: normalizeSegments(mergedSegments),
			defaultFooter: booleanValue(statusLineRaw.defaultFooter, CHALICE_DEFAULTS.statusLine.defaultFooter),
		},
	};
}

/** Effective Chalice settings (global + trusted project), with defaults applied. */
export function readChaliceSettings(ctx: ExtensionContext): ResolvedChaliceSettings {
	const settings = SettingsManager.create(ctx.cwd, getAgentDir(), {
		projectTrusted: ctx.isProjectTrusted(),
	}).getSettings() as Record<string, unknown>;
	return resolveChaliceSettings(settings);
}

function getAtPath(value: unknown, path: string): unknown {
	let current: unknown = value;
	for (const part of path.split(".")) {
		if (!isRecord(current)) return undefined;
		current = current[part];
	}
	return current;
}

function patchAtPath(path: string, value: unknown): Record<string, unknown> {
	const parts = path.split(".").filter((part) => part.length > 0);
	const root: Record<string, unknown> = {};
	let current = root;
	for (const [index, part] of parts.entries()) {
		if (index === parts.length - 1) {
			current[part] = value;
		} else {
			const next: Record<string, unknown> = {};
			current[part] = next;
			current = next;
		}
	}
	return root;
}

/** Read one dotted path under the `chalice` namespace, including legacy fallbacks for core keys. */
export function readChaliceSetting(ctx: ExtensionContext, path: string): unknown {
	const settings = SettingsManager.create(ctx.cwd, getAgentDir(), {
		projectTrusted: ctx.isProjectTrusted(),
	}).getSettings() as Record<string, unknown>;
	const raw = isRecord(settings.chalice) ? settings.chalice : {};
	const direct = getAtPath(raw, path);
	if (direct !== undefined) return direct;
	return getAtPath(resolveChaliceSettings(settings) as unknown as Record<string, unknown>, path);
}

/** Register a settings section. No-op when the `/chalicesettings` UI is not installed. */
export function registerChaliceSettingsSection(pi: ExtensionAPI, section: ChaliceSettingsSection): void {
	pi.events.on(CHALICE_SETTINGS_COLLECT_EVENT, (event) => {
		if (!isRecord(event) || typeof event.add !== "function") return;
		(event.add as (section: ChaliceSettingsSection) => void)(section);
	});
}

/** Collect registered sections for the `/chalicesettings` UI. */
export function collectChaliceSettingsSections(pi: ExtensionAPI): ChaliceSettingsSection[] {
	const sections: ChaliceSettingsSection[] = [];
	pi.events.emit(CHALICE_SETTINGS_COLLECT_EVENT, {
		add: (section: ChaliceSettingsSection) => sections.push(section),
	} satisfies ChaliceSettingsCollectEvent);
	const seen = new Set<string>();
	return sections
		.filter((section) => {
			if (seen.has(section.id)) return false;
			seen.add(section.id);
			return true;
		})
		.sort((left, right) => (left.order ?? 0) - (right.order ?? 0) || left.title.localeCompare(right.title));
}

export function getUsername(settings: ResolvedChaliceSettings): string | undefined {
	const username = settings.username;
	return typeof username === "string" && username.trim() !== "" ? username.trim() : undefined;
}

export function isUsernameEnabled(settings: ResolvedChaliceSettings): boolean {
	return settings.usernameEnabled;
}

export function globalSettingsPath(): string {
	return join(getAgentDir(), "settings.json");
}

const sleeper = new Int32Array(new SharedArrayBuffer(4));

function sleepSync(ms: number): void {
	Atomics.wait(sleeper, 0, 0, ms);
}

/**
 * Lock compatible with Pi's settings storage (proper-lockfile creates a
 * `<path>.lock` directory, which this replicates), so a write here cannot
 * interleave with a concurrent Pi settings save.
 */
function acquireLock(lockPath: string): void {
	for (let attempt = 0; attempt < 100; attempt += 1) {
		try {
			mkdirSync(lockPath);
			return;
		} catch (error) {
			const code = (error as NodeJS.ErrnoException).code;
			if (code !== "EEXIST") throw error;
			sleepSync(20);
		}
	}
	throw new Error(`Timed out waiting for settings lock: ${lockPath}`);
}

function readSettingsFile(path: string): Record<string, unknown> {
	let raw: string;
	try {
		raw = readFileSync(path, "utf8");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
		throw error;
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		throw new Error(`Cannot update ${path}: invalid JSON (${message})`);
	}
	if (!isRecord(parsed)) throw new Error(`Cannot update ${path}: expected a JSON object`);
	return parsed;
}

/** Recursively apply a patch. `undefined` deletes the key; plain objects merge. */
function applyPatch(target: Record<string, unknown>, patch: Record<string, unknown>): void {
	for (const [key, value] of Object.entries(patch)) {
		if (value === undefined) {
			delete target[key];
			continue;
		}
		const existing = target[key];
		if (isRecord(value) && isRecord(existing)) {
			applyPatch(existing, value);
		} else {
			target[key] = value;
		}
	}
}

const LEGACY_TOP_LEVEL_KEYS: Record<string, string> = {
	username: "username",
	usernameEnabled: "usernameEnabled",
	headerBanner: "headerBanner",
	logoColor: "logoColor",
	logoType: "logoType",
	memorySaving: "chaliceMemorySaving",
	conversationSearch: "chaliceConversationSearch",
};

/**
 * Write Chalice settings into the global `settings.json` under `chalice`, preserving every other
 * key. Pi's SettingsManager reads unknown keys and only rewrites fields it modified, so this stays
 * compatible with Pi's own saves.
 */
function writeChaliceSettings(pi: ExtensionAPI, patch: Record<string, unknown>): ResolvedChaliceSettings {
	const path = globalSettingsPath();
	if (!existsSync(dirname(path))) mkdirSync(dirname(path), { recursive: true });

	const lockPath = `${path}.lock`;
	acquireLock(lockPath);
	let resolved: ResolvedChaliceSettings;
	try {
		const current = readSettingsFile(path);
		const existing = isRecord(current.chalice) ? current.chalice : {};
		applyPatch(existing, patch);
		current.chalice = existing;
		// The new namespace wins from now on; drop the legacy key so deleting a value does not
		// resurrect the old one.
		for (const key of Object.keys(patch)) {
			const legacy = LEGACY_TOP_LEVEL_KEYS[key];
			if (legacy) delete current[legacy];
		}
		writeFileSync(path, `${JSON.stringify(current, null, 2)}\n`, "utf8");
		resolved = resolveChaliceSettings(current);
	} finally {
		try {
			rmSync(lockPath, { recursive: true, force: true });
		} catch {
			// Lock cleanup is best-effort; a stale lock only delays the next write.
		}
	}
	// Emit after releasing the lock: listeners re-read settings and would otherwise deadlock.
	pi.events.emit(CHALICE_SETTINGS_EVENT, { settings: resolved, patch } satisfies ChaliceSettingsChangedEvent);
	return resolved;
}

/** Merge a typed patch into `chalice.*` and persist it. */
export function updateChaliceSettings(pi: ExtensionAPI, patch: ChaliceSettings): ResolvedChaliceSettings {
	return writeChaliceSettings(pi, patch as unknown as Record<string, unknown>);
}

/** Write one dotted path under `chalice.*`. Pass `undefined` to delete the key. */
export function updateChaliceSetting(pi: ExtensionAPI, path: string, value: unknown): ResolvedChaliceSettings {
	return writeChaliceSettings(pi, patchAtPath(path, value));
}
