#!/usr/bin/env node
/**
 * Chalice installer. Chalice is a set of Pi extension packages, so installing it means
 * installing packages into an existing Pi. This shell-outs to `pi install` / `pi remove`
 * / `pi list` instead of writing Pi's settings file, so Pi keeps ownership of
 * reconciliation, caching and failure reporting.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
const SCOPE = "@leolastforce/";
const PREFIX = "chalice-";

/** Every installable module. `chalice-shared` is a dependency, never installed directly. */
const MODULES = [
	{
		name: "active-task",
		version: "0.1.0",
		description: "One-line activity indicator of what the agent is doing.",
	},
	{
		name: "basics",
		version: "0.1.0",
		description: "/changename, /username, /delete and the username prompt section.",
	},
	{
		name: "code-index",
		version: "0.1.0",
		description: "Semantic code index and search tools backed by LanceDB.",
	},
	{
		name: "conversation-history",
		version: "0.1.1",
		description: "Search excerpts from past local conversations.",
	},
	{
		name: "hashline",
		package: "hashline-edit",
		version: "4.4.1",
		description: "Anchor-based read, replace, insert, grep and find editing.",
		aliases: ["hashline-edit"],
	},
	{
		name: "header",
		package: "welcome-screen",
		version: "0.1.10",
		description: "Custom startup header with banner modes, logo and tips.",
		aliases: ["welcome-screen", "header-screen"],
	},
	{
		name: "memory",
		version: "0.1.0",
		description: "Durable preferences and project facts across conversations.",
	},
	{
		name: "model-selector",
		version: "0.3.0",
		description: "Richer /model selector with cost, context and modalities.",
	},
	{
		name: "modes",
		package: "permission-modes",
		version: "0.1.0",
		description: "Build/Plan/Ask/YOLO modes with tool allocation and sandboxing.",
		aliases: ["permission-modes"],
	},
	{
		name: "output-digest",
		version: "0.1.0",
		description: "Digest oversized tool output into head, notable middle lines and tail.",
	},
	{
		name: "settings",
		version: "0.1.0",
		description: "The /chalicesettings hub other modules register into.",
	},
	{
		name: "status-line",
		version: "0.1.0",
		description: "Flat line under the editor: mode, cwd, branch, model, cost, context.",
	},
	{
		name: "subagents",
		version: "0.75.0",
		description: "Single-agent delegation and scripted multi-agent workflows.",
	},
	{
		name: "tests",
		package: "test-methods",
		version: "0.1.0",
		description: "TESTMETHODS.md workflow for how changes were verified.",
		aliases: ["test-methods"],
	},
	{
		name: "themes",
		version: "0.1.0",
		description: "Chalice's theme pack, mirrored into Pi's theme directory.",
	},
	{
		name: "undo",
		package: "undo-redo",
		version: "0.1.4",
		description: "Undo/redo for conversations and workspace changes.",
		aliases: ["undo-redo"],
	},
	{
		name: "web",
		package: "web-search",
		version: "0.9.0",
		description: "Web search and fetch with provider fallback.",
		aliases: ["web-search"],
	},
].map((module) => {
	const suffix = module.package ?? module.name;
	return { ...module, pkg: `${SCOPE}${PREFIX}${suffix}` };
});

/** Accepted spellings: short name, npm name, npm suffix, and explicit aliases. */
const BY_KEY = new Map();
for (const module of MODULES) {
	const suffix = module.pkg.slice((SCOPE + PREFIX).length);
	for (const key of [module.name, module.pkg, `${PREFIX}${suffix}`, suffix, ...(module.aliases ?? [])]) {
		BY_KEY.set(key, module);
	}
}

const USAGE = `chalice ${pkg.version} - installer for the Chalice distro

Usage:
  chalice install [module...]     install modules (all of them with no arguments)
  chalice remove <module...>      remove modules
  chalice list                    list installed Pi packages (pi list)
  chalice modules                 list installable Chalice modules
  chalice --help                  show this help

Flags:
  --dry-run    print the pi commands without running them
  --local      write to the project's .pi/settings.json instead of the global one

Modules:
${MODULES.map((m) => `  ${m.name.padEnd(20)} ${m.description}`).join("\n")}

Examples:
  chalice install                 install everything
  chalice install header          install one module
  chalice install modes status-line   install the pair that shows a mode badge

Pi must already be installed (npm i -g @earendil-works/pi-coding-agent).
The legacy @leolastforce/chalice fork also owns the "chalice" binary name; remove it with
"npm rm -g @leolastforce/chalice" before installing this CLI globally.`;

