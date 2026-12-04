import {
	ExtensionInputComponent,
	getSettingsListTheme,
	type ExtensionAPI,
	type ExtensionCommandContext,
	type ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { SettingsList, type SettingItem } from "@earendil-works/pi-tui";
import {
	type ChaliceSettingItem,
	type ChaliceSettingsSection,
	type ChaliceStringSetting,
	collectChaliceSettingsSections,
	readChaliceSetting,
	updateChaliceSetting,
} from "../Shared/settings.ts";

/** Current display value for one settings item. */
function displayValue(ctx: ExtensionContext, item: ChaliceSettingItem): string {
	const raw = readChaliceSetting(ctx, item.key);
	if (item.type === "boolean") {
		const value = typeof raw === "boolean" ? raw : item.defaultValue;
		return value ? "on" : "off";
	}
	if (item.type === "enum") {
		const value = typeof raw === "string" ? raw : item.defaultValue;
		const option =
			item.options.find((entry) => entry.value === value) ??
			item.options.find((entry) => entry.value === item.defaultValue);
		return option?.label ?? item.defaultValue;
	}
	return typeof raw === "string" ? raw : (item.defaultValue ?? "");
}

/** Convert the SettingsList display value back into the stored value. */
function storedValue(item: ChaliceSettingItem, display: string): unknown {
	if (item.type === "boolean") return display === "on";
	if (item.type === "enum") {
		const option = item.options.find((entry) => entry.label === display);
		return option?.value ?? item.defaultValue;
	}
	return display.trim() === "" ? undefined : display;
}

function settingItem(ctx: ExtensionContext, item: ChaliceSettingItem): SettingItem {
	const currentValue = displayValue(ctx, item);
	if (item.type === "boolean") {
		return {
			id: item.id,
			label: item.label,
			description: item.description,
			currentValue,
			values: ["on", "off"],
		};
	}
	if (item.type === "enum") {
		return {
			id: item.id,
			label: item.label,
			description: item.description,
			currentValue,
			values: item.options.map((option) => option.label),
		};
	}
	const stringItem: ChaliceStringSetting = item;
	return {
		id: stringItem.id,
		label: stringItem.label,
		description: stringItem.description,
		currentValue,
		submenu: (value, done) =>
			new ExtensionInputComponent(
				stringItem.label,
				stringItem.placeholder,
				(next) => done(next),
				() => done(),
				{ initialValue: value, description: stringItem.description },
			),
	};
}

function sectionList(
	section: ChaliceSettingsSection,
	ctx: ExtensionContext,
	pi: ExtensionAPI,
	close: () => void,
): SettingsList {
	const items = section.items.map((item) => settingItem(ctx, item));
	const list = new SettingsList(
		items,
		Math.min(items.length, 12),
		getSettingsListTheme(),
		(id, display) => {
			const item = section.items.find((entry) => entry.id === id);
			if (!item) return;
			try {
				updateChaliceSetting(pi, item.key, storedValue(item, display));
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				ctx.ui.notify(`Failed to save ${item.label}: ${message}`, "error");
				list.updateValue(item.id, displayValue(ctx, item));
			}
		},
		() => close(),
		{ enableSearch: true },
	);
	return list;
}

export default function chaliceSettings(pi: ExtensionAPI): void {
	pi.registerCommand("chalice", {
		description: "Open Chalice settings",
		handler: async (_args: string, ctx: ExtensionCommandContext) => {
			if (ctx.mode !== "tui") {
				ctx.ui.notify("Chalice settings need the interactive TUI.", "warning");
				return;
			}

			const sections = collectChaliceSettingsSections(pi);
			if (sections.length === 0) {
				ctx.ui.notify("No Chalice settings are registered.", "warning");
				return;
			}

			await ctx.ui.custom<void>((_tui, _theme, _keybindings, done) => {
				const items: SettingItem[] = sections.map((section) => ({
					id: `section:${section.id}`,
					label: section.title,
					description: section.description,
					currentValue: `${section.items.length} settings`,
					submenu: (_currentValue, close) => sectionList(section, ctx, pi, close),
				}));
				return new SettingsList(
					items,
					Math.min(items.length, 12),
					getSettingsListTheme(),
					() => undefined,
					() => done(),
					{ enableSearch: true },
				);
			});
		},
	});
}
