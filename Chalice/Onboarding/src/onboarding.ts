import type { KeybindingsManager, Theme } from "@earendil-works/pi-coding-agent";
import {
	type Component,
	Container,
	type Focusable,
	Input,
	type Keybinding,
	Spacer,
	Text,
	type TUI,
	visibleWidth,
} from "@earendil-works/pi-tui";

export type OnboardingStepId = "model" | "webSearch" | "semanticIndex";
export type OnboardingStepStatus = "pending" | "confirmation" | "configured" | "skipped";
export type OnboardingStepAction =
	| `configure:${OnboardingStepId}`
	| `confirm:${OnboardingStepId}`
	| `skip:${OnboardingStepId}`;

export type OnboardingStatuses = Record<OnboardingStepId, OnboardingStepStatus>;

export type OnboardingResult =
	| { type: "action"; action: OnboardingStepAction }
	| { type: "customize-appearance" }
	| { type: "done" }
	| { type: "exit" };

export interface OnboardingOptions {
	statuses: OnboardingStatuses;
	usernameEnabled: boolean;
	username: string | undefined;
	onUsernameChange: (name: string | undefined) => void;
	/** Open on the completion summary instead of the setup list. */
	startCompleted?: boolean;
}

const STEPS: Array<{ id: OnboardingStepId; label: string; heading: string; description: string }> = [
	{
		id: "model",
		label: "Model provider",
		heading: "Set up your model provider",
		description: "Authenticate providers with /login, then pick the active model here.",
	},
	{
		id: "webSearch",
		label: "Web search",
		heading: "Set up your web search provider",
		description: "Exa is recommended; Firecrawl is set up by default.",
	},
	{
		id: "semanticIndex",
		label: "Semantic file indexing",
		heading: "Semantic file indexing",
		description: "Highly recommended: smart file search that saves context memory.",
	},
];

const LOGO = [
	"   █████████  █████                ████   ███                   ",
	"  ███░░░░░███░░███                ░░███  ░░░                    ",
	" ███     ░░░  ░███████    ██████   ░███  ████   ██████   ██████ ",
	"░███          ░███░░███  ░░░░░███  ░███ ░░███  ███░░███ ███░░███",
	"░███          ░███ ░███   ███████  ░███  ░███ ░███ ░░░ ░███████ ",
	"░░███     ███ ░███ ░███  ███░░███  ░███  ░███ ░███  ███░███░░░  ",
	" ░░█████████  ████ █████░░████████ █████ █████░░██████ ░░██████ ",
	"  ░░░░░░░░░  ░░░░ ░░░░░  ░░░░░░░░ ░░░░░ ░░░░░  ░░░░░░   ░░░░░░  ",
];

const LOGO_WIDTH = Math.max(...LOGO.map(visibleWidth));

type View = "main" | "name" | "appearance" | "exit" | "complete";

function formatKey(keybindings: KeybindingsManager, keybinding: Keybinding): string {
	return keybindings.getKeys(keybinding).join("/");
}

function keyHint(
	theme: Theme,
	keybindings: KeybindingsManager,
	keybinding: Keybinding,
	description: string,
): string {
	const key = formatKey(keybindings, keybinding);
	return `${theme.fg("dim", key)}${theme.fg("muted", ` ${description}`)}`;
}

function renderLogo(theme: Theme, width: number): string[] {
	if (width < LOGO_WIDTH) return [theme.fg("accent", "CHALICE")];
	const left = Math.max(0, Math.floor((width - LOGO_WIDTH) / 2));
	const padding = " ".repeat(left);
	return LOGO.map((line) => `${padding}${theme.fg("accent", line)}`);
}

class LogoComponent implements Component {
	private readonly theme: Theme;
	private readonly rows: number;

	constructor(theme: Theme, rows: number) {
		this.theme = theme;
		this.rows = rows;
	}

	invalidate(): void {}

	render(width: number): string[] {
		if (width <= 0) return [];
		if (this.rows < 34 || width < LOGO_WIDTH) {
			return [this.theme.fg("accent", this.theme.bold("CHALICE"))];
		}
		return renderLogo(this.theme, width);
	}
}

