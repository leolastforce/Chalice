#!/usr/bin/env node
/**
 * Generates the documentation site sources from the files that already exist in the repo:
 * every `Chalice/<Module>/README.md` becomes a module page, every
 * `Chalice/SubAgents/docs/<name>.md` becomes a subagents page, and the root `assets/` images are
 * copied into the site's public dir.
 *
 * The markdown stays where it is, so npm pages and the repo keep showing full docs and the site
 * cannot drift from them. Generated files are not committed; `npm run docs:build` regenerates them.
 */
import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { dirname, join, posix, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DOCS = join(ROOT, "docs");
const MODULE_ROOT = join(ROOT, "Chalice");
const BLOB = "https://github.com/leolastforce/Chalice/blob/main";
const REPO_URL = "https://github.com/leolastforce/Chalice";

/** A chalice banner blockquote at the top of a README. Site chrome already says this. */
const BANNER = /^> This is a chalice (?:package|library)[^\n]*\n+/;

/** Repo-relative posix path for anything on disk. */
const repoPath = (absolute) => relative(ROOT, absolute).split(sep).join("/");

function readModuleDirs() {
	const names = readdirSync(MODULE_ROOT).filter((name) => {
		const dir = join(MODULE_ROOT, name);
		return statSync(dir).isDirectory() && existsSync(join(dir, "package.json"));
	});

	return names.map((name) => {
		const dir = join(MODULE_ROOT, name);
		const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
		const readme = join(dir, "README.md");
		return {
			dir,
			pkgName: manifest.name ?? `@leolastforce/chalice-${name.toLowerCase()}`,
			description: stripOrigin(manifest.description ?? ""),
			readme: existsSync(readme) ? readme : undefined,
		};
	});
}

/** Module descriptions start with a provenance tag that means nothing on the site. */
function stripOrigin(description) {
	return description
		.replace(/^\[ORIGINAL EXTENSION:[^\]]*\]\s*/, "")
		.replace(/\s+/g, " ")
		.trim();
}

/** `@leolastforce/chalice-active-task` -> `active-task`. */
const slugOf = (pkgName) => pkgName.replace(/^@[^/]+\//, "").replace(/^chalice-/, "");
/**
 * A fenced code block opener. READMEs also use ```inline``` spans, and a backtick fence cannot
 * carry backticks in its info string, so those lines are not fences.
 */
function isFence(line) {
	const match = /^\s{0,3}(`{3,}|~{3,})(.*)$/.exec(line);
	if (!match) return false;
	return match[1].startsWith("~") || !match[2].includes("`");
}

function firstHeading(markdown) {
	let fenced = false;
	for (const line of markdown.split("\n")) {
		if (isFence(line)) fenced = !fenced;
		else if (!fenced && /^#\s+/.test(line)) return line.replace(/^#\s+/, "").trim();
	}
	return undefined;
}

/** Turns a package slug into a readable title for READMEs that have no heading. */
function humanize(slug) {
	const words = slug.split("-");
	return words.map((word, index) => (index === 0 ? word[0].toUpperCase() + word.slice(1) : word)).join(" ");
}

const IMAGE = /\.(?:png|jpe?g|svg|webp|gif)$/i;
const SKIP_DIRS = new Set(["node_modules"]);

/**
 * Rewrites relative links and image sources: pages and images that exist in the repo get a site
 * route, anything else (a README pointing at `CREDITS.md`, say) gets a GitHub link so nothing
 * renders as a dead internal link.
 */
function rewriteTarget(target, sourcePath, site) {
	if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\/)/i.test(target)) return undefined;

	const [rawPath, hash = ""] = target.split("#");
	const resolved = posix.normalize(posix.join(posix.dirname(sourcePath), rawPath));
	const suffix = hash ? `#${hash}` : "";

	if (resolved in site.routes) return `${site.routes[resolved]}${suffix}`;
	if (resolved in site.assets) return site.assets[resolved];
	return `${BLOB}/${resolved}${suffix}`;
}

function rewriteLinks(markdown, sourcePath, site) {
	const withLinks = markdown.replace(/(!?\[[^\]]*\]\()([^()\s]+)(\))/g, (match, open, target, close) => {
		const rewritten = rewriteTarget(target, sourcePath, site);
		return rewritten === undefined ? match : `${open}${rewritten}${close}`;
	});

	// Raw HTML in markdown (tables of screenshots, most of the time) keeps its own attributes.
	return withLinks.replace(/(\b(?:src|href)=")([^"]+)(")/g, (match, open, target, close) => {
		const rewritten = rewriteTarget(target, sourcePath, site);
		return rewritten === undefined ? match : `${open}${rewritten}${close}`;
	});
}

