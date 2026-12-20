/**
 * Mode schema — the declarative vocabulary a permission state is built from.
 *
 * Two independent axes compose into one effective MODE:
 *   - workflows: what the agent is doing (Act | Plan). A workflow is an overlay:
 *     optional system prompt, tool hiding, sandbox constraints, and an extra
 *     most-restrictive permission layer.
 *   - policies: how much is auto-approved (Ask | Project Auto | YOLO). A policy
 *     owns the sandbox profile, the base allow/ask/deny policy keyed by surface,
 *     and the protected-path backstop switch.
 *
 * A MODE is data: the composed bundle the resolver and acceptance coordinator
 * evaluate (sandbox profile, permission layers, UI metadata, prompt injection).
 */

import type { PlanApprovalConfig } from "./plan-approval.ts";

/** Three-state permission outcome (opencode-compatible semantics). */
export type Action = "allow" | "ask" | "deny";

/** A glob pattern → action map. The `"*"` key is the universal fallback. */
export type PatternMap = Record<string, Action>;

/** A surface value is either a shorthand action or a pattern-map. */
export type SurfaceValue = Action | PatternMap;

/**
 * The gateable surfaces.
 *   path                cross-cutting gate over ALL file access (incl. bash args);
 *                       a `path` deny overrides any per-tool allow.
 *   external_directory  the out-of-project (CWD-escape) boundary.
 *   read/write/edit/grep/find/ls   per-file-tool, matched against `input.path`.
 *   bash                per-command patterns, matched against each extracted
 *                       command name (+ path-like args via path/external_directory).
 *   web_search          the web_search tool.
 *   tool                generic surface for any non-builtin (extension) tool, by name.
 *   skill               skills, matched by skill name (gated via the input event).
 */
export type Surface =
  | "path"
  | "external_directory"
  | "read"
  | "write"
  | "edit"
  | "grep"
  | "find"
  | "ls"
  | "bash"
  | "web_search"
  | "tool"
  | "skill";

/** The set of valid surface names, for loader validation. */
export const SURFACES: Surface[] = [
  "path",
  "external_directory",
  "read",
  "write",
  "edit",
  "grep",
  "find",
  "ls",
  "bash",
  "web_search",
  "tool",
  "skill",
];

/** Surfaces that resolve against a filesystem path (subject to the `path` gate). */
export const FILE_SURFACES: Surface[] = ["read", "write", "edit", "grep", "find", "ls", "bash"];

/** Footer label colors (semantic theme tokens, no icons). */
export type ModeColor = "muted" | "mdLink" | "accent" | "error";

/**
 * The OS-sandbox profile for a policy. `enabled:false` runs bash unsandboxed
 * (YOLO); `writable:false` confines bash to reads (Plan). The filesystem/network
 * fields feed @anthropic-ai/sandbox-runtime.
 */
export interface SandboxProfile {
  enabled: boolean;
  writable: boolean;
  allowWrite?: string[];
  denyWrite?: string[];
  denyRead?: string[];
  /**
   * Paths readable again inside a `denyRead` region (deny-then-allow). A
   * more specific `denyRead` inside an `allowRead` entry still wins, and so
   * does a session block. Project configs may only remove entries.
   */
  allowRead?: string[];
  network?: { allowedDomains?: string[]; deniedDomains?: string[] };
  /**
   * Ask the user live when bash tries to reach a host outside the allowlist
   * (the connection waits while they decide). Defaults to true; false denies
   * silently as before. Project configs may set it to false (stricter), never
   * back to true.
   */
  askOnBlockedHost?: boolean;
}

/** The Act | Plan layer. Every field is optional overlay data. */
export interface WorkflowDef {
  label: string;
  color: ModeColor;
  /**
   * Optional system-prompt injected via before_agent_start while this workflow
   * is active. The sentinel `"@plan"` is resolved at runtime to the date-stamped
   * `planModeSystemPrompt(today)`; any other string is injected verbatim.
   */
  systemPrompt?: string;
  /**
   * Inject a factual description of the sandbox boundaries into the system
   * prompt each turn. Defaults to the policy's setting.
   */
  injectSandboxInfo?: boolean;
  /**
   * Sandbox constraints layered over the active policy: fields present here win.
   * Plan uses `{enabled:true, writable:false}` so YOLO cannot unlock writes.
   */
  sandbox?: Partial<SandboxProfile>;
  /** Extra most-restrictive permission layer applied after the policy. */
  permission?: Partial<Record<Surface, SurfaceValue>>;
  /** Tool names hidden from the model while this workflow is active. */
  hideTools?: string[];
  /** Override the policy's protected-path backstop switch. */
  bypassProtectedPaths?: boolean;
  /**
   * Internal (NOT part of the JSON schema): a project config's tighten-only
   * permission overlay, set by the loader.
   */
  projectOverlay?: Partial<Record<Surface, SurfaceValue>>;
}

