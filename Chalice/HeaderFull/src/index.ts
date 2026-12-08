import {
  getAgentDir,
  SessionManager,
  VERSION,
  type ExtensionAPI,
  type ExtensionContext,
  type SessionInfo,
  type Theme,
} from "@earendil-works/pi-coding-agent";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import {
  type Component,
  type Container,
  Spacer,
  type TUI,
  truncateToWidth,
  visibleWidth,
  wrapTextWithAnsi,
} from "@earendil-works/pi-tui";
import {
  CHALICE_SETTINGS_EVENT,
  type ChaliceSettingsSection,
  type LogoColorMode,
  type LogoTypeMode,
  getUsername as readUsername,
  readChaliceSettings,
  registerChaliceSettingsSection,
} from "@leolastforce/chalice-shared";

export const WELCOME_SIDE_PADDING = 4;
type HeaderBannerMode = "full" | "simple" | "compact" | "none";
const MAX_STACKED_COLUMN_WIDTH = 80;
/** Narrowest resource column worth placing beside the brand block. */
const MIN_RESOURCE_COLUMN_WIDTH = 28;
/** Widest the resource column may grow; this is what keeps the frame narrow. */
const MAX_RESOURCE_COLUMN_WIDTH = 52;
const GRID_INNER_PADDING = 3;
/** Columns the frame burns on its two borders and its inner padding. */
const FRAME_OVERHEAD = 2 + GRID_INNER_PADDING * 2;
/** Drawn between the brand block and the resource column. */
const COLUMN_DIVIDER = " │ ";
const COLUMN_DIVIDER_WIDTH = visibleWidth(COLUMN_DIVIDER);
const FRAME_VERTICAL_PADDING = 4;
const RESOURCE_POLL_INTERVAL_MS = 50;
const MAX_RESOURCE_RETRIES = 3;
const RECENT_SESSION_LIMIT = 3;
const LAYOUT_NOTICE = "Chalice welcome screen: layout unrecognized (and it's now set to show the native panel instead)";
const RESOURCE_PANEL_INDEX = 1;
const WELCOME_CONFIG_FILE = "welcome.json";

function getModeConfigDir(): string {
  return join(getAgentDir(), "extensions", "welcome-screen");
}

function getModeConfigPath(): string {
  return join(getModeConfigDir(), WELCOME_CONFIG_FILE);
}

/**
 * Tips rendered as a `Tip:` line in the banner. The banner shows one tip per
 * startup, cycling through the list in order. Edit this list, or override it
 * with a `tips` string array in the welcome-screen `welcome.json` config file.
 */
const DEFAULT_TIPS: readonly string[] = [
  "Do not take random tips from a startup screen too seriously. Except this one",
  "*Insert tip here*",
  "If you were hoping you could uninstall me, I have bad news. Probably.",
  "Be kind to food workers. You've heard of how many kings got poisoned, right?",
  "Cheh tahh sehh kee gah... Pess kahh tahh... Hm? Oh, sorry.",
  "So... come here often?",
  "Yea, you DEFINITELY come here often.",
  "..",
  "no tip for you today",
  "Alright, so you've been here for a while, maybe you don't need the tips anymore..?",
];

interface WelcomeConfig {
  tips: readonly string[];
  /** Next tip to show; persisted so startups cycle through the pool. */
  tipIndex: number;
}

function readWelcomeConfigFile(): Record<string, unknown> {
  try {
    const parsed = JSON.parse(readFileSync(getModeConfigPath(), "utf8")) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Missing or malformed config falls back to the defaults.
  }
  return {};
}

function parseTips(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items: readonly unknown[] = value;
  const tips = items.filter(
    (tip): tip is string => typeof tip === "string" && tip.trim().length > 0,
  );
  return tips.length > 0 ? tips : undefined;
}

function loadWelcomeConfig(): WelcomeConfig {
  const parsed = readWelcomeConfigFile();
  const tipIndex = parsed.tipIndex;
  return {
    tips: parseTips(parsed.tips) ?? DEFAULT_TIPS,
    tipIndex:
      typeof tipIndex === "number" && Number.isInteger(tipIndex) && tipIndex >= 0
        ? tipIndex
        : 0,
  };
}

/**
 * Writes fields into the config file, keeping anything already stored there
 * (like a custom `tips` list) when only one field changes.
 */
function writeWelcomeConfigFile(fields: Record<string, unknown>): void {
  const dir = getModeConfigDir();
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    getModeConfigPath(),
    `${JSON.stringify({ ...readWelcomeConfigFile(), ...fields }, null, 2)}\n`,
    "utf8",
  );
}

/**
 * Shows the next tip in the pool and advances the persisted cursor.
 */
function takeNextTip(config: WelcomeConfig): string {
  const { tips } = config;
  if (tips.length === 0) return "";
  const index = config.tipIndex % tips.length;
  writeWelcomeConfigFile({ tipIndex: (index + 1) % tips.length });
  return tips[index] ?? "";
}

/**
 * Reads the Welcome/Header banner type from Chalice settings. A fresh read is
 * made every time so a `/chalicesettings` change applies when the header is recreated.
 */
function loadHeaderBannerMode(ctx: ExtensionContext): HeaderBannerMode {
  return readChaliceSettings(ctx).headerBanner;
}

function loadLogoType(ctx: ExtensionContext): LogoTypeMode {
  return readChaliceSettings(ctx).logoType;
}

function loadLogoColor(ctx: ExtensionContext): LogoColorMode {
  return readChaliceSettings(ctx).logoColor;
}

/** Whether Pi's native startup resource list stays visible below the header. */
function loadShowResources(ctx: ExtensionContext): boolean {
  return readChaliceSettings(ctx).showResources;
}

function loadUsername(ctx: ExtensionContext): string | undefined {
  return readUsername(readChaliceSettings(ctx));
}

const HEADER_SECTION: ChaliceSettingsSection = {
  id: "header",
  title: "Header",
  description: "The welcome banner shown above start",
  order: 10,
  items: [
    {
      id: "banner",
      type: "enum",
      key: "headerBanner",
      label: "Banner",
      options: [
        { value: "full", label: "Full" },
        { value: "simple", label: "Simple" },
        { value: "compact", label: "Compact" },
        { value: "none", label: "None" },
      ],
      defaultValue: "full",
    },
    {
      id: "logo-type",
      type: "enum",
      key: "logoType",
      label: "Logo",
      options: [
        { value: "square", label: "Square" },
        { value: "pi", label: "Pi" },
        { value: "cat", label: "Meow" },
        { value: "penguin", label: "Tux" },
      ],
      defaultValue: "pi",
    },
    {
      id: "logo-color",
      type: "enum",
      key: "logoColor",
      label: "Logo color",
      options: [
        { value: "gradient", label: "Gradient" },
        { value: "accent", label: "Accent" },
        { value: "white", label: "White" },
        { value: "pi", label: "Coral Pi" },
      ],
      defaultValue: "pi",
    },
    {
      id: "resources",
      type: "boolean",
      key: "showResources",
      label: "Show resource values",
      description:
        "Keep Pi's startup resource list ([Context], [Skills], [Prompts], [Extensions]) below the header.",
      defaultValue: false,
    },
  ],
};

const SQUARE_BANNER = [
  "████████████",
  "██        ██",
  "██        ██",
  "██        ██",
  "██        ██",
  "████████████",
];

const PI_BANNER = [
  "██████  ",
  "██  ██  ",
  "████  ██",
  "██    ██",
];

const CAT_BANNER = [
  String.raw`  /\_/\  `,
  String.raw` ( o.o ) `,
  String.raw`  > ^ <  `,
  String.raw` /     \ `,
  String.raw`(       )`,
];

const PENGUIN_BANNER = [
  String.raw`    .--.    `,
  String.raw`   |o_o |   `,
  String.raw`   |:_/ |   `,
  String.raw`  //   \ \  `,
  String.raw` (|     | ) `,
  String.raw`/'\_   _/` + "\\",
  String.raw`\___)=(___/ pi `,
];

console.log(PENGUIN_BANNER.join("\n"));

const LOGO_BANNERS: Record<LogoTypeMode, readonly string[]> = {
  square: SQUARE_BANNER,
  pi: PI_BANNER,
  cat: CAT_BANNER,
  penguin: PENGUIN_BANNER,
};

