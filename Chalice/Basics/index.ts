import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { unlink } from "node:fs/promises";
import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import {
	getUsername,
	isUsernameEnabled,
	readChaliceSettings,
	registerChaliceSettingsSection,
	type ChaliceSettingsSection,
	updateChaliceSettings,
} from "@leolastforce/chalice-shared";

const PROFILE_SECTION: ChaliceSettingsSection = {
	id: "profile",
	title: "Profile",
	description: "How the model addresses you.",
	order: 20,
	items: [
		{
			id: "username",
			type: "string",
			key: "username",
			label: "Your name",
			description: "The model uses your name to know how to address you.",
			defaultValue: "",
			placeholder: "Your name",
		},
		{
			id: "username-enabled",
			type: "boolean",
			key: "usernameEnabled",
			label: "Send name to model",
			description: "Include your name in the system prompt.",
			defaultValue: true,
		},
	],
};

/**
 * Chalice's fork-only builtin commands that stock Pi 1.7 no longer ships:
 * `/changename`, `/username`, and `/delete`. Also restores the username
 * section in the system prompt (the fork injected `Username: <name>`).
 */
export default function chaliceBasics(pi: ExtensionAPI) {
	registerChaliceSettingsSection(pi, PROFILE_SECTION);

	pi.registerCommand("changename", {
		description: "Set your name (how the model addresses you)",
		handler: async (args: string, ctx: ExtensionCommandContext) => {
			const name = args.trim();
			const settings = readChaliceSettings(ctx);
			if (!name) {
				const current = getUsername(settings);
				if (!current) {
					ctx.ui.notify("Usage: /changename <name>", "warning");
					return;
				}
				const note = isUsernameEnabled(settings)
					? "sent to the model"
					: "not sent to the model (enable with /username on)";
				ctx.ui.notify(`Your name is ${current} (${note})`, "info");
				return;
			}

			const wasEnabled = isUsernameEnabled(settings);
			updateChaliceSettings(pi, wasEnabled ? { username: name } : { username: name, usernameEnabled: true });
			ctx.ui.notify(
				wasEnabled ? `Name set to ${name}` : `Name set to ${name}. Username was disabled — re-enabled.`,
				"info",
			);
		},
	});

	pi.registerCommand("username", {
		description: "Enable or disable your name in model requests",
		handler: async (args: string, ctx: ExtensionCommandContext) => {
			const values = args.trim().toLowerCase();
			const settings = readChaliceSettings(ctx);
			const current = getUsername(settings);
			if (!values) {
				const state = isUsernameEnabled(settings) ? "on" : "off";
				ctx.ui.notify(
					`Username is ${state}${current ? ` (${current})` : ""}. Use /username on|off, or /changename <name>.`,
					"info",
				);
				return;
			}
			if (values !== "on" && values !== "off") {
				ctx.ui.notify("Usage: /username on|off", "warning");
				return;
			}
			updateChaliceSettings(pi, { usernameEnabled: values === "on" });
			ctx.ui.notify(`Username ${values === "on" ? "enabled" : "disabled"}.`, "info");
		},
	});

	pi.registerCommand("delete", {
		description: "Delete the current session and start a new one",
		handler: async (_args: string, ctx: ExtensionCommandContext) => {
			const sessionFile = ctx.sessionManager.getSessionFile();
			const result = await ctx.newSession({
				withSession: async (next) => {
					if (!sessionFile) {
						next.ui.notify("New session started (nothing to delete)", "info");
						return;
					}
					const deletion = await deleteSessionFile(sessionFile);
					if (deletion.ok) next.ui.notify("Session deleted; new session started", "info");
					else next.ui.notify(`New session started, but failed to delete the previous session: ${deletion.error ?? "unknown error"}`, "warning");
				},
			});
			if (result.cancelled) ctx.ui.notify("Session delete cancelled", "warning");
		},
	});

	// Restore the fork's `Username: <name>` system-prompt section.
	pi.on("before_agent_start", (event, ctx) => {
		const settings = readChaliceSettings(ctx);
		if (!isUsernameEnabled(settings)) return;
		const username = getUsername(settings);
		if (!username) return;
		event.systemPromptOptions.sections = { ...event.systemPromptOptions.sections, user: `Username: ${username}` };
	});
}

async function deleteSessionFile(sessionPath: string): Promise<{ ok: boolean; error?: string }> {
	// Prefer trash so a deleted session stays recoverable.
	const trashArgs = sessionPath.startsWith("-") ? ["--", sessionPath] : [sessionPath];
	const trashResult = spawnSync("trash", trashArgs, { encoding: "utf-8" });
	if (trashResult.status === 0 || !existsSync(sessionPath)) return { ok: true };

	try {
		await unlink(sessionPath);
		return { ok: true };
	} catch (error) {
		const unlinkError = error instanceof Error ? error.message : String(error);
		const trashError = trashResult.error?.message ?? trashResult.stderr?.trim().split("\n")[0];
		return { ok: false, error: trashError ? `${trashError} · ${unlinkError}` : unlinkError };
	}
}
