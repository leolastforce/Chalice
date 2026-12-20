/**
 * Permission Modes extension for Chalice.
 *
 * Integrates declarative sandbox profiles, real tree-sitter bash AST analysis,
 * network allowlisting, plan approval, and permission-mode auditing.
 *
 * Two independent axes:
 *   - workflow: Act | Plan (alt+m)
 *   - policy: Ask | Project Auto | YOLO (alt+p)
 */

import { Type } from "@earendil-works/pi-ai";
import { createBashTool, getAgentDir, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import path from "node:path";
import { AcceptanceCoordinator } from "./acceptance.ts";
import { BlockedPaths, SessionApprovals } from "./approvals.ts";
import { sandboxAwarenessPrompt } from "./awareness.ts";
import {
  auditStaleDefaults,
  defaultsChangedSince,
  describeStale,
  extensionVersion,
  hasGlobalConfig,
  loadDefaultsHistory,
  readAuditState,
  writeAuditState,
} from "./config-audit.ts";
import {
  SCHEMA_URL,
  globalConfigFile,
  hasMode,
  isUnsafeDomain,
  loadModeConfig,
  loadStockDefaults,
  persistModeDomains,
  persistModeRule,
  profileToConfig,
  readGlobalConfigRaw,
  stockDefaultsFile,
} from "./config-load.ts";
import type { PermState } from "./modes.ts";
import { NetworkSession, normalizeDomain } from "./network.ts";
import { canonicalPath, displayPath, normalizeToolPath } from "./paths.ts";
import { restorePendingPlan, sessionBranch } from "./plan-approval.ts";
import { bashExecPlan } from "./bash-enforce.ts";
import { SandboxController, commandFilesDir, networkFiltered, runtimeInstallDir, withDeniedReads } from "./sandbox.ts";
import {
  ensureScratchDir,
  scratchBase,
  scratchBaseOverridden,
  scratchDirName,
  sweepScratchDirs,
  withScratchDir,
} from "./scratch.ts";
import {
  composeMode,
  type ModeDef,
  PLAN_PROMPT_SENTINEL,
  type PermissionModeConfig,
  type PolicyDef,
  planModeSystemPrompt,
  type SandboxProfile,
  type Surface,
  type WorkflowDef,
} from "./schema.ts";
import { createShowPlanTool } from "./show-plan.ts";

export type WorkflowName = "act" | "plan";
export type PolicyName = "project" | "ask" | "yolo";

/** Payload emitted on `chalice:mode-state` for the status-line badge. */
export interface ModeStatePayload {
  workflow: string;
  options: { name: string; label: string }[];
  policy: string;
  policyLabel: string;
}

/** Match an older alias (or just lowercase the input) for a workflow name. */
export function normalizeWorkflowName(name: unknown): string | undefined {
  if (typeof name !== "string") return undefined;
  const lower = name.trim().toLowerCase();
  if (lower === "think" || lower === "review") return "plan";
  return lower;
}

/** Match an older alias (or just lowercase the input) for a policy name. */
export function normalizePolicyName(name: unknown): string | undefined {
  if (typeof name !== "string") return undefined;
  const lower = name.trim().toLowerCase();
  if (lower === "change" || lower === "auto") return "yolo";
  if (lower === "build") return "project";
  return lower;
}

/** Session entry recording workflow + policy (latest wins on restore). */
const STATE_ENTRY = "perm-state";

function modeContext(workflowName: string, workflow: WorkflowDef, policyName: string, policy: PolicyDef): string {
  const lines = [`[${workflow.label.toUpperCase()} · ${policy.label.toUpperCase()} MODE ACTIVE]`];
  if (workflowName === "plan") {
    lines.push(
      "In this workflow bash runs read-only and only Markdown files can be created or edited. Call show_plan when your plan is written.",
    );
  }
  if (policyName === "ask") {
    lines.push("The user will be asked to approve tool calls before changes are made.");
  } else if (policyName === "project") {
    lines.push(
      "In-project bash, reads, and writes run sandboxed without confirmation. Out-of-project operations prompt.",
    );
  } else if (policyName === "yolo") {
    lines.push("You have full tool access and project edits are applied directly without sandboxing or prompts.");
  }
  return lines.join("\n");
}

export default async function permissionModesExtension(pi: ExtensionAPI): Promise<void> {
  let config: PermissionModeConfig = loadStockDefaults();
  let workflowName = config.defaultWorkflow;
  let policyName = config.defaultPolicy;
  let fallbackMode = false;
  let unrestrictedTools: string[] | undefined;
  const root = process.cwd();

  const pickDef = <T>(defs: Record<string, T>, name: string, fallback: string): T =>
    hasMode(defs, name) ? defs[name]! : hasMode(defs, fallback) ? defs[fallback]! : Object.values(defs)[0]!;

  const currentWorkflow = (): WorkflowDef => pickDef(config.workflows, workflowName, config.defaultWorkflow);
  const currentPolicy = (): PolicyDef => pickDef(config.policies, policyName, config.defaultPolicy);
  const currentMode = (): ModeDef => composeMode(currentWorkflow(), currentPolicy());
  const modeStatePayload = (): ModeStatePayload => ({
    workflow: workflowName,
    options: config.workflowCycleOrder.map((name) => ({
      name,
      label: pickDef(config.workflows, name, config.defaultWorkflow).label,
    })),
    policy: policyName,
    policyLabel: currentPolicy().label,
  });
  const emitModeState = (): void => {
    pi.events.emit("chalice:mode-state", modeStatePayload());
  };
  const stateKey = (): string => `${workflowName}:${policyName}`;

  let scratchDir: string | undefined;
  const blocked = new BlockedPaths();
  const runtimeProfile = (m: ModeDef): SandboxProfile => withScratchDir(m.sandbox, scratchDir);
  const effectiveSandbox = (m: ModeDef): SandboxProfile => withDeniedReads(runtimeProfile(m), blocked.list());

  const sandbox = new SandboxController();
  const approvals = new SessionApprovals();
  const net = new NetworkSession();
  let uiCtx: ExtensionContext | undefined;

  const coordinator = new AcceptanceCoordinator(
    root,
    approvals,
    net,
    sandbox,
    () => config,
    stateKey,
    async (next, ctx) => setState(next, policyName, ctx),
    (text) => pi.sendUserMessage(text, { deliverAs: "followUp" }),
    (type, data) => pi.appendEntry(type, data),
    async (ctx, first, last) => {
      let result: Promise<string> | undefined;
      pi.events.emit("chalice:hashline-resolve-target", {
        ctx,
        first,
        last,
        respond: (value: Promise<string>) => {
          result = value;
        },
      });
      if (!result) throw new Error("Anchor target resolver unavailable");
      return result;
    },
  );

  const localBash = createBashTool(root, {
    spawnHook: (c) => {
      if (!scratchDir) return c;
      const env = { ...c.env, TMPDIR: scratchDir };
      if (process.platform === "win32") Object.assign(env, { TEMP: scratchDir, TMP: scratchDir });
      return { ...c, env };
    },
  });

  const learnForever = (surface: Surface, key: string) => () => {
    try {
      const file = persistModeRule(getAgentDir(), policyName, surface, key, "allow");
      if (uiCtx) {
        config = loadModeConfig(uiCtx.cwd, getAgentDir(), (m) => uiCtx?.ui.notify(m, "warning"));
        uiCtx.ui.notify(
          `permission-mode: always allow ${surface} "${key}" in ${currentMode().label} — saved to ${file}`,
          "info",
        );
      }
    } catch (e) {
      uiCtx?.ui.notify(`permission-mode: could not save rule: ${e}`, "error");
    }
  };

  function captureAvailableTools(): void {
    if (unrestrictedTools === undefined) {
      unrestrictedTools = pi.getActiveTools();
    }
  }

  function toolsForMode(workflow = workflowName, policy = policyName): string[] {
    const available = unrestrictedTools ?? pi.getActiveTools();
    const hide = new Set(
      composeMode(currentWorkflowOrDefault(workflow), currentPolicyOrDefault(policy)).hideTools ?? [],
    );
    return available.filter((name) => !hide.has(name));
  }

  function currentWorkflowOrDefault(name: string): WorkflowDef {
    return pickDef(config.workflows, name, config.defaultWorkflow);
  }

  function currentPolicyOrDefault(name: string): PolicyDef {
    return pickDef(config.policies, name, config.defaultPolicy);
  }

  function applyToolVisibility(): void {
    const desired = toolsForMode();
    const current = pi.getActiveTools();
    if (desired.length !== current.length || desired.some((name, i) => name !== current[i])) {
      pi.setActiveTools(desired);
    }
  }

  const setState = async (
    nextWorkflow: string,
    nextPolicy: string,
    ctx: ExtensionContext,
    persist = true,
    viaFallback = false,
  ): Promise<void> => {
    const hasNextWorkflow = hasMode(config.workflows, nextWorkflow);
    const hasNextPolicy = hasMode(config.policies, nextPolicy);
    if (!hasNextWorkflow && !hasNextPolicy) return;
    captureAvailableTools();
    uiCtx = ctx;
    const previousWorkflow = workflowName;
    if (hasNextWorkflow) workflowName = nextWorkflow;
    if (hasNextPolicy) policyName = nextPolicy;
    fallbackMode = viaFallback;

    if (!viaFallback) {
      process.env.PI_WORKFLOW_MODE = workflowName;
      process.env.PI_PERMISSION_MODE = policyName;
    }
    const m = currentMode();
    await sandbox.applyProfile(runtimeProfile(m));
    applyToolVisibility();
    emitModeState();

    if (persist) {
      pi.appendEntry<PermState>(STATE_ENTRY, { workflow: workflowName, policy: policyName });
    }

    if (persist && previousWorkflow !== workflowName) {
      await coordinator.checkManualModeSwitchPlanPrompt(workflowName, currentWorkflow().label, ctx);
    }
  };

  const cycleWorkflow = async (ctx: ExtensionContext): Promise<void> => {
    const order = config.workflowCycleOrder;
    const idx = order.indexOf(workflowName);
    const next = order[(idx + 1) % order.length]!;
    await setState(next, policyName, ctx);
  };

  const cyclePolicy = async (ctx: ExtensionContext): Promise<void> => {
    const order = config.policyCycleOrder;
    const idx = order.indexOf(policyName);
    const next = order[(idx + 1) % order.length]!;
    await setState(workflowName, next, ctx);
  };

  const pickState = (
    ctx: ExtensionContext,
    useFlag: boolean,
  ): { workflow: string; policy: string; fallback: boolean } => {
    let resolvedWorkflow: string | undefined;
    let resolvedPolicy: string | undefined;
    if (useFlag) {
      const wfFlag = normalizeWorkflowName(pi.getFlag("workflow"));
      if (wfFlag && hasMode(config.workflows, wfFlag)) resolvedWorkflow = wfFlag;
      const polFlag = normalizePolicyName(pi.getFlag("perm") || pi.getFlag("permission-mode"));
      if (polFlag && hasMode(config.policies, polFlag)) resolvedPolicy = polFlag;
    }
    if (!resolvedWorkflow || !resolvedPolicy) {
      let savedWorkflow: string | undefined;
      let savedPolicy: string | undefined;
      for (const entry of ctx.sessionManager.getEntries()) {
        if (entry.type === "custom" && entry.customType === STATE_ENTRY) {
          const data = entry.data as Partial<PermState> | undefined;
          const wf = normalizeWorkflowName(data?.workflow);
          if (wf && hasMode(config.workflows, wf)) savedWorkflow = wf;
          const pol = normalizePolicyName(data?.policy);
          if (pol && hasMode(config.policies, pol)) savedPolicy = pol;
        }
      }
      resolvedWorkflow ??= savedWorkflow;
      resolvedPolicy ??= savedPolicy;
    }
    if (!resolvedWorkflow) {
      const env = normalizeWorkflowName(process.env.PI_WORKFLOW_MODE);
      if (env && hasMode(config.workflows, env)) resolvedWorkflow = env;
    }
    if (!resolvedPolicy) {
      const env = normalizePolicyName(process.env.PI_PERMISSION_MODE);
      if (env && hasMode(config.policies, env)) resolvedPolicy = env;
    }
    let fallback = false;
    if (!resolvedPolicy && !ctx.hasUI) {
      resolvedPolicy = hasMode(config.policies, "ask") ? "ask" : undefined;
      fallback = true;
    }
    return {
      workflow: resolvedWorkflow ?? workflowName,
      policy: resolvedPolicy ?? policyName,
      fallback,
    };
  };

  const networkEnforcing = () => sandbox.ready && networkFiltered(currentMode().sandbox);

  const toggleNetwork = async (ctx: ExtensionContext): Promise<void> => {
    uiCtx = ctx;
    if (!networkEnforcing()) {
      return ctx.ui.notify("permission-mode: network is not filtered in this mode/state — nothing to toggle", "info");
    }
    net.open = !net.open;
    ctx.ui.notify(
      net.open
        ? "Network: OPEN for this session — domain filtering disabled (alt+n to re-enable)"
        : "Network: filtered — domain allowlist active",
      net.open ? "warning" : "info",
    );
  };

  pi.registerFlag("perm", {
    description: `Start in policy: ${config.policyCycleOrder.join(" | ")}`,
    type: "string",
    default: "",
  });
  pi.registerFlag("permission-mode", {
    description: `Start in policy: ${config.policyCycleOrder.join(" | ")}`,
    type: "string",
    default: "",
  });
  pi.registerFlag("workflow", {
    description: `Start in workflow: ${config.workflowCycleOrder.join(" | ")}`,
    type: "string",
    default: "",
  });
  pi.registerFlag("no-sandbox", {
    description: "Disable OS-level sandboxing for the sandboxed policies",
    type: "boolean",
    default: false,
  });

  pi.registerShortcut("alt+m", {
    description: `Cycle workflow (${config.workflowCycleOrder.join(" -> ")})`,
    handler: async (ctx) => cycleWorkflow(ctx),
  });

  pi.registerShortcut("alt+p", {
    description: `Cycle policy (${config.policyCycleOrder.join(" -> ")})`,
    handler: async (ctx) => cyclePolicy(ctx),
  });

  pi.registerShortcut("alt+n", {
    description: "Toggle network filtering for this session (filtered <-> open)",
    handler: toggleNetwork,
  });

  const handleAxisCommand = async (axis: "workflow" | "policy", args: string, ctx: ExtensionContext) => {
    const raw = args.trim().toLowerCase();
    const sub = raw.split(/\s+/, 1)[0] ?? "";
    const isWorkflow = axis === "workflow";
    const currentName = isWorkflow ? workflowName : policyName;
    const order = isWorkflow ? config.workflowCycleOrder : config.policyCycleOrder;
    const defs: Record<string, unknown> = isWorkflow ? config.workflows : config.policies;
    const noun = isWorkflow ? "Workflow" : "Policy";
    if (!sub) {
      return ctx.ui.notify(`${noun}: ${currentName}. Available: ${order.join(", ")}.`, "info");
    }
    if (sub === "clear-approvals") {
      approvals.clearAll();
      blocked.clear();
      return ctx.ui.notify("permission-mode: cleared session approvals and blocked paths", "info");
    }
    if (sub === "blocks") {
      const list = blocked.list();
      return ctx.ui.notify(
        list.length
          ? `permission-mode: blocked paths:\n${list.map((b) => `  - ${displayPath(b)}`).join("\n")}`
          : "permission-mode: no blocked paths",
        "info",
      );
    }
    if (sub === "unblock" || sub.startsWith("unblock ")) {
      const targetPath = raw.slice("unblock".length).trim();
      if (!targetPath)
        return ctx.ui.notify(`permission-mode: usage: /${isWorkflow ? "mode" : "perm"} unblock <path>`, "warning");
      const target = canonicalPath(root, normalizeToolPath(targetPath));
      if (!blocked.remove(target))
        return ctx.ui.notify(`permission-mode: ${displayPath(target)} is not blocked`, "warning");
      return ctx.ui.notify(`permission-mode: ${displayPath(target)} is readable again`, "info");
    }
    if (sub === "init") {
      const dest = globalConfigFile(getAgentDir());
      return ctx.ui.notify(`permission-mode: global config path is ${dest}`, "info");
    }

    const normalized = isWorkflow ? normalizeWorkflowName(sub) : normalizePolicyName(sub);
    if (normalized && hasMode(defs, normalized)) {
      if (isWorkflow) await setState(normalized, policyName, ctx);
      else await setState(workflowName, normalized, ctx);
      return;
    }
    ctx.ui.notify(`Unknown ${axis} "${sub}". Available: ${order.join(", ")}.`, "error");
  };

  pi.registerCommand("mode", {
    description: `Set the workflow: /mode [${config.workflowCycleOrder.join("|")}]`,
    getArgumentCompletions: (prefix) =>
      config.workflowCycleOrder
        .filter((candidate) => candidate.startsWith(prefix.trim().toLowerCase()))
        .map((name) => ({ value: name, label: name })),
    handler: (args, ctx) => handleAxisCommand("workflow", args, ctx),
  });

  pi.registerCommand("perm", {
    description: `Set the policy: /perm [${config.policyCycleOrder.join("|")}]`,
    getArgumentCompletions: (prefix) =>
      config.policyCycleOrder
        .filter((candidate) => candidate.startsWith(prefix.trim().toLowerCase()))
        .map((name) => ({ value: name, label: name })),
    handler: (args, ctx) => handleAxisCommand("policy", args, ctx),
  });

  pi.registerCommand("plan", {
    description: "Plan approval: /plan approve | /plan status",
    handler: async (args, ctx) => {
      const arg = args.trim().toLowerCase();
      if (arg === "approve") {
        if (!coordinator.currentPendingPlan) {
          return ctx.ui.notify("permission-mode: no plan pending", "warning");
        }
        await coordinator.approvePlan(ctx);
        return;
      }
      if (arg === "" || arg === "status") {
        return ctx.ui.notify(
          coordinator.currentPendingPlan
            ? `permission-mode: pending plan: ${coordinator.currentPendingPlan.path}`
            : "permission-mode: no plan pending",
          "info",
        );
      }
      ctx.ui.notify("permission-mode: usage: /plan approve | status", "warning");
    },
  });

  pi.registerCommand("net", {
    description: "Network sandbox: /net [status|allow <domain…>|open|restrict|reset]",
    handler: async (args, ctx) => {
      uiCtx = ctx;
      const m = currentMode();
      const parts = args.trim().split(/\s+/).filter(Boolean);
      const sub = (parts[0] ?? "status").toLowerCase();
      if (sub === "open") {
        if (!net.open) return toggleNetwork(ctx);
        return ctx.ui.notify("permission-mode: network is already open", "info");
      }
      if (sub === "restrict") {
        if (net.open) return toggleNetwork(ctx);
        return ctx.ui.notify("permission-mode: network filtering is already active", "info");
      }
      if (sub === "reset") {
        net.clear();
        return ctx.ui.notify("permission-mode: cleared network grants/denies", "info");
      }
      if (sub === "allow") {
        const domains = [
          ...new Set(
            parts
              .slice(1)
              .map(normalizeDomain)
              .filter((d): d is string => d !== undefined),
          ),
        ];
        const safe = domains.filter((d) => !isUnsafeDomain(d));
        if (safe.length === 0) {
          return ctx.ui.notify("permission-mode: usage: /net allow <domain>", "warning");
        }
        net.grant(safe);
        return ctx.ui.notify(`permission-mode: allowed for session: ${safe.join(", ")}`, "info");
      }
      ctx.ui.notify(`Network (${m.label}): ${net.open ? "open" : "filtered"}`, "info");
    },
  });

  pi.registerCommand("sandbox", {
    description: "Show sandbox status and configuration",
    handler: async (_args, ctx) => {
      const m = currentMode();
      if (!m.sandbox.enabled) {
        return ctx.ui.notify(`${m.label}: sandbox disabled for this state`, "info");
      }
      if (sandbox.disabled) return ctx.ui.notify("Sandbox disabled via --no-sandbox", "info");
      if (!sandbox.ready) return ctx.ui.notify(`Sandbox unavailable: ${sandbox.warn ?? "unknown"}`, "warning");
      const c = profileToConfig(effectiveSandbox(m));
      ctx.ui.notify(`Sandbox: ACTIVE for ${m.label}\nWritable: ${c.filesystem.allowWrite.join(", ")}`, "info");
    },
  });

  pi.registerTool(createShowPlanTool(root));

  pi.registerTool({
    name: "request_network_access",
    label: "Request network access",
    promptSnippet: "Ask the user to allow bash network access to domains outside the sandbox allowlist",
    description: "Ask the user to allow bash network access to one or more domains outside the sandbox allowlist.",
    parameters: Type.Object({
      domains: Type.Array(Type.String({ description: "Domain or subdomain wildcard" })),
      reason: Type.String({ description: "One short line: why access is needed" }),
    }),
    async execute(_id, params, _signal, _onUpdate, ctx) {
      return coordinator.handleRequestNetworkAccess(params as { domains?: string[]; reason?: string }, ctx ?? uiCtx!, {
        mode: currentMode(),
        isNetworkFiltered: networkFiltered(currentMode().sandbox),
        onForever: async (domains) => {
          persistModeDomains(getAgentDir(), policyName, domains);
        },
      });
    },
  });

  pi.events.on("chalice:mode", async (value) => {
    const wf = normalizeWorkflowName(value);
    const pol = normalizePolicyName(value);
    const matchWorkflow = wf !== undefined && hasMode(config.workflows, wf);
    const matchPolicy = pol !== undefined && hasMode(config.policies, pol);
    if (!matchWorkflow && !matchPolicy) return;
    if (uiCtx) {
      if (matchWorkflow && matchPolicy) {
        await setState(wf, pol, uiCtx);
      } else if (matchWorkflow) {
        await setState(wf, policyName, uiCtx);
      } else {
        await setState(workflowName, pol!, uiCtx);
      }
    } else {
      if (matchWorkflow) workflowName = wf!;
      if (matchPolicy) policyName = pol!;
      applyToolVisibility();
      emitModeState();
    }
  });

  pi.on("session_start", async (_event, ctx) => {
    uiCtx = ctx;
    ctx.ui.setStatus("perm", undefined);
    try {
      config = loadModeConfig(ctx.cwd, getAgentDir(), (m) => ctx.ui.notify(m, "warning"));
    } catch {
      // keep existing
    }
    if (!hasMode(config.workflows, workflowName)) workflowName = config.defaultWorkflow;
    if (!hasMode(config.policies, policyName)) policyName = config.defaultPolicy;
    const picked = pickState(ctx, true);
    workflowName = picked.workflow;
    policyName = picked.policy;
    coordinator.setPendingPlan(restorePendingPlan(sessionBranch(ctx)));

    delete process.env.CHALICE_SESSION_SCRATCH_DIR;
    scratchDir = undefined;
    const base = scratchBase();
    const dir = path.join(base, scratchDirName(ctx.sessionManager.getSessionId?.()));
    if (ensureScratchDir(dir, { sharedBase: !scratchBaseOverridden() })) {
      scratchDir = dir;
      process.env.CHALICE_SESSION_SCRATCH_DIR = dir;
      process.env.CLAUDE_CODE_TMPDIR = dir;
      process.env.CLAUDE_TMPDIR = dir;
      sweepScratchDirs(base, dir);
    }

    await sandbox.init({
      cwd: ctx.cwd,
      noSandbox: pi.getFlag("no-sandbox") === true,
      hasUI: ctx.hasUI,
      notify: (m) => ctx.ui.notify(m, "warning"),
      profile: runtimeProfile(currentMode()),
      askHost: (host, port) =>
        net.decide(host, port, (h, p) =>
          coordinator.handleLiveNetworkAsk(h, p, uiCtx, async (d) => {
            persistModeDomains(getAgentDir(), policyName, [d]);
          }),
        ),
    });

    if (sandbox.ready) {
      pi.registerTool({
        name: "bash",
        label: "Bash",
        description: "Run a sandboxed shell command",
        parameters: Type.Object({ command: Type.String(), timeout: Type.Optional(Type.Number()) }),
        async execute(id, params, signal, onUpdate, execCtx) {
          const execCwd = execCtx?.cwd ?? ctx.cwd ?? root;
          const approved = coordinator.consumeApprovedUnsandboxed(id);
          const m = currentMode();
          const plan = bashExecPlan(m.sandbox.enabled, m.sandbox.writable, sandbox.ready, approved);
          const ops = plan.sandboxed
            ? sandbox.bashOps({
                readOnly: plan.readOnly,
                keepWritable: scratchDir ? [scratchDir] : [],
                extraDenyRead: blocked.list(),
                tmpdir: scratchDir,
              })
            : null;
          const bash = createBashTool(execCwd, { operations: ops ?? undefined });
          return bash.execute(id, params, signal, onUpdate);
        },
      });
    }

    await setState(picked.workflow, picked.policy, ctx, false, picked.fallback);
  });

  pi.on("session_tree", async (_event, ctx) => {
    uiCtx = ctx;
    coordinator.setPendingPlan(restorePendingPlan(sessionBranch(ctx)));
    const picked = pickState(ctx, false);
    await setState(picked.workflow, picked.policy, ctx, false, picked.fallback);
  });

  pi.on("session_shutdown", async (_event, ctx) => {
    if (process.env.CHALICE_SESSION_SCRATCH_DIR === scratchDir) delete process.env.CHALICE_SESSION_SCRATCH_DIR;
    approvals.clearAll();
    blocked.clear();
    net.clear();
    coordinator.setPendingPlan(undefined);
    await sandbox.reset();
  });

  pi.on("agent_start", () => {
    coordinator.onAgentRunStart();
  });

  pi.on("agent_end", async (_event, ctx) => {
    await coordinator.offerPlanApproval(ctx, currentMode());
  });

  pi.on("tool_execution_end", (event) => {
    coordinator.onToolExecutionEnd(
      event.toolCallId,
      event.isError,
      event.result,
      currentMode().systemPrompt === PLAN_PROMPT_SENTINEL,
    );
  });

  pi.on("tool_call", async (event, ctx) => {
    uiCtx = ctx;
    const m = currentMode();
    const decision = await coordinator.evaluateToolCall(event, ctx, {
      mode: m,
      effectiveSandbox: effectiveSandbox(m),
      blocked,
      learnForever,
    });
    return decision;
  });

  pi.on("before_agent_start", async (event) => {
    applyToolVisibility();
    const m = currentMode();
    const parts: string[] = [];

    const aware = sandboxAwarenessPrompt(
      { ...m, sandbox: effectiveSandbox(m) },
      {
        active: sandbox.ready && !sandbox.disabled,
        reason: sandbox.disabled ? "disabled via --no-sandbox" : sandbox.warn,
        networkOpen: net.open,
        sessionDomains: net.grants(),
        scratchDir,
      },
    );
    if (aware) parts.push(aware);

    const sp = m.systemPrompt;
    if (sp && !fallbackMode) {
      parts.push(sp === PLAN_PROMPT_SENTINEL ? planModeSystemPrompt(new Date().toISOString().slice(0, 10)) : sp);
    }

    event.systemPromptOptions.selectedTools = toolsForMode();

    return {
      systemPrompt: parts.length > 0 ? [event.systemPrompt, ...parts].join("\n\n") : undefined,
      message: {
        customType: "permission-mode-context",
        content: modeContext(workflowName, currentWorkflow(), policyName, currentPolicy()),
        display: false,
      },
    };
  });

  pi.on("context", async (event) => {
    const content = modeContext(workflowName, currentWorkflow(), policyName, currentPolicy());
    let foundCurrent = false;

    const messages = event.messages.filter((message) => {
      const msg = message as { customType?: string; content?: unknown };
      if (msg.customType !== "permission-mode-context") return true;
      if (typeof msg.content !== "string") return true;
      if (msg.content === content) {
        foundCurrent = true;
        return true;
      }
      return false;
    });

    if (!foundCurrent) {
      messages.push({
        role: "custom",
        customType: "permission-mode-context",
        content,
        display: false,
      } as (typeof messages)[number]);
    }
    return { messages };
  });
}