function getBannerLines(logoType: LogoTypeMode): readonly string[] {
  return LOGO_BANNERS[logoType];
}

function getBannerWidth(logoType: LogoTypeMode): number {
  return Math.max(...getBannerLines(logoType).map((line) => visibleWidth(line)));
}

type Rgb = readonly [number, number, number];
/** Pi's brand colors, fixed across themes like Pi's own logo. */
const PI_LOGO_CORAL: Rgb = [228, 138, 122];
const PI_LOGO_BLUE: Rgb = [79, 142, 179];
const PI_LOGO_YELLOW: Rgb = [234, 182, 93];
const WHITE: Rgb = [246, 246, 246];

/** Blend two colors; `t` runs 0 (from) to 1 (to). */
function blendRgb(from: Rgb, to: Rgb, t: number): Rgb {
  return [
    Math.round(from[0] + (to[0] - from[0]) * t),
    Math.round(from[1] + (to[1] - from[1]) * t),
    Math.round(from[2] + (to[2] - from[2]) * t),
  ];
}

/**
 * Pi's brand ramp: coral, blue, yellow with blue pinned at the halfway point.
 * `t` runs 0 (coral) through 0.5 (blue) to 1 (yellow).
 */
function piBrandRgb(t: number): Rgb {
  const clamped = Math.min(1, Math.max(0, t));
  return clamped <= 0.5
    ? blendRgb(PI_LOGO_CORAL, PI_LOGO_BLUE, clamped * 2)
    : blendRgb(PI_LOGO_BLUE, PI_LOGO_YELLOW, (clamped - 0.5) * 2);
}

function rgbFgAnsi(rgb: Rgb, text: string): string {
  return `\x1b[38;2;${rgb[0]};${rgb[1]};${rgb[2]}m${text}\x1b[39m`;
}

