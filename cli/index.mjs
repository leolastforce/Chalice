#!/usr/bin/env node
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
		version: "0.1.1",
		description: "/changename, /username, /delete and the username prompt section.",
	},
	{
		name: "code-index",
		version: "0.1.2",
		description: "Semantic code index and search tools backed by LanceDB.",
	},
	{
		name: "conversation-history",
		version: "0.1.2",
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
		version: "0.1.11",
		description: "Custom startup header with banner modes, logo and tips.",
		aliases: ["welcome-screen", "header-screen"],
	},
	{
		name: "memory",
		version: "0.1.1",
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
		version: "0.1.1",
		description: "Act/Plan workflows and Ask/Project Auto/YOLO policies with tool allocation and sandboxing.",
		aliases: ["permission-modes"],
	},
	{
		name: "output-digest",
		version: "0.1.0",
		description: "Digest oversized tool output into head, notable middle lines and tail.",
	},
	{
		name: "settings",
		version: "0.1.1",
		description: "The /chalicesettings hub other modules register into.",
	},
	{
		name: "status-line",
		version: "0.1.2",
		description: "Flat line under the editor: mode, cwd, branch, model, cost, context.",
	},
	{
		name: "subagents",
		version: "0.75.0",
		description: "Single-agent delegation and scripted multi-agent workflows.",
	},
	{
		name: "themes",
		version: "0.1.1",
		description: "Chalice's theme pack, mirrored into Pi's theme directory.",
	},
	{
		name: "undo",
		package: "undo-redo",
		version: "0.1.6",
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
  chalice install [module...]     pick modules from a checklist, or install the named ones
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
  chalice install                 pick modules from the checklist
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
		fail(
			"Chalice is a big bundle of Pi extensions to make pi a coherent harness instantly! The install failed becuase Pi is not on PATH. Install it first!",
		);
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

function truncate(text, max) {
	if (max <= 0) return "";
	return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/**
 * Interactive module picker for `chalice install`. The first row installs the current
 * selection; below it every module can be toggled. Partial selections confirm first.
 */
function selectModules({ local }) {
	const moduleWidth = Math.max(...MODULES.map((module) => module.name.length));
	const useColor = process.env.NO_COLOR === undefined;
	const paint = (code, text) => (useColor ? `\x1b[${code}m${text}\x1b[0m` : text);
	const state = {
		focus: 0,
		scroll: 0,
		screen: "list",
		message: "",
		checked: new Set(MODULES.map((module) => module.name)),
	};

	const checkedModules = () => MODULES.filter((module) => state.checked.has(module.name));

	return new Promise((resolve) => {
		const input = process.stdin;
		const output = process.stdout;
		let done = false;
		let rawMode = false;
		let altScreen = false;

		const cleanup = () => {
			output.off("resize", onResize);
			input.off("data", onData);
			input.off("end", onEnd);
			if (rawMode) {
				try {
					input.setRawMode(false);
				} catch {
					// Terminal may already be gone during teardown.
				}
			}
			input.pause();
			if (altScreen) output.write("\x1b[?25h\x1b[?1049l");
		};

		const finish = (result) => {
			if (done) return;
			done = true;
			cleanup();
			resolve(result);
		};

		const onEnd = () => finish(null);

		const writeFrame = (lines) => {
			output.write(`\x1b[H\x1b[2J${lines.join("\n")}`);
		};

		const renderList = () => {
			const cols = output.columns || 80;
			const rows = output.rows || 24;
			const selectable = MODULES.length + 1;
			const available = Math.max(1, rows - 5);
			if (state.focus < state.scroll) state.scroll = state.focus;
			if (state.focus >= state.scroll + available) state.scroll = state.focus - available + 1;
			state.scroll = Math.max(0, Math.min(state.scroll, Math.max(0, selectable - available)));

			const allChecked = state.checked.size === MODULES.length;
			const actionLabel = allChecked ? paint("1", "Confirm Install all") : paint("1", "Confirm Install");
			const lines = [
				paint("1", "Welcome to the chalice installer!"),
				"", // newline
				'Chalice is essentially split Pi extensions, with each being an individual "Module"',
				paint(
					"3",
					"Untick the modules you may not want, then Confirm Install will run the extension installation commands for you recursively",
				),
				"", // newline
			];

			for (let position = state.scroll; position < Math.min(selectable, state.scroll + available); position += 1) {
				const focused = position === state.focus;
				if (position === 0) {
					const cue = focused ? paint("36", "❯") : " ";
					const label =
						!allChecked && state.checked.size === 0
							? paint("2", actionLabel)
							: focused
								? paint("1", actionLabel)
								: actionLabel;
					lines.push(`${cue} ${label}`);
					continue;
				}
				const module = MODULES[position - 1];
				const checked = state.checked.has(module.name);
				const cue = focused ? paint("36", "❯") : " ";
				const box = checked ? paint("32", "[x]") : paint("2", "[ ]");
				const name = module.name.padEnd(moduleWidth);
				const description = truncate(module.description, cols - moduleWidth - 9);
				const label = description ? `${name}  ${description}` : name.trimEnd();
				lines.push(`${cue} ${box} ${focused ? paint("1", label) : label}`);
			}

			lines.push("");
			lines.push(
				state.message
					? paint("33", state.message)
					: paint("2", "↑/↓ move · space toggle · enter select · esc cancel · note: remember to have fun in life sometimes"),
			);
			writeFrame(lines);
		};

		const renderConfirm = () => {
			const selected = checkedModules();
			const excluded = MODULES.filter((module) => !state.checked.has(module.name));
			const lines = [
				paint("1", "Chalice installer"),
				"",
				"You are installing every Chalice package except;",
				"",
				...excluded.map((module) => `  ${module.name}`),
				"",
				paint("1", "Notes:"),
				"  - chalice-shared is installed automatically as a dependency; it is never installed directly.",
			];
			if (!state.checked.has("settings")) {
				lines.push("  - /chalicesettings is not selected; module settings fall back to their defaults.");
			}
			lines.push(
				`  - ${local ? "Installing into this project (.pi/settings.json)." : "Installing into the global Pi configuration."}`,
			);
			lines.push("");
			lines.push(
				`${paint("1", `enter install ${selected.length} module${selected.length === 1 ? "" : "s"}`)} · esc back`,
			);
			writeFrame(lines);
		};

		const render = () => {
			if (state.screen === "confirm") renderConfirm();
			else renderList();
		};

		const toggle = () => {
			if (state.focus === 0) return;
			const module = MODULES[state.focus - 1];
			if (state.checked.has(module.name)) state.checked.delete(module.name);
			else state.checked.add(module.name);
			render();
		};

		const activate = () => {
			if (state.focus > 0) {
				toggle();
				return;
			}
			const selected = checkedModules();
			if (selected.length === 0) {
				state.message = "Select at least one module to install.";
				render();
				return;
			}
			if (selected.length === MODULES.length) {
				finish(selected);
				return;
			}
			state.screen = "confirm";
			state.message = "";
			render();
		};

		const handleKey = (key) => {
			if (done) return;
			if (key === "\x03") {
				finish(null);
				return;
			}
			if (state.screen === "confirm") {
				if (key === "\r" || key === "\n") finish(checkedModules());
				else if (key === "\x1b" || key === "q") {
					state.screen = "list";
					render();
				}
				return;
			}
			if (key === "\x1b") {
				finish(null);
				return;
			}
			state.message = "";
			if (key === "\x1b[A" || key === "k") {
				state.focus = Math.max(0, state.focus - 1);
				render();
			} else if (key === "\x1b[B" || key === "j") {
				state.focus = Math.min(MODULES.length, state.focus + 1);
				render();
			} else if (key === " ") {
				toggle();
			} else if (key === "\r" || key === "\n") {
				activate();
			}
		};

		const onData = (chunk) => {
			const text = chunk.toString();
			const re = /\x1b(?:O.|\[[0-9;]*[A-Za-z~])|[\s\S]/gu;
			for (const match of text.matchAll(re)) {
				if (done) break;
				handleKey(match[0]);
			}
		};

		const onResize = () => render();
		input.setRawMode(true);
		rawMode = true;
		input.resume();
		input.on("data", onData);
		input.on("end", onEnd);
		output.on("resize", onResize);
		output.write("\x1b[?1049h\x1b[?25l");
		altScreen = true;
		render();
	});
}

async function main(argv) {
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
			const local = flags.has("--local");
			const dryRun = flags.has("--dry-run");
			let modules;
			if (names.length === 0 && process.stdin.isTTY && process.stdout.isTTY) {
				ensurePi();
				modules = await selectModules({ local });
				if (!modules) {
					console.log("Install cancelled.");
					return 0;
				}
			} else {
				modules = resolveModules(names);
				ensurePi();
			}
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

process.exit(await main(process.argv.slice(2)));
