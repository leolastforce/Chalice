import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

/**
 * Ships Chalice's theme pack (vivid-*, dry-*, yin-yang, and the two Pale Blue
 * variants of the fork's default dark/light themes) as Pi resources.
 */
export default function chaliceThemes(pi: ExtensionAPI) {
	const themesDir = join(dirname(fileURLToPath(import.meta.url)), "themes");
	pi.on("resources_discover", () => ({ themePaths: [themesDir] }));
}