/** The theme accent as RGB, or undefined when the terminal theme is not 24-bit. */
function accentRgb(theme: Theme): Rgb | undefined {
  const match = theme.getFgAnsi("accent").match(/^\x1b\[38;2;(\d+);(\d+);(\d+)m$/);
  if (!match) return undefined;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** Tint one banner line according to the `logoColor` setting. */
function colorizeBannerLine(
  theme: Theme,
  text: string,
  index: number,
  lineCount: number,
  bannerWidth: number,
  logoColor: LogoColorMode,
): string {
  if (logoColor === "white") return rgbFgAnsi(WHITE, text);
  const progress = lineCount <= 1 ? 0.5 : index / (lineCount - 1);
  if (logoColor === "pi") {
    // Follow the main diagonal instead of dropping straight down, so the three
    // brand colors split the logo into triangles with blue on the anti-diagonal.
    const vertical = lineCount <= 1 ? 0.5 : index / (lineCount - 1) / 2;
    let line = "";
    for (let column = 0; column < text.length; column += 1) {
      const character = text[column] ?? " ";
      if (character === " ") {
        line += character;
        continue;
      }
      const diagonal = vertical + column / Math.max(1, bannerWidth - 1) / 2;
      line += rgbFgAnsi(piBrandRgb(diagonal), character);
    }
    return line;
  }
  const accent = accentRgb(theme);
  if (logoColor === "accent" || !accent) return theme.fg("accent", text);

  const centerDistance = Math.abs(progress * 2 - 1);
  const brightness = 0.72 + (1 - centerDistance) * 0.25;
  const tint = (channel: number) =>
    Math.round(
      brightness <= 1
        ? channel * brightness
        : channel + (255 - channel) * (brightness - 1),
    );
  return rgbFgAnsi([tint(accent[0]), tint(accent[1]), tint(accent[2])], text);
}

type WelcomeSection = "Context" | "Skills" | "Prompts" | "Extensions";
const WELCOME_SECTIONS: readonly WelcomeSection[] = [
  "Context",
  "Skills",
  "Prompts",
  "Extensions",
];
const LINE_OPERATORS = [
  ["/", "commands, skills, and prompt templates"],
  ["@", "reference or attach a file"],
  ["!", "run a shell command and send its output to the model"],
  ["!!", "run a shell command without sending its output"],
] as const;

/** One row of the `[Recent Sessions]` section. */
export interface RecentSession {
  /** Session name, or the first message when the session has no name. */
  title: string;
  /** Compact age of the last activity, e.g. `3h`. */
  age: string;
}

/** Everything the header renders besides the brand block. */
interface WelcomeContent {
  tip: string;
  username?: string;
  notice?: string;
  sessions: readonly RecentSession[];
  logoType: LogoTypeMode;
  logoColor: LogoColorMode;
}

export interface WelcomeResources {
  context: string[];
  skills: string[];
  prompts: string[];
  extensions: string[];
  /** Context files inside the working directory; rendered one step brighter. */
  projectContext?: string[];
  /** Skill names loaded from the project scope; rendered one step brighter. */
  projectSkills?: string[];
  /** Prompt names loaded from the project scope; rendered one step brighter. */
  projectPrompts?: string[];
  /** Extensions loaded from npm or git packages. */
  packageExtensions?: string[];
  /** Local extension entry points outside Pi's extension directories. */
  sourceExtensions?: string[];
  /** @deprecated Use packageExtensions. */
  vendoredExtensions?: string[];
}

/**
 * Health assessment for npm-installed package extensions, gathered
 * asynchronously once the welcome header has rendered its first snapshot.
 * Local and source-path extensions are skipped: they have no registry or
 * store manifest to compare against.
 */
export type ExtensionHealthSeverity = "ok" | "behind" | "blocked" | "odd";

export interface ExtensionHealth {
  /** Installed version read from the agent npm store manifest. */
  installed?: string;
  /** Range the package is pinned to in the agent npm store's package.json. */
  declaredRange?: string;
  /** Latest published version from the npm registry, when reachable. */
  latest?: string;
  /** Bare import specifiers not covered by the package's declared deps/peers. */
  undeclaredImports?: string[];
  /** Direct dependencies whose package directory is absent from the store. */
  missingDeps?: string[];
  severity: ExtensionHealthSeverity;
}

export type ExtensionHealthMap = ReadonlyMap<string, ExtensionHealth>;

// Pi's extension loader makes the SDK scope importable without those packages
// being materialized in the npm store, so they never count as oddities.
const LOADER_BACKED_SCOPES = ["@earendil-works"];

const NPM_PACKAGE_NAME = /^(?:@[^/]+\/)?[^/@\s]+$/;

export function compareVersions(left: string, right: string): number {
  const parse = (version: string) =>
    (version.split("-", 1)[0] ?? "")
      .split(".")
      .map((part) => Number.parseInt(part, 10) || 0);
  const a = parse(left);
  const b = parse(right);
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const leftPart = a[index] ?? 0;
    const rightPart = b[index] ?? 0;
    if (leftPart !== rightPart) return leftPart < rightPart ? -1 : 1;
  }
  return 0;
}

/**
 * True when the store's declared range cannot reach the latest published
 * major — the `^1.20.0` pinned against `2.7.1` rpiv-todo shape.
 */
export function rangeBlocksMajor(
  range: string | undefined,
  latest: string | undefined,
): boolean {
  if (!range || !latest) return false;
  const normalized = range.trim();
  if (normalized === "*" || normalized === "latest") return false;
  const pinnedMajor = /^[\^~]?(\d+)(?:\.|$)/.exec(normalized)?.[1];
  const latestMajor = /^(\d+)/.exec(latest)?.[1];
  if (!pinnedMajor || !latestMajor) return false;
  return Number.parseInt(pinnedMajor, 10) < Number.parseInt(latestMajor, 10);
}

/**
 * Import specifiers in source, with comments stripped so strings inside them
 * do not match.
 */
export function extractImportSpecifiers(source: string): string[] {
  const withoutComments = source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((line) => line.replace(/\/\/.*$/, ""))
    .join("\n");
  const specifiers: string[] = [];
  const staticImport = /\bfrom\s*["']([^"']+)["']/g;
  let match: RegExpExecArray | null;
  while ((match = staticImport.exec(withoutComments))) {
    specifiers.push(match[1] ?? "");
  }
  const dynamicImport = /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;
  while ((match = dynamicImport.exec(withoutComments))) {
    specifiers.push(match[1] ?? "");
  }
  return specifiers;
}

function isRelativeSpecifier(specifier: string): boolean {
  return /^(?:\.\.?\/|\/|~\/|[A-Za-z]:\\)/.test(specifier);
}

/** Bare specifiers neither relative, node builtins, loader-backed, nor declared. */
export function findUndeclaredImports(
  source: string,
  declared: ReadonlySet<string>,
): string[] {
  return unique(
    extractImportSpecifiers(source).filter((specifier) => {
      if (specifier.startsWith("node:")) return false;
      if (isRelativeSpecifier(specifier)) return false;
      if (
        LOADER_BACKED_SCOPES.some(
          (scope) => specifier === scope || specifier.startsWith(`${scope}/`),
        )
      )
        return false;
      const isDeclared = [...declared].some(
        (dependency) =>
          specifier === dependency || specifier.startsWith(`${dependency}/`),
      );
      return !isDeclared;
    }),
  );
}

/** Injectable runtime for health collection so tests never touch disk or network. */
export interface ExtensionHealthEnvironment {
  /** Agent npm store root (holds the store's package.json). */
  storeRoot: string;
  /** Installed package manifest directory (store/node_modules). */
  storeModules: string;
  readJson: (path: string) => unknown | undefined;
  readText: (path: string) => string | undefined;
  exists: (path: string) => boolean;
  fetchLatestVersion: (
    name: string,
    signal: AbortSignal,
  ) => Promise<string | undefined>;
}

interface PackageManifest {
  version?: unknown;
  main?: unknown;
  exports?: unknown;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

export function createHealthEnvironment(
  baseDir: string,
): ExtensionHealthEnvironment {
  const storeRoot = join(baseDir, "npm");
  return {
    storeRoot,
    storeModules: join(storeRoot, "node_modules"),
    readJson(path) {
      try {
        return JSON.parse(readFileSync(path, "utf8")) as unknown;
      } catch {
        return undefined;
      }
    },
    readText(path) {
      try {
        return readFileSync(path, "utf8");
      } catch {
        return undefined;
      }
    },
    exists: existsSync,
    fetchLatestVersion: fetchNpmLatestVersion,
  };
}

/**
 * Latest published version for a package, or undefined when the registry is
 * unreachable. Honors the caller's abort signal and adds its own timeout so a
 * stalled network never blocks the welcome render.
 */
export async function fetchNpmLatestVersion(
  name: string,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
  timeoutMs = 3000,
): Promise<string | undefined> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort);
  const timer = setTimeout(abort, timeoutMs);
  try {
    const encoded = name.split("/").map(encodeURIComponent).join("/");
    const response = await fetcher(
      `https://registry.npmjs.org/${encoded}/latest`,
      { signal: controller.signal, headers: { accept: "application/json" } },
    );
    if (!response.ok) return undefined;
    const body = (await response.json()) as { version?: unknown };
    return typeof body.version === "string" ? body.version : undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}

function resolveEntryFile(
  name: string,
  manifest: PackageManifest,
  env: ExtensionHealthEnvironment,
): string | undefined {
  const candidates: string[] = [];
  const exportsField = manifest.exports;
  if (typeof exportsField === "string") {
    candidates.push(exportsField);
  } else if (exportsField && typeof exportsField === "object") {
    const entryPoint = (exportsField as Record<string, unknown>)["."];
    if (typeof entryPoint === "string") {
      candidates.push(entryPoint);
    } else if (entryPoint && typeof entryPoint === "object") {
      const importTarget = (entryPoint as Record<string, unknown>)["import"];
      const defaultTarget = (entryPoint as Record<string, unknown>)["default"];
      if (typeof importTarget === "string") candidates.push(importTarget);
      else if (typeof defaultTarget === "string")
        candidates.push(defaultTarget);
    }
  }
  if (typeof manifest.main === "string") candidates.push(manifest.main);
  candidates.push("./src/index.ts", "./index.ts");

  for (const candidate of candidates) {
    if (env.exists(join(env.storeModules, name, candidate))) return candidate;
  }
  return undefined;
}

export function assessHealthSeverity(health: {
  installed?: string | undefined;
  declaredRange?: string | undefined;
  latest?: string | undefined;
  undeclaredImports?: string[] | undefined;
  missingDeps?: string[] | undefined;
}): ExtensionHealthSeverity {
  const blockedPin = rangeBlocksMajor(health.declaredRange, health.latest);
  if (blockedPin || (health.missingDeps?.length ?? 0) > 0) return "blocked";
  if (
    health.installed !== undefined &&
    health.latest !== undefined &&
    compareVersions(health.installed, health.latest) < 0
  )
    return "behind";
  if ((health.undeclaredImports?.length ?? 0) > 0) return "odd";
  return "ok";
}

async function assessPackageHealth(
  name: string,
  env: ExtensionHealthEnvironment,
  signal: AbortSignal,
): Promise<ExtensionHealth | undefined> {
  const manifest = env.readJson(
    join(env.storeModules, name, "package.json"),
  ) as PackageManifest | undefined;
  if (!manifest || typeof manifest.version !== "string") return undefined;

  const storeManifest = env.readJson(join(env.storeRoot, "package.json")) as
    { dependencies?: Record<string, string> } | undefined;
  const declaredRange = storeManifest?.dependencies?.[name];

  const declared = new Set([
    ...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.peerDependencies ?? {}),
  ]);
  const missingDeps = Object.keys(manifest.dependencies ?? {}).filter(
    (dependency) => !env.exists(join(env.storeModules, dependency)),
  );
  const entry = resolveEntryFile(name, manifest, env);
  const source = entry
    ? (env.readText(join(env.storeModules, name, entry)) ?? "")
    : "";
  const undeclaredImports =
    source.length > 0 ? findUndeclaredImports(source, declared) : undefined;

  const latest = await env.fetchLatestVersion(name, signal);
  const installed = manifest.version;
  const severity = assessHealthSeverity({
    installed,
    declaredRange,
    latest,
    undeclaredImports,
    missingDeps,
  });
  return {
    severity,
    ...(installed !== undefined ? { installed } : {}),
    ...(declaredRange !== undefined ? { declaredRange } : {}),
    ...(latest !== undefined ? { latest } : {}),
    ...(undeclaredImports !== undefined && undeclaredImports.length > 0
      ? { undeclaredImports }
      : {}),
    ...(missingDeps.length > 0 ? { missingDeps } : {}),
  };
}

export async function collectExtensionHealth(
  names: readonly string[],
  env: ExtensionHealthEnvironment,
  signal: AbortSignal,
): Promise<ExtensionHealthMap> {
  const results = await Promise.allSettled(
    names.map((name) => assessPackageHealth(name, env, signal)),
  );
  const health = new Map<string, ExtensionHealth>();
  results.forEach((result, index) => {
    const name = names[index];
    if (name && result.status === "fulfilled" && result.value) {
      health.set(name, result.value);
    }
  });
  return health;
}

export function describeHealthIssue(
  name: string,
  health: ExtensionHealth,
): string {
  if (health.severity === "blocked") {
    if (health.declaredRange && health.latest) {
      return `${name} pinned ${health.declaredRange} — ${health.latest} available`;
    }
    if ((health.missingDeps?.length ?? 0) > 0) {
      return `${name}: missing ${health.missingDeps?.join(", ")}`;
    }
  }
  if (health.severity === "behind" && health.installed && health.latest) {
    return `${name} ${health.installed} → ${health.latest}`;
  }
  if ((health.undeclaredImports?.length ?? 0) > 0) {
    const count = health.undeclaredImports?.length ?? 0;
    return `${name}: ${count} undeclared import${count === 1 ? "" : "s"}`;
  }
  return `${name}: ${health.severity}`;
}

interface CollapsedTextComponent extends Component {
  getCollapsedText?: () => string;
  getExpandedText?: () => string;
  setExpanded?: (expanded: boolean) => void;
  state?: { expanded?: boolean };
}

interface ResourcePanel extends Component {
  children: Component[];
  addChild(component: Component): void;
  removeChild(component: Component): void;
}

interface RemovedResourceChild {
  component: Component;
  originalIndex: number;
}

