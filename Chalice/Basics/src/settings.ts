import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { getAgentDir, SettingsManager, type ExtensionContext } from "@earendil-works/pi-coding-agent";

/** Chalice-specific settings keys stored in the global settings file. */
export interface ChaliceSettings {
	username?: string;
	usernameEnabled?: boolean;
	headerBanner?: "full" | "compact" | "none";
	chaliceMemorySaving?: boolean;
	chaliceConversationSearch?: boolean;
	[key: string]: unknown;
}

export function globalSettingsPath(): string {
	return join(getAgentDir(), "settings.json");
}

/** Effective settings (global + trusted project), as Pi merges them. */
export function readChaliceSettings(ctx: ExtensionContext): ChaliceSettings {
	return SettingsManager.create(ctx.cwd, getAgentDir(), {
		projectTrusted: ctx.isProjectTrusted(),
	}).getSettings() as ChaliceSettings;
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

function readSettingsFile(path: string): ChaliceSettings {
	try {
		const parsed = JSON.parse(readFileSync(path, "utf8")) as unknown;
		if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
			return parsed as ChaliceSettings;
		}
	} catch {
		// Missing or malformed settings fall back to an empty object.
	}
	return {};
}

/**
 * Write keys into the global settings file, creating it if needed. Keys set to
 * `undefined` are removed. Returns the settings that were written.
 */
export function updateGlobalSettings(patch: ChaliceSettings): ChaliceSettings {
	const path = globalSettingsPath();
	if (!existsSync(dirname(path))) mkdirSync(dirname(path), { recursive: true });
	if (!existsSync(path)) writeFileSync(path, "{}\n", "utf8");

	const lockPath = `${path}.lock`;
	acquireLock(lockPath);
	try {
		const current = readSettingsFile(path);
		for (const [key, value] of Object.entries(patch)) {
			if (value === undefined) delete current[key];
			else current[key] = value;
		}
		writeFileSync(path, `${JSON.stringify(current, null, 2)}\n`, "utf8");
		return current;
	} finally {
		try {
			rmSync(lockPath, { recursive: true, force: true });
		} catch {
			// Lock cleanup is best-effort; a stale lock only delays the next write.
		}
	}
}

export function getUsername(settings: ChaliceSettings): string | undefined {
	const username = settings.username;
	return typeof username === "string" && username.trim() !== "" ? username.trim() : undefined;
}

export function isUsernameEnabled(settings: ChaliceSettings): boolean {
	return settings.usernameEnabled !== false;
}
