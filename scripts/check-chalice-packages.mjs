#!/usr/bin/env node
/**
 * Guards the Chalice package set against the ways it can silently rot:
 * a manifest pointing at a path that no longer exists, a host package copied into
 * `dependencies`, and version drift between a module and `chalice-shared`.
 *
 * Runs in `npm run check`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const SCOPE = "@leolastforce/";
const SHARED = "@leolastforce/chalice-shared";
const MODULES_DIR = "Chalice";
/** Directories that are code libraries, not installable Pi packages. */
const LIBRARIES = new Set(["Shared"]);
/** Maintained forks of upstream Pi packages. They keep upstream version numbers. */
const VENDORED = new Set(["HashlineEditing", "HeaderFull", "ModelSelector", "SubAgents", "UndoRedo", "WebAccess"]);
/** Pi manifest keys whose values are paths that must exist on disk. */
const RESOURCE_KEYS = ["skills", "prompts", "themes"];
/** Packages Pi supplies to every extension. A copy in `dependencies` bypasses the loader's mapping. */
const HOST_PACKAGES = [
	"@earendil-works/pi-coding-agent",
	"@earendil-works/pi-agent-core",
	"@earendil-works/pi-ai",
	"@earendil-works/pi-tui",
	"typebox",
];

const problems = [];
const fail = (message) => problems.push(message);

function isDirectory(path) {
	try {
		return statSync(path).isDirectory();
	} catch {
		return false;
	}
}

function readManifest(dir) {
	const path = join(dir, "package.json");
	if (!existsSync(path)) return undefined;
	try {
		return { path, manifest: JSON.parse(readFileSync(path, "utf8")) };
	} catch (error) {
		fail(`${path}: invalid JSON (${error instanceof Error ? error.message : String(error)})`);
		return undefined;
	}
}

/** Source of every module file, so import checks read the tree once. */
function readSources(dir) {
	return readdirSync(dir, { recursive: true })
		.filter((file) => typeof file === "string" && /\.(m|c)?ts$/.test(file) && !file.includes("node_modules"))
		.map((file) => readFileSync(join(dir, file), "utf8"));
}

const dirs = readdirSync(MODULES_DIR)
	.filter((name) => !name.startsWith(".") && isDirectory(join(MODULES_DIR, name)))
	.sort();

const modules = [];
for (const name of dirs) {
	const dir = join(MODULES_DIR, name);
	const entry = readManifest(dir);
	if (!entry) {
		if (!LIBRARIES.has(name)) fail(`${dir}: no package.json; every module directory must declare a Pi package`);
		continue;
	}
	modules.push({ dir, name, sources: readSources(dir), ...entry });
}

const shared = modules.find((module) => module.manifest.name === SHARED);
if (!shared) fail(`${MODULES_DIR}: no package named ${SHARED}; modules import their settings helpers from it`);

/** Owned packages share a major.minor line; vendored forks track upstream. */
const shipped = modules.filter((module) => !VENDORED.has(module.name));
const versionLine = String(shared?.manifest.version ?? "")
	.split(".")
	.slice(0, 2)
	.join(".");

for (const { dir, name, path, manifest, sources } of modules) {
	const isLibrary = LIBRARIES.has(name);

	if (typeof manifest.name !== "string" || !manifest.name.startsWith(SCOPE)) {
		fail(`${path}: name ${JSON.stringify(manifest.name)} must start with ${SCOPE}`);
	}
	if (typeof manifest.version !== "string") fail(`${path}: missing version`);

	const pi = manifest.pi;
	if (!pi || typeof pi !== "object") {
		if (!isLibrary) fail(`${path}: missing "pi" manifest; Pi would discover nothing`);
	} else {
		if (!isLibrary) {
			const extensions = pi.extensions;
			if (!Array.isArray(extensions) || extensions.length === 0) {
				fail(`${path}: "pi.extensions" must list at least one entry`);
			}
			for (const entryPath of extensions ?? []) {
				if (typeof entryPath !== "string" || entryPath.startsWith("!")) continue;
				if (!existsSync(join(dir, entryPath.replace(/^\.\//, "")))) {
					fail(`${path}: pi.extensions entry ${entryPath} does not exist`);
				}
			}
		}
		for (const key of RESOURCE_KEYS) {
			for (const entryPath of Array.isArray(pi[key]) ? pi[key] : []) {
				if (typeof entryPath !== "string" || entryPath.startsWith("!")) continue;
				if (!existsSync(join(dir, entryPath.replace(/^\.\//, "")))) {
					fail(`${path}: pi.${key} entry ${entryPath} does not exist`);
				}
			}
		}
	}

	for (const hostPackage of HOST_PACKAGES) {
		const imported = sources.some((source) => new RegExp(`from\\s+["']${hostPackage}["']`).test(source));
		if (manifest.dependencies?.[hostPackage] !== undefined) {
			fail(`${path}: ${hostPackage} is host-provided; use peerDependencies with "*", not dependencies`);
		}
		if (imported && manifest.peerDependencies?.[hostPackage] === undefined) {
			fail(`${path}: imports ${hostPackage} but declares no peerDependency for it`);
		}
	}

	const declared = manifest.dependencies?.[SHARED];
	if (declared !== undefined && declared !== shared?.manifest.version) {
		fail(`${path}: depends on ${SHARED}@${declared} but Shared is ${shared?.manifest.version}`);
	}
	const importsShared = sources.some((source) => source.includes(`"${SHARED}"`));
	if (importsShared && declared === undefined) {
		fail(`${path}: imports ${SHARED} but does not declare it in dependencies`);
	}
}

/** Patch releases stay per package; the major.minor line moves for everyone together. */
const versionLines = new Map();
for (const module of shipped) {
	const [major, minor] = String(module.manifest.version ?? "").split(".");
	if (!major || !minor) continue;
	const line = `${major}.${minor}`;
	const owners = versionLines.get(line) ?? [];
	owners.push(module.manifest.name);
	versionLines.set(line, owners);
}
if (versionLines.size > 1) {
	const detail = [...versionLines].map(([line, names]) => `${line}.x: ${names.join(", ")}`).join("; ");
	fail(`chalice-* packages must share one major.minor version, found ${detail}`);
}

if (problems.length > 0) {
	for (const problem of problems) console.error(problem);
	console.error(`\n${problems.length} problem(s) in the Chalice package set.`);
	process.exit(1);
}

const vendored = modules.length - shipped.length;
console.log(
	`${modules.length} Chalice packages ok (${shipped.length} chalice-* on ${versionLine}.x, ${vendored} vendored).`,
);
