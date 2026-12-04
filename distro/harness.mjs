import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { discoverAndLoadExtensions } from "@earendil-works/pi-coding-agent";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const extensions = [
	["pi-mcp-adapter", "Chalice/pi-mcp-adapter/index.ts"],
	["HashlineEditing", "Chalice/HashlineEditing/index.ts"],
	["CodeIndex", "Chalice/CodeIndex/index.ts"],
	["PermissionModes", "Chalice/PermissionModes/src/index.ts"],
	["ActiveTask", "Chalice/ActiveTask/index.ts"],
	["TestMethods", "Chalice/TestMethods/index.ts"],
	["HeaderFull", "Chalice/HeaderFull/src/index.ts"],
	["WebAccess", "Chalice/WebAccess/index.ts"],
	["ModelSelector", "Chalice/ModelSelector/model-selector-x.ts"],
	["UndoRedo", "Chalice/UndoRedo/index.ts"],
	["SubAgents", "Chalice/SubAgents/index.ts"],
	["Memory", "Chalice/Memory/index.ts"],
	["ConversationHistory", "Chalice/ConversationHistory/index.ts"],
	["Basics", "Chalice/Basics/index.ts"],
	["Themes", "Chalice/Themes/index.ts"],
	["Onboarding", "Chalice/Onboarding/index.ts"],
	["StatusLine", "Chalice/StatusLine/index.ts"],
];

const workDir = await mkdtemp(join(tmpdir(), "chalice-spike-"));
const cwd = join(workDir, "cwd");
const agentDir = join(workDir, "agent");
await mkdir(cwd, { recursive: true });
await mkdir(agentDir, { recursive: true });

function summarize(name, path, result) {
	const extension = result.extensions[0];
	return {
		name,
		path,
		loaded: Boolean(extension),
		errors: result.errors.map((entry) => entry.error),
		warnings: (result.warnings ?? []).map((entry) => entry.warning),
		tools: extension ? [...extension.tools.keys()] : [],
		commands: extension ? [...extension.commands.keys()] : [],
		flags: extension ? [...extension.flags.keys()] : [],
		shortcuts: extension ? [...extension.shortcuts.keys()] : [],
		handlers: extension ? [...extension.handlers.keys()] : [],
	};
}

async function load(paths) {
	return Promise.race([
		discoverAndLoadExtensions(paths, cwd, agentDir),
		new Promise((_, reject) => setTimeout(() => reject(new Error("load timed out after 30s")), 30_000)),
	]);
}

const rows = [];
for (const [name, relativePath] of extensions) {
	const started = Date.now();
	try {
		const result = await load([join(repoRoot, relativePath)]);
		rows.push({ ...summarize(name, relativePath, result), ms: Date.now() - started });
	} catch (error) {
		rows.push({
			name,
			path: relativePath,
			loaded: false,
			errors: [error instanceof Error ? (error.stack ?? error.message) : String(error)],
			warnings: [],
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
	console.log(`\n=== ${row.name} [${status}] ${row.ms}ms`);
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
console.log(`\n${rows.length - failed.length}/${rows.length} extensions loaded individually without errors.`);

console.log("\n=== combined load");
try {
	const combined = await load(extensions.map(([, relativePath]) => join(repoRoot, relativePath)));
	for (const error of combined.errors) console.log(`  error: ${error.error.split("\n")[0]}`);
	for (const warning of combined.warnings ?? []) console.log(`  warning: ${warning.warning}`);
	const owners = new Map();
	for (const [name, relativePath] of extensions) {
		const extension = combined.extensions.find((entry) => resolve(entry.path) === join(repoRoot, relativePath));
		if (!extension) {
			console.log(`  missing: ${name}`);
			continue;
		}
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
	console.log(
		`  ${combined.extensions.length}/${extensions.length} extensions loaded, ${combined.errors.length} errors, ${(combined.warnings ?? []).length} warnings.`,
	);
} catch (error) {
	console.log(`  failed: ${error instanceof Error ? error.message : String(error)}`);
}

await rm(workDir, { recursive: true, force: true });
process.exit(failed.length > 0 ? 1 : 0);