interface ResourceBridge {
  panel: ResourcePanel;
  removedChildren: RemovedResourceChild[];
}

interface ResourcePanelSnapshot {
  resourceText: string;
  expandedExtensionsText?: string;
  expandedSkillsText?: string;
  expandedPromptsText?: string;
  knownChildren: Component[];
}

function stripAnsi(text: string): string {
  return text.replace(/\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g, "");
}

function isResourcePanel(
  component: Component | undefined,
): component is ResourcePanel {
  if (!component || typeof component !== "object") return false;
  const candidate = component as Partial<Container>;
  return (
    Array.isArray(candidate.children) &&
    typeof candidate.addChild === "function" &&
    typeof candidate.removeChild === "function"
  );
}

function getSectionHeading(text: string): string | undefined {
  return stripAnsi(text.split("\n", 1)[0] ?? "")
    .trim()
    .match(/^\[([^\]]+)\]$/)?.[1];
}

/** Read a startup resource section wide enough that its text never wraps. */
const RESOURCE_TEXT_WIDTH = 4096;

/**
 * Pi 0.80-0.84 exposed getCollapsedText/getExpandedText on startup resource sections. Pi 1.5+
 * renders them through an ExpandableText that only exposes render() plus an expansion flag, so read
 * the text back out of the component and restore the flag afterwards.
 */
function readSectionText(child: Component, expanded: boolean): string | undefined {
  const component = child as CollapsedTextComponent;
  const direct = expanded ? component.getExpandedText : component.getCollapsedText;
  if (typeof direct === "function") return direct.call(child);
  const setExpanded = component.setExpanded;
  if (typeof setExpanded !== "function") {
    return expanded ? undefined : component.render(RESOURCE_TEXT_WIDTH).join("\n");
  }
  const previous = component.state?.expanded;
  if (previous === expanded) {
    return component.render(RESOURCE_TEXT_WIDTH).join("\n");
  }
  setExpanded.call(child, expanded);
  const text = component.render(RESOURCE_TEXT_WIDTH).join("\n");
  if (typeof previous === "boolean") setExpanded.call(child, previous);
  return text;
}

function inspectResourcePanel(panel: ResourcePanel): ResourcePanelSnapshot {
  const sections: string[] = [];
  const knownChildren: Component[] = [];
  let expandedExtensionsText: string | undefined;
  let expandedSkillsText: string | undefined;
  let expandedPromptsText: string | undefined;

  for (const child of panel.children) {
    const text = readSectionText(child, false);
    if (text === undefined) continue;

    const heading = getSectionHeading(text);
    if (WELCOME_SECTIONS.some((section) => section === heading)) {
      knownChildren.push(child);
      sections.push(text);
      if (
        heading === "Extensions" ||
        /(?:^|\n)\s*\[Extensions\]\s*(?:\n|$)/.test(stripAnsi(text))
      ) {
        expandedExtensionsText =
          readSectionText(child, true) ?? expandedExtensionsText;
      } else if (heading === "Skills") {
        expandedSkillsText = readSectionText(child, true);
      } else if (heading === "Prompts") {
        expandedPromptsText = readSectionText(child, true);
      }
    } else if (heading === "Themes") {
      knownChildren.push(child);
    }
  }

  return {
    resourceText: sections.join("\n"),
    ...(expandedExtensionsText ? { expandedExtensionsText } : {}),
    ...(expandedSkillsText ? { expandedSkillsText } : {}),
    ...(expandedPromptsText ? { expandedPromptsText } : {}),
    knownChildren,
  };
}