/** Tags the docs are allowed to use. Anything else (`<3`, `<id>`) is text, not HTML. */
const HTML_TAGS = new Set([
	"a",
	"b",
	"blockquote",
	"br",
	"code",
	"col",
	"colgroup",
	"dd",
	"del",
	"details",
	"div",
	"dl",
	"dt",
	"em",
	"figcaption",
	"figure",
	"hr",
	"i",
	"iframe",
	"img",
	"ins",
	"kbd",
	"li",
	"mark",
	"ol",
	"p",
	"picture",
	"pre",
	"s",
	"samp",
	"small",
	"source",
	"span",
	"strong",
	"sub",
	"summary",
	"sup",
	"table",
	"tbody",
	"td",
	"tfoot",
	"th",
	"thead",
	"tr",
	"u",
	"ul",
	"var",
	"video",
	"wbr",
]);

/**
 * Vue fails to compile a template containing an unknown element, so a README sentence like
 * "a light privacy check <3" would break the build. Escapes unknown tags and Vue interpolations
 * outside fenced blocks and inline code, leaving real HTML (screenshot tables) alone.
 */
function escapeMarkdown(markdown) {
	let fenced = false;

	return markdown
		.split("\n")
		.map((line) => {
			if (isFence(line)) {
				fenced = !fenced;
				return line;
			}
			if (fenced) return line;

			return line
				.split(/(`[^`\n]*`)/)
				.map((segment, index) => (index % 2 === 1 ? segment : escapeSegment(segment)))
				.join("");
		})
		.join("\n");
}

function escapeSegment(text) {
	return text
		.replace(/<(\/?)([a-zA-Z][a-zA-Z0-9-]*)?/g, (match, slash, name) =>
			!name || HTML_TAGS.has(name.toLowerCase()) ? match : `&lt;${slash}${name}`,
		)
		.replace(/\{\{/g, "&#123;&#123;");
}
/** Some sources (the CLI README) carry a heading that would read oddly as a site page title. */
function renameFirstHeading(markdown, title) {
	const lines = markdown.split("\n");
	let fenced = false;

	for (let index = 0; index < lines.length; index++) {
		if (isFence(lines[index])) fenced = !fenced;
		else if (!fenced && /^#\s+/.test(lines[index])) {
			lines[index] = `# ${title}`;
			break;
		}
	}

	return lines.join("\n");
}

function renderPage({ body, sourcePath, title, description, site, renameHeading = false }) {
	const stripped = escapeMarkdown(body.replace(BANNER, "").replace(/^\n+/, ""));
	const headed = firstHeading(stripped) ? stripped : `# ${title}\n\n${stripped}`;
	const withHeading = renameHeading ? renameFirstHeading(headed, title) : headed;
	const linked = rewriteLinks(withHeading, sourcePath, site);
	const frontmatter = `---\ntitle: ${JSON.stringify(title)}\ndescription: ${JSON.stringify(description ?? "")}\n---\n\n`;

	return `${frontmatter}${linked.trimEnd()}\n\n---\n\nSource: [\`${sourcePath}\`](${BLOB}/${sourcePath})\n`;
}

function writePage(file, contents) {
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, contents);
}

function walkImages(dir) {
	const files = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (entry.name.startsWith(".") || SKIP_DIRS.has(entry.name)) continue;
		const path = join(dir, entry.name);
		if (entry.isDirectory()) files.push(...walkImages(path));
		else if (IMAGE.test(entry.name)) files.push(path);
	}
	return files;
}

/** Module images are namespaced so two modules shipping `before.svg` cannot collide. */
function collectAssets(moduleDirs) {
	const assets = new Map();

	for (const name of readdirSync(join(ROOT, "assets"))) {
		if (IMAGE.test(name)) assets.set(`assets/${name}`, `/assets/${name}`);
	}

	for (const module of moduleDirs) {
		const slug = slugOf(module.pkgName);
		for (const file of walkImages(module.dir)) assets.set(repoPath(file), `/assets/${slug}-${posix.basename(file)}`);
	}

	return assets;
}

function walkMarkdown(dir) {
	const files = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) files.push(...walkMarkdown(path));
		else if (entry.name.endsWith(".md")) files.push(path);
	}
	return files;
}

