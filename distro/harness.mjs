import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { discoverAndLoadExtensions } from "@earendil-works/pi-coding-agent";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// One entry per installable package. Loading by directory exercises the `pi`
// manifest in each package.json, which is what users get from npm.
const packages = [
	"HashlineEditing",
	"CodeIndex",
	"PermissionModes",
	"ActiveTask",
	"TestMethods",
	"HeaderFull",
	"WebAccess",
	"ModelSelector",
	"UndoRedo",
	"SubAgents",
	"Memory",
	"ConversationHistory",
	"OutputDigest",
	"Basics",
	"Themes",
	"Settings",
	"StatusLine",
].map((name) => [name, join(repoRoot, "Chalice", name)]);

const workDir = await mkdtemp(join(tmpdir(), "chalice-spike-"));
const cwd = join(workDir, "cwd");
const agentDir = join(workDir, "agent");
await mkdir(cwd, { recursive: true });
await mkdir(agentDir, { recursive: true });

/** Extension paths load relative to the package directory; report them that way. */
function labelOf(extension) {
	const path = extension.path ?? extension.sourceInfo?.path;
	return path ? relative(repoRoot, path) : "?";
}

function summarize(name, dir, result) {
	return {
		name,
		path: relative(repoRoot, dir),
		loaded: result.extensions.length > 0,
		errors: result.errors.map((entry) => entry.error),
		warnings: (result.warnings ?? []).map((entry) => entry.warning),
		extensions: result.extensions.map(labelOf),
		tools: result.extensions.flatMap((extension) => [...extension.tools.keys()]),
		commands: result.extensions.flatMap((extension) => [...extension.commands.keys()]),
		flags: result.extensions.flatMap((extension) => [...extension.flags.keys()]),
		shortcuts: result.extensions.flatMap((extension) => [...extension.shortcuts.keys()]),
		handlers: result.extensions.flatMap((extension) => [...extension.handlers.keys()]),
	};
}

async function load(paths) {
	return Promise.race([
		discoverAndLoadExtensions(paths, cwd, agentDir),
		new Promise((_, reject) => setTimeout(() => reject(new Error("load timed out after 30s")), 30_000)),
	]);
}

const rows = [];
for (const [name, dir] of packages) {
	const started = Date.now();
	try {
		const result = await load([dir]);
		rows.push({ ...summarize(name, dir, result), ms: Date.now() - started });
	} catch (error) {
		rows.push({
			name,
			path: relative(repoRoot, dir),
			loaded: false,
			errors: [error instanceof Error ? (error.stack ?? error.message) : String(error)],
			warnings: [],
			extensions: [],
			tools: [],
			commands: [],
			flags: [],
			shortcuts: [],
			handlers: [],
			ms: Date.now() - started,
		});
	}
}

for (const row of rows) {
	const status = row.loaded && row.errors.length === 0 ? "OK" : "FAIL";
	console.log(`\n=== ${row.name} [${status}] ${row.ms}ms  ${row.extensions.join(", ")}`);
	if (!row.loaded && row.errors.length === 0) console.log("  no extension returned");
	for (const error of row.errors) console.log(`  error: ${error.split("\n").slice(0, 6).join("\n         ")}`);
	for (const warning of row.warnings) console.log(`  warning: ${warning}`);
	console.log(`  tools: ${row.tools.join(", ") || "-"}`);
	console.log(`  commands: ${row.commands.join(", ") || "-"}`);
	console.log(`  flags: ${row.flags.join(", ") || "-"}`);
	console.log(`  shortcuts: ${row.shortcuts.join(", ") || "-"}`);
	console.log(`  handlers: ${row.handlers.join(", ") || "-"}`);
}

const failed = rows.filter((row) => !row.loaded || row.errors.length > 0);
console.log(`\n${rows.length - failed.length}/${rows.length} packages loaded individually without errors.`);

console.log("\n=== combined load");
try {
	const combined = await load(packages.map(([, dir]) => dir));
	for (const error of combined.errors) console.log(`  error: ${error.error.split("\n")[0]}`);
	for (const warning of combined.warnings ?? []) console.log(`  warning: ${warning.warning}`);
	const owners = new Map();
	for (const [name, dir] of packages) {
		const owned = combined.extensions.filter((entry) => {
			const path = entry.path ?? entry.sourceInfo?.path;
			return path ? resolve(path).startsWith(resolve(dir)) : false;
		});
		if (owned.length === 0) {
			console.log(`  missing: ${name}`);
			continue;
		}
		for (const extension of owned) {
			for (const [kind, map] of [
				["tool", extension.tools],
				["command", extension.commands],
				["flag", extension.flags],
				["shortcut", extension.shortcuts],
			]) {
				for (const key of map.keys()) {
					const id = `${kind}:${key}`;
					const previous = owners.get(id);
					if (previous) console.log(`  conflict: ${id} in ${previous} and ${name}`);
					else owners.set(id, name);
				}
			}
		}
	}
	console.log(
		`  ${combined.extensions.length}/${packages.length} extensions loaded, ${combined.errors.length} errors, ${(combined.warnings ?? []).length} warnings.`,
	);
} catch (error) {
	console.log(`  failed: ${error instanceof Error ? error.message : String(error)}`);
}

await rm(workDir, { recursive: true, force: true });
process.exit(failed.length > 0 ? 1 : 0);
