import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getAgentDir, type ExtensionAPI } from "@earendil-works/pi-coding-agent";

const THEME_SUFFIX = ".json";

/** Name a theme declares in its JSON, falling back to its file name. */
function themeNameOf(path: string): string {
	try {
		const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
		if (parsed && typeof parsed === "object") {
			const name = (parsed as { name?: unknown }).name;
			if (typeof name === "string" && name.trim() !== "") return name.trim();
		}
	} catch {
		// Fall back to the file name below.
	}
	return basename(path, THEME_SUFFIX);
}

/**
 * Mirror the pack into Pi's custom theme directory, named after each theme.
 *
 * Pi resolves the configured theme by file name from that directory while the interactive mode
 * starts, which is before extension resources are discovered. Registering the pack as a
 * `resources_discover` theme path instead is both too late for startup (the theme falls back to
 * `system`) and a name collision with these copies once it does load. Copies are rewritten only when
 * their content differs, so package updates propagate.
 */
function installThemeFiles(themesDir: string): void {
	try {
		const targetDir = join(getAgentDir(), "themes");
		mkdirSync(targetDir, { recursive: true });
		for (const entry of readdirSync(themesDir)) {
			if (!entry.endsWith(THEME_SUFFIX)) continue;
			const source = join(themesDir, entry);
			const content = readFileSync(source, "utf8");
			const target = join(targetDir, `${themeNameOf(source)}${THEME_SUFFIX}`);
			if (existsSync(target) && readFileSync(target, "utf8") === content) continue;
			writeFileSync(target, content, "utf8");
		}
	} catch {
		// Best effort: an unwritable agent directory only costs the theme pack, never the session.
	}
}

/**
 * Ships Chalice's theme pack (vivid-*, dry-*, yin-yang, and the two Pale Blue variants of the fork's
 * default dark/light themes).
 */
export default function chaliceThemes(_pi: ExtensionAPI): void {
	installThemeFiles(join(dirname(fileURLToPath(import.meta.url)), "themes"));
}