/** Guided setup screen with explicit skip actions and a confirmed exit. */
export class OnboardingComponent extends Container implements Focusable {
	private view: View;
	private selectedIndex = 0;
	private readonly theme: Theme;
	private readonly keybindings: KeybindingsManager;
	private readonly options: OnboardingOptions;
	private readonly done: (result: OnboardingResult) => void;
	private readonly nameInput: Input;
	private readonly terminalRows: number;

	// Focusable implementation - propagate to the name input for IME cursor positioning.
	get focused(): boolean {
		return this.nameInput.focused;
	}
	set focused(focused: boolean) {
		this.nameInput.focused = focused;
	}

	constructor(
		tui: TUI,
		theme: Theme,
		keybindings: KeybindingsManager,
		options: OnboardingOptions,
		done: (result: OnboardingResult) => void,
	) {
		super();
		this.theme = theme;
		this.keybindings = keybindings;
		this.options = options;
		this.done = done;
		this.terminalRows = tui.terminal.rows;
		this.view = options.startCompleted ? "complete" : "main";
		this.nameInput = new Input({ placeholder: "Your name" });
		this.nameInput.setValue(options.username ?? "");
		this.update();
	}

	private get actions(): Array<{ label: string; action: OnboardingStepAction }> {
		const actions: Array<{ label: string; action: OnboardingStepAction }> = [];
		for (const step of STEPS) {
			if (this.options.statuses[step.id] === "confirmation") {
				actions.push({ label: `Confirm ${step.label.toLowerCase()} setup`, action: `confirm:${step.id}` });
			}
			actions.push({ label: `Configure ${step.label.toLowerCase()}`, action: `configure:${step.id}` });
			actions.push({ label: `Skip ${step.label.toLowerCase()} for now`, action: `skip:${step.id}` });
		}
		return actions;
	}

	private get allStepsHandled(): boolean {
		return STEPS.every((step) => ["configured", "skipped"].includes(this.options.statuses[step.id]));
	}

	private update(): void {
		this.clear();
		if (this.view === "exit") {
			this.renderExitConfirmation();
			return;
		}
		if (this.view === "appearance") {
			this.renderAppearancePrompt();
			return;
		}
		if (this.view === "complete") {
			this.renderCompletionSummary();
			return;
		}
		if (this.view === "name") {
			this.renderNamePicker();
			return;
		}
		this.renderMain();
	}

	private renderMain(): void {
		this.addChild(new LogoComponent(this.theme, this.terminalRows));
		this.addChild(new Spacer(1));
		this.addChild(new Text(this.theme.fg("accent", this.theme.bold("Welcome to Chalice!! (Seriously)")), 1, 0));
		this.addChild(
			new Text(
				this.theme.fg(
					"text",
					"Choose provider setup actions below. Every step is optional and you can return later with /onboarding.",
				),
				1,
				0,
			),
		);

		const completed = STEPS.filter((step) =>
			["configured", "skipped"].includes(this.options.statuses[step.id]),
		).length;
		this.addChild(
			new Text(this.theme.fg("muted", `Progress: ${completed}/${STEPS.length} steps handled`), 1, 0),
		);
		for (const [index, step] of STEPS.entries()) {
			const status = this.options.statuses[step.id];
			const statusText =
				status === "configured"
					? this.theme.fg("success", "Configured")
					: status === "skipped"
						? this.theme.fg("muted", "Skipped")
						: status === "confirmation"
							? this.theme.fg("warning", "Confirm setup")
							: this.theme.fg("warning", "Not set up");
			this.addChild(
				new Text(
					`${this.theme.fg("accent", `Step ${index + 1}/3 - ${step.heading}:`)} ${statusText}`,
					1,
					0,
				),
			);
			this.addChild(new Text(this.theme.fg("muted", `   ${step.description}`), 1, 0));
		}

		this.addChild(new Spacer(1));
		const actions = this.actions;
		const maxIndex = actions.length - 1 + (this.allStepsHandled ? 1 : 0);
		this.selectedIndex = Math.min(this.selectedIndex, maxIndex);
		for (const [index, action] of actions.entries()) {
			this.addOption(action.label, index);
		}
		if (this.allStepsHandled) {
			this.addChild(new Spacer(1));
			this.addOption("Finish setup", actions.length);
		}

		this.addChild(new Spacer(1));
		this.addChild(
			new Text(
				`${keyHint(this.theme, this.keybindings, "tui.select.up", "navigate")}  ${keyHint(
					this.theme,
					this.keybindings,
					"tui.select.confirm",
					"select",
				)}  ${keyHint(this.theme, this.keybindings, "tui.select.cancel", "exit")}`,
				1,
				0,
			),
		);
	}