function fail(message) {
	console.error(message);
	process.exit(1);
}

function ensurePi() {
	const probe = spawnSync("pi", ["--version"], { stdio: "ignore" });
	if (probe.error) {
		fail("Pi is not on PATH. Install it first: npm i -g @earendil-works/pi-coding-agent");
	}
}

function runPi(args) {
	const result = spawnSync("pi", args, { stdio: "inherit" });
	return result.status === 0;
}

function resolveModule(name) {
	const key = name.startsWith("npm:") ? name.slice(4) : name;
	return BY_KEY.get(key);
}

function resolveModules(names, { requireOne = false } = {}) {
	if (names.length === 0) {
		if (requireOne) fail('Name at least one module. Run "chalice modules" to see them.');
		return MODULES;
	}
	if (names.includes("all")) return MODULES;

	const resolved = [];
	const unknown = [];
	for (const name of names) {
		const module = resolveModule(name);
		if (module) resolved.push(module);
		else unknown.push(name);
	}
	if (unknown.length > 0) {
		fail(
			`Unknown module${unknown.length === 1 ? "" : "s"}: ${unknown.join(", ")}\n` +
				`Available: ${MODULES.map((m) => m.name).join(", ")}`,
		);
	}
	return [...new Map(resolved.map((m) => [m.name, m])).values()];
}

function printModules() {
	const rows = MODULES.map((m) => [m.name, m.pkg, m.version, m.description]);
	const width = (index) => Math.max(...rows.map((row) => row[index].length));
	const nameWidth = width(0);
	const pkgWidth = width(1);
	console.log(`${"MODULE".padEnd(nameWidth)}  ${"PACKAGE".padEnd(pkgWidth)}  VERSION  DESCRIPTION`);
	for (const [name, pkgName, version, description] of rows) {
		console.log(`${name.padEnd(nameWidth)}  ${pkgName.padEnd(pkgWidth)}  ${version.padEnd(7)}  ${description}`);
	}
}

function main(argv) {
	const flags = new Set(argv.filter((arg) => arg.startsWith("--")));
	const positional = argv.filter((arg) => !arg.startsWith("--"));
	const command = positional[0];
	const names = positional.slice(1);

	if (flags.has("--help") || flags.has("-h") || command === "help" || command === undefined) {
		console.log(USAGE);
		return 0;
	}
	if (flags.has("--version")) {
		console.log(pkg.version);
		return 0;
	}

	switch (command) {
		case "modules": {
			printModules();
			return 0;
		}
		case "list": {
			ensurePi();
			return runPi(["list"]) ? 0 : 1;
		}
		case "install": {
			const modules = resolveModules(names);
			ensurePi();
			const local = flags.has("--local");
			const dryRun = flags.has("--dry-run");
			const failures = [];
			for (const [index, module] of modules.entries()) {
				const args = ["install", `npm:${module.pkg}`, ...(local ? ["--local"] : [])];
				if (dryRun) {
					console.log(`pi ${args.join(" ")}`);
					continue;
				}
				console.log(`\n[${index + 1}/${modules.length}] ${module.name}`);
				if (!runPi(args)) failures.push(module.name);
			}
			if (dryRun) return 0;
			const installed = modules.length - failures.length;
			console.log(`\nInstalled ${installed}/${modules.length} module(s).`);
			if (failures.length > 0) {
				console.error(`Failed: ${failures.join(", ")}`);
				return 1;
			}
			return 0;
		}
		case "remove": {
			const modules = resolveModules(names, { requireOne: true });
			ensurePi();
			const local = flags.has("--local");
			const dryRun = flags.has("--dry-run");
			const failures = [];
			for (const [index, module] of modules.entries()) {
				const args = ["remove", `npm:${module.pkg}`, ...(local ? ["--local"] : [])];
				if (dryRun) {
					console.log(`pi ${args.join(" ")}`);
					continue;
				}
				console.log(`\n[${index + 1}/${modules.length}] ${module.name}`);
				if (!runPi(args)) failures.push(module.name);
			}
			if (dryRun) return 0;
			const removed = modules.length - failures.length;
			console.log(`\nRemoved ${removed}/${modules.length} module(s).`);
			if (failures.length > 0) {
				console.error(`Failed: ${failures.join(", ")}`);
				return 1;
			}
			return 0;
		}
		default:
			console.error(`Unknown command: ${command}\n`);
			console.log(USAGE);
			return 1;
	}
}

process.exit(main(process.argv.slice(2)));
