import {
	ExtensionInputComponent,
	getSettingsListTheme,
	type ExtensionAPI,
	type ExtensionCommandContext,
	type ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { SettingsList, type SettingItem } from "@earendil-works/pi-tui";
import {
	type ChaliceCustomSetting,
	type ChaliceSettingItem,
	type ChaliceSettingsSection,
	type ChaliceStringSetting,
	collectChaliceSettingsSections,
	readChaliceSetting,
	updateChaliceSetting,
} from "@leolastforce/chalice-shared";

/** Current display value for one settings item. */
function displayValue(ctx: ExtensionContext, item: ChaliceSettingItem): string {
	if (item.type === "custom") return item.get(ctx);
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
	if (item.type === "custom") {
		const current = item.get(ctx);
		if (item.edit === "select") {
			return {
				id: item.id,
				label: item.label,
				description: item.description,
				currentValue: current,
				values: [...(item.values ?? [])],
			};
		}
		return {
			id: item.id,
			label: item.label,
			description: item.description,
			currentValue: current,
			submenu: (value, done) =>
				new ExtensionInputComponent(
					item.label,
					item.placeholder,
					(next) => done(next),
					() => done(),
					{ initialValue: value, description: item.description },
				),
		};
	}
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

/** Run a custom setting's writer and report a rejection without throwing into the UI loop. */
function applyCustomSetting(
	ctx: ExtensionContext,
	pi: ExtensionAPI,
	item: ChaliceCustomSetting,
	display: string,
	reset: () => void,
): void {
	const fail = (message: string): void => {
		ctx.ui.notify(`Failed to save ${item.label}: ${message}`, "error");
		reset();
	};
	try {
		const result = item.set(ctx, pi, display);
		if (result instanceof Promise) {
			void result
				.then((message) => {
					if (message) fail(message);
				})
				.catch((error: unknown) => fail(error instanceof Error ? error.message : String(error)));
			return;
		}
		if (result) fail(result);
	} catch (error) {
		fail(error instanceof Error ? error.message : String(error));
	}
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
			if (item.type === "custom") {
				applyCustomSetting(ctx, pi, item, display, () => list.updateValue(item.id, item.get(ctx)));
				return;
			}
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
	pi.registerCommand("chalicesettings", {
		description: "TUI Settings manager for chalice extensions",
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