function splitList(body: string[]): string[] {
  return body
    .join(" ")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function normalizeExtensionName(label: string): string {
  let name = label.trim().replace(/^npm:/, "").replace(/\\/g, "/");
  // Windows drive letters use a colon as part of the path, not as the
  // separator between a package name and its extension entry point.
  const packageSeparator = /^[A-Za-z]:\//.test(name) ? -1 : name.indexOf(":");
  const isPackageLabel = packageSeparator !== -1;
  if (isPackageLabel) name = name.slice(0, packageSeparator);

  name = name.replace(/\/$/, "");
  if (!isPackageLabel && !name.startsWith("@")) {
    if (/\/(?:index)\.(?:[cm]?[jt]s)$/.test(name)) return name;
    const segments = name.split("/").filter(Boolean);
    const fileName = segments.pop() ?? name;
    name = fileName;
  }
  return name.replace(/\.(?:[cm]?[jt]s)$/, "");
}

/** Directory and package names this module is installed under. */
const WELCOME_SCREEN_NAMES = ["HeaderFull", "welcome-screen"];

/**
 * Pi labels a loaded extension by package (`@scope/chalice-welcome-screen:src`) or
 * by a path suffix (`HeaderFull/src`), so identify this module by any label
 * segment instead of by one install layout.
 */
export function isWelcomeScreenExtension(label: string): boolean {
  return label
    .replace(/^(?:npm|git):/, "")
    .split(/[/\s:]+/)
    .some((segment) =>
      WELCOME_SCREEN_NAMES.some(
        (name) => segment === name || segment.endsWith(`-${name}`),
      ),
    );
}

export function sortExtensionNames(names: string[]): string[] {
  return [...names].sort((left, right) => {
    const scopeOrder =
      Number(left.startsWith("@")) - Number(right.startsWith("@"));
    return scopeOrder || left.localeCompare(right);
  });
}

function unique(items: string[]): string[] {
  return [...new Set(items.filter(Boolean))];
}

interface ExtensionGroups {
  localExtensions: string[];
  packageExtensions: string[];
  sourceExtensions: string[];
}

function isPackageSource(label: string): boolean {
  return label.startsWith("npm:") || label.startsWith("git:");
}

function normalizePackageSource(label: string): string {
  return label.replace(/^(?:npm|git):/, "");
}

interface GitPackageSource {
  label: string;
  revision: string | undefined;
}

function splitGitRevision(pathWithRevision: string): {
  path: string;
  revision: string | undefined;
} {
  const separator = pathWithRevision.indexOf("@");
  if (separator === -1) return { path: pathWithRevision, revision: undefined };
  return {
    path: pathWithRevision.slice(0, separator),
    revision: pathWithRevision.slice(separator + 1),
  };
}

function parseGitPackageSource(source: string): GitPackageSource {
  const value = source.replace(/^git:/, "");
  const scpMatch = value.match(/^git@([^:]+):(.+)$/);
  if (scpMatch) {
    const { path, revision } = splitGitRevision(scpMatch[2] ?? "");
    return {
      label: `${scpMatch[1] ?? ""}/${path}`.replace(/\.git$/, ""),
      revision,
    };
  }

  if (value.includes("://")) {
    try {
      const url = new URL(value);
      const { path, revision } = splitGitRevision(
        url.pathname.replace(/^\/+/, ""),
      );
      return {
        label: `${url.hostname}/${path}`.replace(/\.git$/, ""),
        revision,
      };
    } catch {
      return { label: value, revision: undefined };
    }
  }

  const slash = value.indexOf("/");
  if (slash === -1) return { label: value, revision: undefined };
  const { path, revision } = splitGitRevision(value.slice(slash + 1));
  return {
    label: `${value.slice(0, slash)}/${path}`.replace(/\.git$/, ""),
    revision,
  };
}

function formatPackageExtensionLabel(
  source: string,
  extensionPaths: string[],
): string {
  const extensionNames = unique(
    extensionPaths
      .map((path) => path.replace(/\\/g, "/").split("/").pop() ?? "")
      .filter((name) => /\.[cm]?[jt]s$/.test(name)),
  );
  if (!source.startsWith("git:")) {
    return [normalizePackageSource(source), ...extensionNames].join(" ");
  }

  const { label, revision } = parseGitPackageSource(source);
  return [
    label,
    ...extensionNames,
    ...(revision ? [`@${revision.slice(0, 6)}`] : []),
  ].join(" ");
}

function isExplicitSourcePath(label: string): boolean {
  const normalized = label.replace(/\\/g, "/");
  return (
    normalized.startsWith("/") ||
    normalized.startsWith("~/") ||
    normalized.startsWith("./") ||
    normalized.startsWith("../") ||
    /^[A-Za-z]:\//.test(normalized) ||
    /\/(?:index)\.(?:[cm]?[jt]s)$/.test(normalized)
  );
}

function parseExpandedExtensionGroups(
  text: string | undefined,
  localExtensionNames: Set<string>,
): ExtensionGroups | undefined {
  if (!text || getSectionHeading(text) !== "Extensions") return undefined;

  const localExtensions: string[] = [];
  const packageExtensions: string[] = [];
  const sourceExtensions: string[] = [];
  let foundItem = false;
  let currentPackageSource: string | undefined;
  let currentPackagePaths: string[] = [];
  const flushPackage = () => {
    if (!currentPackageSource) return;
    packageExtensions.push(
      formatPackageExtensionLabel(currentPackageSource, currentPackagePaths),
    );
    currentPackageSource = undefined;
    currentPackagePaths = [];
  };

  for (const rawLine of text.split("\n").slice(1)) {
    const line = stripAnsi(rawLine).replace(/\s+$/, "");
    const packageSource = line.match(/^ {4}((?:npm|git):.+)$/)?.[1];
    if (packageSource) {
      flushPackage();
      currentPackageSource = packageSource;
      foundItem = true;
      continue;
    }

    const packagePath = line.match(/^ {6}(\S.*)$/)?.[1];
    if (packagePath && currentPackageSource) {
      currentPackagePaths.push(packagePath);
      continue;
    }

    flushPackage();
    const path = line.match(/^ {4}(\S.*)$/)?.[1];
    if (!path || /^(?:project|user|path)$/.test(path)) continue;

    const name = normalizeExtensionName(path);
    if (
      localExtensionNames.has(name) ||
      /(?:^|\/)\.pi\/(?:agent\/)?extensions(?:\/|$)/.test(
        path.replace(/\\/g, "/"),
      )
    ) {
      localExtensions.push(name);
    } else {
      sourceExtensions.push(path.replace(/\\/g, "/"));
    }
    foundItem = true;
  }

  flushPackage();

  if (!foundItem) return undefined;
  return {
    localExtensions: sortExtensionNames(unique(localExtensions)),
    packageExtensions: sortExtensionNames(unique(packageExtensions)),
    sourceExtensions: sortExtensionNames(unique(sourceExtensions)),
  };
}

function classifyCompactExtensionLabels(
  labels: string[],
  localExtensionNames: Set<string>,
): ExtensionGroups {
  const localExtensions: string[] = [];
  const packageExtensions: string[] = [];
  const sourceExtensions: string[] = [];

  for (const label of labels) {
    const name = normalizeExtensionName(label);
    const indexParent = label
      .replace(/\\/g, "/")
      .match(/(?:^|\/)([^/]+)\/index\.(?:[cm]?[jt]s)$/)?.[1];
    if (
      localExtensionNames.has(name) ||
      localExtensionNames.has(indexParent ?? "")
    )
      localExtensions.push(name);
    else if (isPackageSource(label) || name.startsWith("@"))
      packageExtensions.push(
        isPackageSource(label) ? normalizePackageSource(label) : name,
      );
    else if (isExplicitSourcePath(label)) sourceExtensions.push(name);
    else packageExtensions.push(name);
  }

  return {
    localExtensions: sortExtensionNames(unique(localExtensions)),
    packageExtensions: sortExtensionNames(unique(packageExtensions)),
    sourceExtensions: sortExtensionNames(unique(sourceExtensions)),
  };
}

function getLocalExtensionNames(): Set<string> {
  const extensionsDir = join(getAgentDir(), "extensions");
  try {
    return new Set(
      readdirSync(extensionsDir, { withFileTypes: true }).flatMap((entry) => {
        if (/\.[cm]?[jt]s$/.test(entry.name))
          return normalizeExtensionName(entry.name);
        if (
          entry.isDirectory() &&
          existsSync(join(extensionsDir, entry.name, "index.ts"))
        ) {
          return entry.name;
        }
        return [];
      }),
    );
  } catch {
    return new Set();
  }
}

/** Skill name for a displayed path; frontmatter names may differ from the directory. */
function skillNameFromPath(path: string): string {
  const segments = path.replace(/\\/g, "/").split("/").filter(Boolean);
  const file = segments[segments.length - 1] ?? "";
  if (/^SKILL\.md$/i.test(file)) return segments[segments.length - 2] ?? "";
  return file.replace(/\.md$/i, "");
}

/**
 * Visits the direct entries Pi lists under a `project` scope header in an
 * expanded resource listing. Package skills or prompts nested under an
 * `npm:`/`git:` source are not project entries.
 */
function forEachExpandedProjectEntry(
  text: string | undefined,
  heading: string,
  visit: (entry: string) => void,
): void {
  if (!text || getSectionHeading(text) !== heading) return;

  let inProjectGroup = false;

  for (const rawLine of text.split("\n").slice(1)) {
    const line = stripAnsi(rawLine).replace(/\s+$/, "");
    if (!line.trim()) continue;

    if (/^ {2}\S/.test(line)) {
      inProjectGroup = line.trim() === "project";
      continue;
    }
    if (!inProjectGroup) continue;

    const entry = /^ {4}(\S.*)$/.exec(line)?.[1];
    if (!entry || isPackageSource(entry)) continue;
    visit(entry);
  }
}

/**
 * Skill names Pi loaded from the project scope. Pi renders paths rather
 * than names, so a frontmatter name that differs from its directory keeps
 * the dim default instead of guessing.
 */
function parseExpandedProjectSkills(text: string | undefined): string[] {
  const names: string[] = [];
  forEachExpandedProjectEntry(text, "Skills", (entry) => {
    const name = skillNameFromPath(entry);
    if (name) names.push(name);
  });
  return unique(names);
}

/** Prompt names (`/name`) Pi loaded from the project scope. */
function parseExpandedProjectPrompts(
  text: string | undefined,
  knownPrompts: readonly string[],
): string[] {
  const known = new Set(knownPrompts);
  const names: string[] = [];
  forEachExpandedProjectEntry(text, "Prompts", (entry) => {
    // Pi renders templates as `/name`; unmatched display paths never equal
    // a collapsed `/name` entry, so the known set filters them out.
    if (known.has(entry)) names.push(entry);
  });
  return unique(names);
}

/**
 * Pi renders context files inside the working directory as cwd-relative
 * paths and everything else as home-abbreviated or absolute paths, so the
 * display shape alone distinguishes project context from global context.
 */
function isProjectContextEntry(entry: string): boolean {
  return !entry.startsWith("~") && !isAbsolute(entry);
}

export function parseWelcomeResources(
  text: string,
  localExtensionNames = getLocalExtensionNames(),
  expandedExtensionsText?: string,
  expandedSkillsText?: string,
  expandedPromptsText?: string,
): WelcomeResources {
  const bodies = new Map<WelcomeSection, string[]>();
  let currentSection: WelcomeSection | undefined;

  for (const rawLine of text.split("\n")) {
    const line = stripAnsi(rawLine).trim();
    const header = line.match(/^\[([^\]]+)\]$/)?.[1];
    if (header) {
      currentSection = WELCOME_SECTIONS.find((section) => section === header);
      if (currentSection && !bodies.has(currentSection))
        bodies.set(currentSection, []);
      continue;
    }

    if (line && currentSection) bodies.get(currentSection)?.push(line);
  }

  const context = unique(splitList(bodies.get("Context") ?? []));
  const skills = unique(splitList(bodies.get("Skills") ?? []));
  const prompts = unique(splitList(bodies.get("Prompts") ?? []));
  const extensionLabels = unique(splitList(bodies.get("Extensions") ?? []));
  const groups =
    parseExpandedExtensionGroups(expandedExtensionsText, localExtensionNames) ??
    classifyCompactExtensionLabels(extensionLabels, localExtensionNames);
  const extensions = [
    ...groups.localExtensions,
    ...groups.packageExtensions,
    ...groups.sourceExtensions,
  ];

  return {
    context,
    skills,
    prompts,
    extensions,
    projectContext: context.filter(isProjectContextEntry),
    projectSkills: parseExpandedProjectSkills(expandedSkillsText),
    projectPrompts: parseExpandedProjectPrompts(expandedPromptsText, prompts),
    packageExtensions: groups.packageExtensions,
    sourceExtensions: groups.sourceExtensions,
  };
}