	private renderCompletionSummary(): void {
		this.addChild(new Text(this.theme.fg("success", this.theme.bold("Onboarding complete")), 1, 0));
		this.addChild(new Text(this.theme.fg("text", "Setup summary:"), 1, 0));
		for (const step of STEPS) {
			const status = this.options.statuses[step.id];
			const statusText =
				status === "configured" ? this.theme.fg("success", "Configured") : this.theme.fg("muted", "Skipped");
			this.addChild(new Text(`  ${step.label}: ${statusText}`, 1, 0));
		}
		this.addChild(new Spacer(1));
		this.addChild(
			new Text(
				this.theme.fg(
					"text",
					"Next: use /help to explore commands, /model to change models, or /onboarding to run setup again.",
				),
				1,
				0,
			),
		);
		this.addChild(new Spacer(1));
		this.addChild(
			new Text(
				`${keyHint(this.theme, this.keybindings, "tui.select.confirm", "continue")}  ${keyHint(
					this.theme,
					this.keybindings,
					"tui.select.cancel",
					"continue",
				)}`,
				1,
				0,
			),
		);
	}

	private renderNamePicker(): void {
		this.addChild(new Text(this.theme.fg("accent", this.theme.bold("Last step - what's your name?")), 1, 0));
		this.addChild(
			new Text(
				this.theme.fg(
					"muted",
					"The model uses your name to know how to address you. Submit an empty name to skip; you can change it later with /changename.",
				),
				1,
				0,
			),
		);
		this.addChild(new Spacer(1));
		this.addChild(this.nameInput);
		this.addChild(new Spacer(1));
		this.addChild(
			new Text(
				`${keyHint(this.theme, this.keybindings, "tui.select.confirm", "save")}  ${keyHint(
					this.theme,
					this.keybindings,
					"tui.select.cancel",
					"skip",
				)}`,
				1,
				0,
			),
		);
	}

	private renderAppearancePrompt(): void {
		this.addChild(
			new Text(this.theme.fg("accent", this.theme.bold("Do you want to customise Chalice's appearance?")), 1, 0),
		);
		this.addChild(
			new Text(
				this.theme.fg(
					"text",
					"Pick a theme now. Status line layout and other appearance options will move here as they are ported.",
				),
				1,
				0,
			),
		);
		this.addChild(new Spacer(1));
		this.addOption("Choose a theme", 0);
		this.addOption("Keep the current appearance", 1);
		this.addChild(new Spacer(1));
		this.addChild(
			new Text(
				`${keyHint(this.theme, this.keybindings, "tui.select.up", "navigate")}  ${keyHint(
					this.theme,
					this.keybindings,
					"tui.select.confirm",
					"select",
				)}  ${keyHint(this.theme, this.keybindings, "tui.select.cancel", "skip")}`,
				1,
				0,
			),
		);
	}

	private renderExitConfirmation(): void {
		this.addChild(new Text(this.theme.fg("warning", this.theme.bold("Leave onboarding?")), 1, 0));
		this.addChild(
			new Text(
				this.theme.fg(
					"text",
					"Leaving now keeps any settings already saved. Provider setups you started are not undone.",
				),
				1,
				0,
			),
		);
		this.addChild(new Spacer(1));
		this.addOption("Continue setup", 0);
		this.addOption("Exit onboarding", 1);
		this.addChild(new Spacer(1));
		this.addChild(
			new Text(
				`${keyHint(this.theme, this.keybindings, "tui.select.up", "navigate")}  ${keyHint(
					this.theme,
					this.keybindings,
					"tui.select.confirm",
					"select",
				)}  ${keyHint(this.theme, this.keybindings, "tui.select.cancel", "continue setup")}`,
				1,
				0,
			),
		);
	}