/** Only images a page actually points at are copied; the site does not ship the whole assets dir. */
function copyAssets(assets) {
	const target = join(DOCS, "public", "assets");
	rmSync(target, { recursive: true, force: true });
	mkdirSync(target, { recursive: true });

	const used = new Set();
	for (const dir of ["modules", "subagents", "guide"]) {
		const root = join(DOCS, dir);
		if (!existsSync(root)) continue;
		for (const file of walkMarkdown(root)) {
			for (const match of readFileSync(file, "utf8").matchAll(/\/assets\/[^)\s"']+/g)) used.add(match[0]);
		}
	}

	for (const [source, route] of assets) {
		if (used.has(route)) copyFileSync(join(ROOT, source), join(target, route));
	}
}

/** Module pages link back to the subagents docs, and both share one route table. */
function syncSubagentDocs(site) {
	const source = join(MODULE_ROOT, "SubAgents", "docs");
	if (!existsSync(source)) return [];

	const items = [];
	for (const name of readdirSync(source)
		.filter((entry) => entry.endsWith(".md"))
		.sort()) {
		const absolute = join(source, name);
		const path = repoPath(absolute);
		const body = readFileSync(absolute, "utf8");
		const slug = name.replace(/\.md$/, "");
		const title = firstHeading(body) ?? humanize(slug);

		writePage(
			join(DOCS, "subagents", `${slug}.md`),
			renderPage({ body, sourcePath: path, title, description: `Subagents: ${title}`, site }),
		);
		items.push({ text: title, link: site.routes[path] });
	}

	writePage(join(DOCS, "subagents", "index.md"), renderSubagentIndex(items));
	return items;
}

function renderSubagentIndex(items) {
	const list = items.map((item) => `- [${item.text}](${item.link})`).join("\n");
	return `---\ntitle: Subagents\n---\n\n# Subagents\n\nGenerated from [\`Chalice/SubAgents/docs\`](${REPO_URL}/tree/main/Chalice/SubAgents/docs).\n\n${list}\n`;
}

function renderModuleIndex(modules) {
	const list = modules
		.map((module) => `| [${module.title}](${module.link}) | ${module.description.replace(/\|/g, "\\|")} |`)
		.join("\n");

	return `---\ntitle: Modules\n---\n\n# Modules\n\nEvery Chalice module installs on its own. Name after \`chalice\` is the package suffix: \`npm install @leolastforce/chalice-<name>\`.\n\n| Module | Description |\n|:---|:---|\n${list}\n`;
}

function renderGuideIndex() {
	const body = [
		"# Install",
		"",
		"Chalice is a bundle of Pi extension packages. Install Pi first, then:",
		"",
		"```bash",
		"npx @leolastforce/chalice-cli install",
		"```",
		"",
		"Every module installs and works on its own, so you can remove the ones you do not want with `chalice remove <name>`.",
		"See [Install and CLI](/guide/cli) for flags and module names, or [Modules](/modules/) for what each one does.",
	];

	return `---\ntitle: Install\n---\n\n${body.join("\n")}\n`;
}

function main() {
	const moduleDirs = readModuleDirs();

	// Two passes: routes first (links need them), then pages.
	const routes = {};
	for (const module of moduleDirs)
		routes[`Chalice/${posix.basename(module.dir)}/README.md`] = `/modules/${slugOf(module.pkgName)}`;
	const subagentDocs = join(MODULE_ROOT, "SubAgents", "docs");
	if (existsSync(subagentDocs)) {
		for (const name of readdirSync(subagentDocs).filter((entry) => entry.endsWith(".md"))) {
			routes[`Chalice/SubAgents/docs/${name}`] = `/subagents/${name.replace(/\.md$/, "")}`;
		}
	}

	const cliReadme = join(ROOT, "cli", "README.md");
	if (existsSync(cliReadme)) routes["cli/README.md"] = "/guide/cli";

	const site = { routes, assets: collectAssets(moduleDirs) };

	rmSync(join(DOCS, "modules"), { recursive: true, force: true });
	rmSync(join(DOCS, "subagents"), { recursive: true, force: true });
	rmSync(join(DOCS, "guide"), { recursive: true, force: true });

	writePage(join(DOCS, "guide", "index.md"), renderGuideIndex());
	writePage(
		join(DOCS, "guide", "cli.md"),
		renderPage({
			body: readFileSync(cliReadme, "utf8"),
			sourcePath: "cli/README.md",
			title: "Install and CLI",
			description: "Install Chalice and manage its modules with the chalice CLI.",
			site,
			renameHeading: true,
		}),
	);

	const modules = [];
	for (const module of moduleDirs) {
		if (!module.readme) continue;

		const path = repoPath(module.readme);
		const slug = slugOf(module.pkgName);
		const body = readFileSync(module.readme, "utf8");
		const title = firstHeading(body.replace(BANNER, "")) ?? humanize(slug);
		const link = routes[path];

		writePage(
			join(DOCS, "modules", `${slug}.md`),
			renderPage({ body, sourcePath: path, title, description: module.description, site }),
		);
		modules.push({ title, link, description: module.description });
	}

	modules.sort((a, b) => a.title.localeCompare(b.title));
	writePage(join(DOCS, "modules", "index.md"), renderModuleIndex(modules));

	const subagentItems = syncSubagentDocs(site);
	copyAssets(site.assets);

	const sidebar = [{ text: "Guide", items: [{ text: "Install and CLI", link: "/guide/cli" }] }];
	sidebar.push({ text: "Modules", items: modules.map(({ title, link }) => ({ text: title, link })) });
	if (subagentItems.length > 0) sidebar.push({ text: "Subagents", items: subagentItems });

	writePage(join(DOCS, ".vitepress", "sidebar.generated.json"), `${JSON.stringify(sidebar, null, "\t")}\n`);
	console.log(`docs: ${modules.length} modules, ${subagentItems.length} subagent pages, 1 guide page`);
}

main();