function findResourcePanel(tui: TUI): ResourcePanel | undefined {
  // TODO: Replace this bridge when Pi exposes structured startup resources
  // through its custom-header API.
  //
  // Pi 0.84 mounts one stable document in both regular and fullscreen modes:
  // [header, loaded-resources, chat]. Fullscreen scrolls that document without
  // changing the mounted TUI children, so keep both containers mounted.
  const documentContainer = tui.children[0];
  if (isResourcePanel(documentContainer)) {
    const [header, panel, chat] = documentContainer.children;
    if (
      isResourcePanel(header) &&
      isResourcePanel(panel) &&
      isResourcePanel(chat)
    ) {
      return panel;
    }
  }

  // Pi 0.80–0.83 place the loaded-resources container directly after the
  // header. Keep the old full-shape guard so an unknown layout stays untouched.
  if (
    tui.children.length >= 8 &&
    isResourcePanel(tui.children[0]) &&
    isResourcePanel(tui.children[RESOURCE_PANEL_INDEX])
  ) {
    return tui.children[RESOURCE_PANEL_INDEX];
  }

  return undefined;
}

function removeKnownResourceChildren(
  panel: ResourcePanel,
  knownChildren: Component[],
): ResourceBridge {
  const currentChildren = [...panel.children];
  const known = new Set(
    knownChildren.filter((child) => currentChildren.includes(child)),
  );
  const removedChildren = currentChildren.flatMap(
    (component, originalIndex) => {
      const previous = currentChildren[originalIndex - 1];
      const next = currentChildren[originalIndex + 1];
      const remove =
        known.has(component) ||
        (component instanceof Spacer &&
          Boolean(
            (previous && known.has(previous)) || (next && known.has(next)),
          ));
      return remove ? [{ component, originalIndex }] : [];
    },
  );

  for (const { component } of removedChildren) panel.removeChild(component);
  return { panel, removedChildren };
}

function restoreResourcePanel(bridge: ResourceBridge): void {
  for (const { component, originalIndex } of bridge.removedChildren) {
    if (bridge.panel.children.includes(component)) continue;
    const index = Math.min(originalIndex, bridge.panel.children.length);
    bridge.panel.children.splice(index, 0, component);
  }
}

function centerBlockLine(
  line: string,
  blockWidth: number,
  width: number,
): string {
  const clipped = truncateToWidth(line, width, "");
  return (
    " ".repeat(Math.max(0, Math.floor((width - blockWidth) / 2))) + clipped
  );
}
function rightAlignToWidth(text: string, width: number): string {
  const clipped = truncateToWidth(text, width, "");
  return " ".repeat(Math.max(0, width - visibleWidth(clipped))) + clipped;
}

function wrapPrefixed(prefix: string, text: string, width: number): string[] {
  const prefixWidth = visibleWidth(prefix);
  if (width <= prefixWidth) return [truncateToWidth(prefix, width, "")];

  const wrapped = wrapTextWithAnsi(text, width - prefixWidth);
  const continuation = " ".repeat(prefixWidth);
  return wrapped.map(
    (line, index) => `${index === 0 ? prefix : continuation}${line}`,
  );
}

function appendLineOperatorsSection(
  lines: string[],
  theme: Theme,
  columnWidth: number,
): void {
  if (lines.length > 0) lines.push("");
  lines.push(theme.fg("mdHeading", "[Line Operators]"));
  for (const [operator, description] of LINE_OPERATORS) {
    lines.push(
      ...wrapPrefixed(
        theme.fg("accent", `  ${operator} `),
        theme.fg("dim", description),
        columnWidth,
      ),
    );
  }
}

/** Lines printed under the logo, which is usually narrower than they are. */
function getBrandHeadlines(theme: Theme, username?: string): string[] {
  const versionSummary = theme.fg(
    "dim",
    theme.name ? `v${VERSION} [${theme.name}]` : `v${VERSION}`,
  );
  if (!username) return [versionSummary];
  return [versionSummary, theme.fg("accent", `Welcome back, ${username}`)];
}

/**
 * Width of the brand block: the logo column plus whatever the version and
 * welcome lines need, since those are usually wider than the logo and would
 * otherwise be clipped to the logo width by the grid.
 */
function getBrandColumnWidth(
  theme: Theme,
  logoType: LogoTypeMode,
  username?: string,
): number {
  return Math.max(
    getBannerWidth(logoType),
    ...getBrandHeadlines(theme, username).map((line) => visibleWidth(line)),
  );
}

function renderBrandColumn(
  theme: Theme,
  columnWidth: number,
  logoType: LogoTypeMode,
  logoColor: LogoColorMode,
  username?: string,
): string[] {
  const lines: string[] = [];
  const banner = getBannerLines(logoType);
  const bannerWidth = getBannerWidth(logoType);
  for (const [index, bannerLine] of banner.entries()) {
    const logo = theme.bold(
      colorizeBannerLine(
        theme,
        bannerLine,
        index,
        banner.length,
        bannerWidth,
        logoColor,
      ),
    );
    lines.push(centerBlockLine(logo, visibleWidth(logo), columnWidth));
  }
  lines.push("");
  for (const headline of getBrandHeadlines(theme, username)) {
    lines.push(centerBlockLine(headline, visibleWidth(headline), columnWidth));
  }
  return lines;
}

function appendRecentSessionsSection(
  lines: string[],
  theme: Theme,
  columnWidth: number,
  sessions: readonly RecentSession[],
): void {
  if (sessions.length === 0) return;
  if (lines.length > 0) lines.push("");
  lines.push(theme.fg("mdHeading", "[Recent Sessions]"));
  for (const session of sessions) {
    const age = theme.fg("dim", ` · ${session.age}`);
    const titleWidth = Math.max(8, columnWidth - 2 - visibleWidth(age));
    const title = theme.fg(
      "muted",
      truncateToWidth(session.title, titleWidth, "…"),
    );
    lines.push(`  ${title}${age}`);
  }
}

function renderResourceColumn(
  theme: Theme,
  columnWidth: number,
  content: WelcomeContent,
): string[] {
  const lines: string[] = [];
  appendLineOperatorsSection(lines, theme, columnWidth);
  appendRecentSessionsSection(lines, theme, columnWidth, content.sessions);
  if (content.tip) {
    lines.push("");
    lines.push(
      ...wrapPrefixed(
        theme.fg("accent", "Tip: "),
        theme.fg("dim", content.tip),
        columnWidth,
      ),
    );
  }
  if (content.notice) {
    lines.push("", ...wrapTextWithAnsi(theme.fg("dim", content.notice), columnWidth));
  }
  return lines;
}
function renderInfoFrame(
  content: string[],
  theme: Theme,
  width: number,
): string[] {
  const innerWidth = Math.max(1, width - 2);
  const horizontal = () => theme.fg("accent", "─".repeat(innerWidth));
  const vertical = () => `${theme.fg("accent", "│")}${" ".repeat(innerWidth)}${theme.fg("accent", "│")}`;
  const padding = Array.from({ length: FRAME_VERTICAL_PADDING }, vertical);
  return [
    `${theme.fg("accent", "╭")}${horizontal()}${theme.fg("accent", "╮")}`,
    ...padding,
    ...content.map(
      (line) =>
        `${theme.fg("accent", "│")}${padToWidth(line, innerWidth)}${theme.fg("accent", "│")}`,
    ),
    ...padding,
    `${theme.fg("accent", "╰")}${horizontal()}${theme.fg("accent", "╯")}`,
  ];
}

/**
 * Brand block on the left, resource column on the right, `│` between them.
 * The brand block is centered vertically against the taller column.
 */
function renderColumnLayout(
  theme: Theme,
  brandWidth: number,
  resourceLines: readonly string[],
  resourceWidth: number,
  content: WelcomeContent,
): string[] {
  const brand = renderBrandColumn(
    theme,
    brandWidth,
    content.logoType,
    content.logoColor,
    content.username,
  );
  const rowCount = Math.max(brand.length, resourceLines.length);
  const brandTop = Math.max(0, Math.floor((rowCount - brand.length) / 2));
  const divider = theme.fg("accent", COLUMN_DIVIDER);
  return Array.from({ length: rowCount }, (_, row) => {
    const index = row - brandTop;
    const brandLine = index >= 0 && index < brand.length ? (brand[index] ?? "") : "";
    return `${padToWidth(brandLine, brandWidth)}${divider}${resourceLines[row] ?? ""}`.trimEnd();
  });
}