/** The execution-policy layer (Ask | Project Auto | YOLO). */
export interface PolicyDef {
  label: string;
  color: ModeColor;
  /** System prompt used when the active workflow does not define one. */
  systemPrompt?: string;
  /**
   * Inject a factual description of this policy's sandbox boundaries into the
   * system prompt each turn (default true). Modes with `sandbox.enabled:false`
   * never inject.
   */
  injectSandboxInfo?: boolean;
  sandbox: SandboxProfile;
  permission: Partial<Record<Surface, SurfaceValue>>;
  /** Tool names hidden from the model while this policy is active. */
  hideTools?: string[];
  /**
   * Skip the hard protected-path backstop (`.git`, `.env`, dotfiles) for file
   * tools. Defaults to false. Only YOLO sets this true.
   */
  bypassProtectedPaths?: boolean;
  /**
   * Internal (NOT part of the JSON schema): a project config's tighten-only
   * permission overlay, set by the loader. The resolver folds it in as an extra
   * most-restrictive layer, so it can only tighten the base policy, never loosen
   * it — regardless of the patterns it contains.
   */
  projectOverlay?: Partial<Record<Surface, SurfaceValue>>;
}

/** One effective mode: a workflow composed over a policy. Never written to config. */
export interface ModeDef {
  label: string;
  color: ModeColor;
  systemPrompt?: string;
  injectSandboxInfo?: boolean;
  sandbox: SandboxProfile;
  permission: Partial<Record<Surface, SurfaceValue>>;
  hideTools?: string[];
  bypassProtectedPaths?: boolean;
  /**
   * Extra most-restrictive permission layers applied after `permission`, in
   * order: the workflow's restrictions, then project tighten-only overlays.
   */
  overlays?: Partial<Record<Surface, SurfaceValue>>[];
}

/** Compose a workflow over a policy into the effective mode the runtime evaluates. */
export function composeMode(workflow: WorkflowDef, policy: PolicyDef): ModeDef {
  const overlays: Partial<Record<Surface, SurfaceValue>>[] = [];
  if (workflow.permission && Object.keys(workflow.permission).length > 0) overlays.push(workflow.permission);
  if (workflow.projectOverlay && Object.keys(workflow.projectOverlay).length > 0)
    overlays.push(workflow.projectOverlay);
  if (policy.projectOverlay && Object.keys(policy.projectOverlay).length > 0) overlays.push(policy.projectOverlay);
  return {
    label: `${workflow.label} · ${policy.label}`,
    color: policy.color,
    systemPrompt: workflow.systemPrompt ?? policy.systemPrompt,
    injectSandboxInfo: workflow.injectSandboxInfo ?? policy.injectSandboxInfo,
    sandbox: { ...policy.sandbox, ...(workflow.sandbox ?? {}) },
    permission: policy.permission,
    hideTools: workflow.hideTools ?? policy.hideTools,
    bypassProtectedPaths: workflow.bypassProtectedPaths ?? policy.bypassProtectedPaths ?? false,
    ...(overlays.length > 0 ? { overlays } : {}),
  };
}

/** Top-level config: the workflow and policy registries plus cycle/default metadata. */
export interface PermissionModeConfig {
  $schema?: string;
  defaultWorkflow: string;
  defaultPolicy: string;
  /** alt+m cycle order for workflows; also the display order. */
  workflowCycleOrder: string[];
  /** alt+p cycle order for policies; also the display order. */
  policyCycleOrder: string[];
  workflows: Record<string, WorkflowDef>;
  policies: Record<string, PolicyDef>;
  /** One-step plan approval settings (plan-approval.ts). Global config only. */
  plan?: PlanApprovalConfig;
}

/** Sentinel a workflow's `systemPrompt` can use to request the Plan-mode prompt. */
export const PLAN_PROMPT_SENTINEL = "@plan";

/**
 * System-prompt addition injected while the Plan workflow is active (resolved
 * from the `"@plan"` sentinel). `today` is an ISO date (YYYY-MM-DD) stamped at
 * call time so the suggested plan filename uses the current date.
 */
export function planModeSystemPrompt(today: string): string {
  return [
    "## Plan Mode is active",
    "",
    "In this mode bash runs read-only and only Markdown files can be created or",
    "edited, so do not change code now.",
    "",
    "If the user asks you to plan a task (a feature, refactor, investigation, or any",
    "multi-step change):",
    `1. Use the **Write** tool to create the plan file at \`plan/${today}_<short-kebab-description>.md\`.`,
    "   Write creates the `plan/` directory automatically — do NOT run `mkdir` or any",
    "   other bash command to make the folder (bash is read-only here and will fail).",
    "2. Keep it concise but actionable — context, approach, the files to change, and",
    "   how to verify.",
    "3. Then call the **show_plan** tool with that file path — it renders the plan in",
    "   the terminal for the user. Do NOT paste the plan text into your reply; show_plan",
    "   displays it.",
    "4. After show_plan, do NOT summarize, recap, or describe the plan, and add no other",
    "   commentary. Your entire reply must be a single short line: ask the user to review",
    "   the plan and accept it in the prompt that follows (or press `alt+m` / run `/plan approve`).",
    "",
    "For quick questions that aren't planning tasks, just answer normally.",
  ].join("\n");
}