	private addOption(label: string, index: number): void {
		const selected = this.selectedIndex === index;
		const prefix = selected ? this.theme.fg("accent", "→ ") : "  ";
		const text = selected ? this.theme.fg("accent", label) : this.theme.fg("text", label);
		this.addChild(new Text(`${prefix}${text}`, 1, 0));
	}

	private moveSelection(delta: number): void {
		const count = this.view === "main" ? this.actions.length + (this.allStepsHandled ? 1 : 0) : 2;
		this.selectedIndex = Math.max(0, Math.min(count - 1, this.selectedIndex + delta));
		this.update();
	}

	private finishNamePicker(): void {
		const name = this.nameInput.getValue().trim() || undefined;
		if (name !== this.options.username) this.options.onUsernameChange(name);
		this.view = "appearance";
		this.selectedIndex = 0;
		this.update();
	}

	private showCompletionSummary(): void {
		this.view = "complete";
		this.selectedIndex = 0;
		this.update();
	}

	handleInput(keyData: string): void {
		const kb = this.keybindings;
		if (this.view === "complete") {
			if (kb.matches(keyData, "tui.select.confirm") || kb.matches(keyData, "tui.select.cancel") || keyData === "\n") {
				this.done({ type: "done" });
			}
			return;
		}
		if (this.view === "appearance") {
			if (kb.matches(keyData, "tui.select.up")) {
				this.moveSelection(-1);
			} else if (kb.matches(keyData, "tui.select.down")) {
				this.moveSelection(1);
			} else if (kb.matches(keyData, "tui.select.cancel")) {
				this.showCompletionSummary();
			} else if (kb.matches(keyData, "tui.select.confirm") || keyData === "\n") {
				if (this.selectedIndex === 0) this.done({ type: "customize-appearance" });
				else this.showCompletionSummary();
			}
			return;
		}
		if (this.view === "name") {
			if (kb.matches(keyData, "tui.select.confirm") || keyData === "\n") {
				this.finishNamePicker();
			} else if (kb.matches(keyData, "tui.select.cancel")) {
				this.view = "appearance";
				this.selectedIndex = 0;
				this.update();
			} else {
				this.nameInput.handleInput(keyData);
			}
			return;
		}
		if (this.view === "exit") {
			if (kb.matches(keyData, "tui.select.up")) {
				this.moveSelection(-1);
			} else if (kb.matches(keyData, "tui.select.down")) {
				this.moveSelection(1);
			} else if (kb.matches(keyData, "tui.select.cancel")) {
				this.view = "main";
				this.selectedIndex = 0;
				this.update();
			} else if (kb.matches(keyData, "tui.select.confirm") || keyData === "\n") {
				if (this.selectedIndex === 1) this.done({ type: "exit" });
				else {
					this.view = "main";
					this.selectedIndex = 0;
					this.update();
				}
			}
			return;
		}

		if (kb.matches(keyData, "tui.select.up")) {
			this.moveSelection(-1);
		} else if (kb.matches(keyData, "tui.select.down")) {
			this.moveSelection(1);
		} else if (kb.matches(keyData, "tui.select.cancel")) {
			this.view = "exit";
			this.selectedIndex = 0;
			this.update();
		} else if (kb.matches(keyData, "tui.select.confirm") || keyData === "\n") {
			const finishIndex = this.actions.length;
			if (this.allStepsHandled && this.selectedIndex === finishIndex) {
				if (this.options.usernameEnabled) {
					this.view = "name";
					this.selectedIndex = 0;
					this.update();
				} else {
					this.view = "appearance";
					this.selectedIndex = 0;
					this.update();
				}
				return;
			}
			const action = this.actions[this.selectedIndex]?.action;
			if (action) this.done({ type: "action", action });
		}
	}
}