/** Narrow terminals: brand block above the resource column, split by a rule. */
function renderStackedLayout(
  theme: Theme,
  innerWidth: number,
  content: WelcomeContent,
): string[] {
  const lines = renderBrandColumn(
    theme,
    innerWidth,
    content.logoType,
    content.logoColor,
    content.username,
  );
  lines.push(
    "",
    theme.fg("muted", "─".repeat(innerWidth)),
    "",
    ...renderResourceColumn(theme, innerWidth, content),
  );
  return lines;
}

function padToWidth(text: string, width: number): string {
  const clipped = truncateToWidth(text, width, "");
  return clipped + " ".repeat(Math.max(0, width - visibleWidth(clipped)));
}


export function renderCompactWelcome(
  theme: Theme,
  width: number,
  version: string,
  model: string | undefined,
  directory: string,
): string[] {
  if (width <= 0) return [];

  const accent = (text: string) => theme.fg("accent", text);
  const muted = (text: string) => theme.fg("muted", text);

  const versionLabel = version.startsWith("v") ? version : `v${version}`;
  const ornament = "";
  const titleRow = `${accent(ornament)}  ${accent("Chalice")} ${muted(versionLabel)}`;
  const modelRow = model ? `${muted("model: ")}${accent(model)}` : undefined;
  const directoryRow = `${muted("directory: ")}${accent(directory)}`;

  const titleWidth = visibleWidth(`${ornament}  Chalice ${versionLabel}`);
  const modelWidth = model ? visibleWidth(`model: ${model}`) : 0;
  const directoryWidth = visibleWidth(`directory: ${directory}`);
  const maxContentLength = Math.max(titleWidth, modelWidth, directoryWidth);

  const boxWidth = Math.min(width, maxContentLength + 4);
  const inner = Math.max(0, boxWidth - 2);
  const pad = inner >= 2 ? 1 : 0;
  const contentWidth = Math.max(0, inner - pad * 2);
  const padStr = " ".repeat(pad);
  const rule = muted("─".repeat(inner));

  const clamp = (text: string) => {
    const clipped = truncateToWidth(text, contentWidth, "");
    return clipped + " ".repeat(Math.max(0, contentWidth - visibleWidth(clipped)));
  };
  const row = (text?: string) =>
    muted("│") + padStr + clamp(text ?? "") + padStr + muted("│");

  return [
    muted("╭") + rule + muted("╮"),
    row(titleRow),
    row(),
    ...(modelRow ? [row(modelRow)] : []),
    row(directoryRow),
    row(),
    muted("╰") + rule + muted("╯"),
  ];
}

/**
 * Banner, version, welcome, and the tip, all centered on the terminal with no
 * frame and no resource summary.
 */
export function renderSimpleWelcome(
  theme: Theme,
  width: number,
  tip: string,
  username?: string,
  logoType: LogoTypeMode = "square",
  logoColor: LogoColorMode = "gradient",
): string[] {
  if (width <= 0) return [];
  const lines = renderBrandColumn(theme, width, logoType, logoColor, username);
  if (!tip) return lines;
  const tipLines = wrapPrefixed(
    theme.fg("accent", "Tip: "),
    theme.fg("dim", tip),
    Math.max(1, Math.min(width, MAX_STACKED_COLUMN_WIDTH)),
  );
  // Center the wrapped tip as one block so its hanging indent survives.
  const tipOffset = " ".repeat(
    Math.max(0, Math.floor((width - Math.max(...tipLines.map(visibleWidth))) / 2)),
  );
  return [...lines, "", ...tipLines.map((line) => tipOffset + line)];
}

/**
 * Frames the welcome content at exactly the width it needs and centers that
 * frame horizontally on the terminal.
 */
export function renderCenteredWelcome(
  theme: Theme,
  width: number,
  content: WelcomeContent,
): string[] {
  if (width <= 0) return [];
  const sidePadding = Math.min(
    WELCOME_SIDE_PADDING,
    Math.max(0, Math.floor((width - 1) / 2)),
  );
  const contentWidth = width - sidePadding * 2;
  const availableWidth = Math.max(1, contentWidth - FRAME_OVERHEAD);
  const brandWidth = getBrandColumnWidth(theme, content.logoType, content.username);
  const resourceCap = Math.min(
    MAX_RESOURCE_COLUMN_WIDTH,
    availableWidth - brandWidth - COLUMN_DIVIDER_WIDTH,
  );

  let innerLines: string[];
  let innerWidth: number;
  if (resourceCap >= MIN_RESOURCE_COLUMN_WIDTH) {
    const resourceLines = renderResourceColumn(theme, resourceCap, content);
    const resourceWidth = Math.max(1, ...resourceLines.map(visibleWidth));
    innerLines = renderColumnLayout(
      theme,
      brandWidth,
      resourceLines,
      resourceWidth,
      content,
    );
    innerWidth = brandWidth + COLUMN_DIVIDER_WIDTH + resourceWidth;
  } else {
    innerWidth = Math.min(MAX_STACKED_COLUMN_WIDTH, availableWidth);
    innerLines = renderStackedLayout(theme, innerWidth, content);
  }

  const layoutWidth = innerWidth + FRAME_OVERHEAD;
  const frame = renderInfoFrame(
    innerLines.map((line) => " ".repeat(GRID_INNER_PADDING) + line),
    theme,
    layoutWidth,
  );
  const horizontalOffset = Math.max(0, Math.floor((contentWidth - layoutWidth) / 2));
  const leftPadding = " ".repeat(sidePadding + horizontalOffset);
  return frame.map((line) =>
    line ? leftPadding + truncateToWidth(line, layoutWidth, "") : "",
  );
}

interface WelcomeHeaderOptions {
  banner: HeaderBannerMode;
  forceInitialRender?: boolean;
  notify?: (message: string, type?: "info" | "warning" | "error") => void;
  directory?: string;
  modelText?: string;
  username?: string;
  logoType?: LogoTypeMode;
  logoColor?: LogoColorMode;
  showResources?: boolean;
}

class WelcomeHeader implements Component {
  private resourceReadyTimer: ReturnType<typeof setTimeout> | undefined;
  private resources: WelcomeResources | undefined;
  private notice: string | undefined;
  private sessions: readonly RecentSession[] = [];
  private cachedWidth: number | undefined;
  private cachedLines: string[] | undefined;
  private readonly bridges = new Map<ResourcePanel, ResourceBridge>();
  private sawResourcePanel = false;
  private disposed = false;
  private readonly notify: (
    message: string,
    type?: "info" | "warning" | "error",
  ) => void;
  private healthCheckStarted = false;
  private healthController: AbortController | undefined;
  private readonly hidden: boolean;
  private readonly compact: boolean;
  private readonly simple: boolean;
  private readonly directory: string;
  private readonly username: string | undefined;
  private readonly modelText: string | undefined;
  private readonly tip: string;
  private readonly logoType: LogoTypeMode;
  private readonly logoColor: LogoColorMode;
  private readonly showResources: boolean;

  private readonly tui: TUI;
  private readonly theme: Theme;

