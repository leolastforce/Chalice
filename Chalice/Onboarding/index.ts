import type { ExtensionAPI, ExtensionCommandContext, ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	getUsername,
	isUsernameEnabled,
	readChaliceSettings,
	updateGlobalSettings,
} from "../Basics/src/settings.ts";
import {
	type OnboardingResult,
	type OnboardingStatuses,
	OnboardingComponent,
	type OnboardingStepAction,
} from "./src/onboarding.ts";

const statuses: OnboardingStatuses = { model: "pending", webSearch: "pending", semanticIndex: "pending" };

/**
 * Chalice's guided first-run setup, ported from the fork. Provider login stays
 * Pi's (`/login`); the model step offers already-authenticated models. Web
 * search and indexing dispatch their extension commands, then ask the user to
 * rerun `/onboarding` to confirm the result.
 */
export default function chaliceOnboarding(pi: ExtensionAPI): void {
	pi.registerCommand("onboarding", {
		description: "Guided Chalice setup: model, web search, semantic indexing, and username",
		handler: async (_args: string, ctx: ExtensionCommandContext) => {
			if (ctx.mode !== "tui") {
				ctx.ui.notify("Onboarding needs the interactive TUI.", "warning");
				return;
			}
			await runOnboarding(pi, ctx, false);
		},
	});
}

async function runOnboarding(
	pi: ExtensionAPI,
	ctx: ExtensionContext,
	startCompleted: boolean,
): Promise<void> {
	let completed = startCompleted;
	for (;;) {
		const settings = readChaliceSettings(ctx);
		const result = await ctx.ui.custom<OnboardingResult>((tui, theme, keybindings, done) => {
			return new OnboardingComponent(
				tui,
				theme,
				keybindings,
				{
					statuses: { ...statuses },
					usernameEnabled: isUsernameEnabled(settings),
					username: getUsername(settings),
					onUsernameChange: (name) => {
						updateGlobalSettings(
							name === undefined
								? { username: undefined }
								: isUsernameEnabled(settings)
									? { username: name }
									: { username: name, usernameEnabled: true },
						);
					},
					startCompleted: completed,
				},
				done,
			);
		});
		if (!result) return;

		if (result.type === "done") return;
		if (result.type === "exit") {
			ctx.ui.notify("Exited onboarding.", "info");
			return;
		}
		if (result.type === "customize-appearance") {
			await customizeAppearance(ctx);
			completed = true;
			continue;
		}
		completed = false;

		const action = result.action;
		if (action === "configure:model") {
			if (await configureModel(pi, ctx)) statuses.model = "configured";
			continue;
		}
		if (action === "configure:webSearch") {
			if (dispatchSetupCommand(pi, ctx, "/websearch-auth onboarding")) {
				statuses.webSearch = "confirmation";
			}
			return;
		}
		if (action === "configure:semanticIndex") {
			if (dispatchSetupCommand(pi, ctx, "/index onboarding")) {
				statuses.semanticIndex = "confirmation";
			}
			return;
		}
		applyStepAction(action);
	}
}

function applyStepAction(action: OnboardingStepAction): void {
	const [kind, step] = action.split(":") as ["configure" | "confirm" | "skip", keyof OnboardingStatuses];
	if (kind === "skip") statuses[step] = "skipped";
	else if (kind === "confirm") statuses[step] = "configured";
}

async function configureModel(pi: ExtensionAPI, ctx: ExtensionContext): Promise<boolean> {
	const models = ctx.modelRegistry.getAvailable();
	if (models.length === 0) {
		ctx.ui.notify(
			"No model provider is authenticated yet. Run /login to add one, then run /onboarding again.",
			"warning",
		);
		return false;
	}
	const labels = models.map((model) => `${model.provider}/${model.id}`);
	const choice = await ctx.ui.select("Select a model", labels);
	if (!choice) return false;
	const index = labels.indexOf(choice);
	const model = index >= 0 ? models[index] : undefined;
	if (!model) return false;
	const applied = await pi.setModel(model);
	ctx.ui.notify(
		applied ? `Model set to ${choice}.` : `Could not set ${choice}. Authenticate its provider with /login.`,
		applied ? "info" : "warning",
	);
	return applied;
}

function dispatchSetupCommand(pi: ExtensionAPI, ctx: ExtensionContext, command: string): boolean {
	const name = command.split(" ")[0]?.slice(1) ?? command;
	if (!pi.getCommands().some((entry) => entry.name === name)) {
		ctx.ui.notify(
			`${command.split(" ")[0]} is unavailable. The setup step can be retried after its extension is loaded.`,
			"warning",
		);
		return false;
	}
	pi.sendUserMessage(command, { expandPromptTemplates: true });
	ctx.ui.notify(`Complete the setup, then run /onboarding again to confirm it.`, "info");
	return true;
}

async function customizeAppearance(ctx: ExtensionContext): Promise<void> {
	const themes = ctx.ui.getAllThemes();
	if (themes.length === 0) {
		ctx.ui.notify("No themes are available.", "warning");
		return;
	}
	const current = ctx.ui.theme.name;
	const labels = themes.map((theme) => (theme.name === current ? `${theme.name} (current)` : theme.name));
	const choice = await ctx.ui.select("Select a theme", labels);
	if (!choice) return;
	const name = choice.replace(/ \(current\)$/, "");
	const result = ctx.ui.setTheme(name);
	if (result.success) ctx.ui.notify(`Theme set to ${name}.`, "info");
	else ctx.ui.notify(`Could not set theme: ${result.error ?? "unknown error"}`, "error");
}
