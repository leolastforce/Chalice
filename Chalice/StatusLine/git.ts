import { readFileSync, statSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";

/** How long a resolved branch is reused before the git metadata is read again. */
const CACHE_MS = 1000;

interface CacheEntry {
	branch: string | undefined;
	readAt: number;
}

const cache = new Map<string, CacheEntry>();

function readHead(headPath: string): string | undefined {
	let head: string;
	try {
		head = readFileSync(headPath, "utf8").trim();
	} catch {
		return undefined;
	}
	if (head.startsWith("ref:")) {
		const ref = head.slice(4).trim();
		const prefix = "refs/heads/";
		return ref.startsWith(prefix) ? ref.slice(prefix.length) : ref.slice(ref.lastIndexOf("/") + 1) || undefined;
	}
	// A branch name can also be written verbatim by reftable backends.
	if (head.length > 0 && !/^[0-9a-f]{40,64}$/i.test(head)) return head;
	return "detached";
}

/** Resolve the git directory for a working tree, following `.git` files used by worktrees. */
function resolveGitHead(cwd: string): string | undefined {
	let current = resolve(cwd);
	for (;;) {
		const candidate = resolve(current, ".git");
		const stat = statSync(candidate, { throwIfNoEntry: false });
		if (stat?.isDirectory()) return resolve(candidate, "HEAD");
		if (stat?.isFile()) {
			let pointer: string;
			try {
				pointer = readFileSync(candidate, "utf8").trim();
			} catch {
				return undefined;
			}
			if (pointer.startsWith("gitdir:")) {
				const target = pointer.slice("gitdir:".length).trim();
				return resolve(current, isAbsolute(target) ? target : resolve(dirname(candidate), target), "HEAD");
			}
			return undefined;
		}
		const parent = dirname(current);
		if (parent === current) return undefined;
		current = parent;
	}
}

/**
 * Current git branch for a working directory, or undefined outside a repository.
 * Read without shelling out to `git`, so the status line stays usable when git is not installed.
 */
export function readGitBranch(cwd: string): string | undefined {
	const now = Date.now();
	const cached = cache.get(cwd);
	if (cached && now - cached.readAt < CACHE_MS) return cached.branch;
	const headPath = resolveGitHead(cwd);
	const branch = headPath ? readHead(headPath) : undefined;
	cache.set(cwd, { branch, readAt: now });
	return branch;
}

/** Shorten an absolute path for display, replacing the home directory with `~`. */
export function formatCwd(cwd: string, home: string | undefined): string {
	if (cwd === home) return "~";
	if (home && cwd.startsWith(`${home}/`)) return `~${cwd.slice(home.length)}`;
	return cwd;
}