  constructor(tui: TUI, theme: Theme, options: WelcomeHeaderOptions) {
    this.tui = tui;
    this.theme = theme;
    this.notify = options.notify ?? (() => undefined);
    this.hidden = options.banner === "none";
    this.compact = options.banner === "compact";
    this.simple = options.banner === "simple";
    this.directory = options.directory ?? "";
    this.modelText = options.modelText;
    this.username = options.username;
    this.logoType = options.logoType ?? "square";
    this.logoColor = options.logoColor ?? "gradient";
    this.showResources = options.showResources ?? false;
    this.tip = this.hidden || this.compact ? "" : takeNextTip(loadWelcomeConfig());
    // Every mode captures resources: the zone is detached unless the settings ask
    // for it, and full mode needs the parsed extension names for the health check.
    // session_start runs just before Pi populates its loaded-resource panel.
    this.resourceReadyTimer = setTimeout(
      () => this.captureResourcesWhenReady(options.forceInitialRender ?? false, 0),
      0,
    );
  }
  private captureResourcesWhenReady(
    forceInitialRender: boolean,
    attempt: number,
  ): void {
    if (this.disposed) return;

    let panel: ResourcePanel | undefined;
    let snapshot: ResourcePanelSnapshot | undefined;
    try {
      panel = findResourcePanel(this.tui);
      if (panel) {
        this.sawResourcePanel = true;
        snapshot = inspectResourcePanel(panel);
      }
    } catch {
      panel = undefined;
      snapshot = undefined;
    }

    const {
      resourceText,
      expandedExtensionsText,
      expandedSkillsText,
      expandedPromptsText,
    } = snapshot ?? {
      resourceText: "",
      expandedExtensionsText: undefined,
      expandedSkillsText: undefined,
      expandedPromptsText: undefined,
    };
    const candidateResources = resourceText
      ? parseWelcomeResources(
        resourceText,
        getLocalExtensionNames(),
        expandedExtensionsText,
        expandedSkillsText,
        expandedPromptsText,
      )
      : undefined;
    // Do not alter a partial panel: resource discovery may still be filling it.
    const resourcePanelIsComplete = Boolean(
      candidateResources?.extensions.some(isWelcomeScreenExtension),
    );
    if (resourcePanelIsComplete && panel && snapshot) {
      // `showResources` keeps Pi's own list below the header instead of detaching it.
      if (!this.showResources) {
        this.bridges.set(
          panel,
          removeKnownResourceChildren(panel, snapshot.knownChildren),
        );
      }
      this.resources = candidateResources;
      if (candidateResources) this.startHealthCheck(candidateResources);
      this.notice = undefined;
      this.clearRenderCache();
      // The document height changed. Force a redraw so retained diagnostics or
      // third-party rows cannot leave stale content below the custom header.
      this.tui.requestRender(true);
    } else if (attempt === 0) {
      this.tui.requestRender(forceInitialRender);
    }

    // Keep watching briefly after capture. On /reload Pi can rebuild its native
    // resource children after session_start; a later snapshot must replace the
    // stale generation rather than appearing below the custom summary.
    if (attempt < MAX_RESOURCE_RETRIES) {
      this.resourceReadyTimer = setTimeout(
        () => this.captureResourcesWhenReady(false, attempt + 1),
        RESOURCE_POLL_INTERVAL_MS,
      );
      return;
    }

    this.resourceReadyTimer = undefined;
    if (!this.sawResourcePanel) {
      this.notice = LAYOUT_NOTICE;
      this.clearRenderCache();
      this.tui.requestRender(false);
    }
  }

  private clearRenderCache(): void {
    this.cachedWidth = undefined;
    this.cachedLines = undefined;
  }

  private startHealthCheck(resources: WelcomeResources): void {
    if (this.healthCheckStarted) return;
    const names = unique(
      (resources.packageExtensions ?? []).filter((name) =>
        NPM_PACKAGE_NAME.test(name),
      ),
    );
    if (names.length === 0) return;
    this.healthCheckStarted = true;
    this.healthController = new AbortController();
    void collectExtensionHealth(
      names,
      createHealthEnvironment(getAgentDir()),
      this.healthController.signal,
    )
      .then((health) => {
        if (this.disposed) return;
        this.announceHealth(health);
      })
      .catch(() => undefined);
  }

  private announceHealth(health: ExtensionHealthMap): void {
    const flagged = [...health.entries()].filter(
      ([, entry]) => entry.severity !== "ok",
    );
    if (flagged.length === 0) return;
    const type = flagged.some(([, entry]) => entry.severity === "blocked")
      ? "error"
      : "warning";
    this.notify(
      flagged
        .map(([name, entry]) => describeHealthIssue(name, entry))
        .join(" · ")
        .slice(0, 160),
      type,
    );
  }

  render(width: number): string[] {
    if (this.hidden) return [];
    if (this.simple) {
      return renderSimpleWelcome(
        this.theme,
        width,
        this.tip,
        this.username,
        this.logoType,
        this.logoColor,
      );
    }
    if (this.compact) {
      return renderCompactWelcome(
        this.theme,
        width,
        VERSION,
        this.modelText,
        this.directory,
      );
    }
    if (this.cachedLines && this.cachedWidth === width) {
      return this.cachedLines;
    }
    const lines = renderCenteredWelcome(this.theme, width, {
      tip: this.tip,
      username: this.username,
      notice: this.notice,
      sessions: this.sessions,
      logoType: this.logoType,
      logoColor: this.logoColor,
    });
    this.cachedWidth = width;
    this.cachedLines = lines;
    return lines;
  }

  /** Fills in the `[Recent Sessions]` section once Pi has listed them. */
  setRecentSessions(sessions: readonly RecentSession[]): void {
    if (this.disposed || sessions.length === 0) return;
    this.sessions = sessions;
    this.clearRenderCache();
    this.tui.requestRender(true);
  }

  invalidate(): void {
    this.clearRenderCache();
    for (const bridge of this.bridges.values()) bridge.panel.invalidate();
  }


  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.healthController?.abort();
    if (this.resourceReadyTimer) clearTimeout(this.resourceReadyTimer);
    for (const bridge of this.bridges.values()) restoreResourcePanel(bridge);
  }
}

function formatModelLabel(model: NonNullable<ExtensionContext["model"]>): string {
  return `${model.provider}/${model.id}`;
}

/** `3h`-style age for a recent-session row. */
function formatSessionAge(date: Date): string {
  const minutes = Math.floor((Date.now() - date.getTime()) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d`;
  const months = Math.floor(days / 30);
  return months < 12 ? `${months}mo` : `${Math.floor(months / 12)}y`;
}

function sessionTitle(session: SessionInfo): string {
  const name = session.name?.trim();
  if (name) return name;
  const first = session.firstMessage.replace(/\s+/g, " ").trim();
  return first.length > 0 ? first : "untitled";
}

/** Most recent sessions in this project, newest first, minus the current one. */
async function loadRecentSessions(ctx: ExtensionContext): Promise<RecentSession[]> {
  try {
    const sessions = await SessionManager.list(
      ctx.cwd,
      ctx.sessionManager.getSessionDir(),
    );
    const currentId = ctx.sessionManager.getSessionId();
    return sessions
      .filter((session) => session.id !== currentId)
      .slice(0, RECENT_SESSION_LIMIT)
      .map((session) => ({
        title: sessionTitle(session),
        age: formatSessionAge(session.modified),
      }));
  } catch {
    return [];
  }
}

function applyWelcomeMode(ctx: ExtensionContext, forceInitialRender: boolean): void {
  const notify = (message: string, type?: "info" | "warning" | "error") =>
    ctx.ui.notify(message, type);
  // Capture startup values so the header snapshot never reads stale state later.
  const directory = ctx.cwd;
  const modelText = ctx.model ? formatModelLabel(ctx.model) : undefined;
  const username = loadUsername(ctx);
  const logoType = loadLogoType(ctx);
  const logoColor = loadLogoColor(ctx);
  ctx.ui.setHeader((tui, theme) => {
    // Settings are read inside the factory so a `/chalicesettings` change applies
    // to the recreated header without waiting for the next session start.
    const banner = loadHeaderBannerMode(ctx);
    const header = new WelcomeHeader(tui, theme, {
      banner,
      forceInitialRender,
      notify: banner === "none" ? undefined : notify,
      directory,
      modelText,
      username,
      logoType,
      logoColor,
      showResources: loadShowResources(ctx),
    });
    if (banner === "full") {
      void loadRecentSessions(ctx).then((sessions) =>
        header.setRecentSessions(sessions),
      );
    }
    return header;
  });
}


export default function (pi: ExtensionAPI) {
  let latestCtx: ExtensionContext | undefined;

  registerChaliceSettingsSection(pi, HEADER_SECTION);

  pi.on("session_start", (event, ctx) => {
    latestCtx = ctx;
    if (ctx.mode !== "tui") return;
    applyWelcomeMode(ctx, event.reason === "startup");
  });

  pi.events.on(CHALICE_SETTINGS_EVENT, () => {
    if (latestCtx?.mode === "tui") applyWelcomeMode(latestCtx, false);
  });
}
