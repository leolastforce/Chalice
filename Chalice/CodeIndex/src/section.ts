import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	type ChaliceCustomSetting,
	type ChaliceSettingsSection,
	registerChaliceSettingsSection,
} from "@leolastforce/chalice-shared";
import { INDEX_AFFECTING_KEYS, PROVIDER_PRESETS, readGlobalConfigSync, saveGlobalConfig } from "./config.ts";
import type { GlobalConfig, ProviderId } from "./types.ts";

type NumericKey =
	| "batchSize"
	| "requestConcurrency"
	| "chunkLines"
	| "chunkOverlap"
	| "chunkOverlapChars"
	| "largeRepoConfirmChunks"
	| "annIndexThreshold"
	| "maxChunkChars"
	| "maxFileBytes"
	| "maxTopK"
	| "scoreThreshold"
	| "watcherDebounceMs";

type TextKey = "baseUrl" | "model" | "apiKeyEnv";

interface NumericField {
	key: NumericKey;
	label: string;
	min: number;
	max?: number;
	integer: boolean;
}

// Everything the old `/index config` wizard exposed, so `/chalicesettings` is at parity with it.
const NUMERIC_FIELDS: readonly NumericField[] = [
	{ key: "maxTopK", label: "Max top-K (search)", min: 1, max: 256, integer: true },
	{ key: "scoreThreshold", label: "Score threshold (0=off)", min: 0, max: 1, integer: false },
	{ key: "chunkOverlapChars", label: "Chunk overlap chars (0=off)", min: 0, max: 4000, integer: true },
	{ key: "maxChunkChars", label: "Max chunk chars", min: 200, max: 60_000, integer: true },
	{ key: "chunkLines", label: "Window size (lines)", min: 10, max: 2000, integer: true },
	{ key: "chunkOverlap", label: "Window overlap (lines)", min: 0, max: 500, integer: true },
	{ key: "requestConcurrency", label: "Request concurrency", min: 1, max: 16, integer: true },
	{ key: "batchSize", label: "Embed batch size", min: 1, max: 256, integer: true },
	{ key: "watcherDebounceMs", label: "Watcher debounce (ms)", min: 0, max: 60_000, integer: true },
	{ key: "largeRepoConfirmChunks", label: "Large-repo confirm (chunks)", min: 0, integer: true },
	{ key: "annIndexThreshold", label: "ANN index threshold", min: 0, integer: true },
	{ key: "maxFileBytes", label: "Max file bytes", min: 1024, integer: true },
];

const PROVIDER_IDS = Object.keys(PROVIDER_PRESETS) as ProviderId[];

/** Merge a patch over the current file so unrelated keys survive, the same way the wizard saved. */
async function save(patch: Partial<GlobalConfig>): Promise<void> {
	await saveGlobalConfig({ ...readGlobalConfigSync(), ...patch });
}

function numberSetting(field: NumericField): ChaliceCustomSetting {
	return {
		id: field.key,
		type: "custom",
		label: field.label,
		edit: "input",
		get: () => String(readGlobalConfigSync()[field.key]),
		set: async (ctx, _pi, display) => {
			const trimmed = display.trim();
			const value = Number(trimmed);
			// Number() rather than parseInt: it rejects trailing garbage like "12abc".
			if (
				trimmed === "" ||
				!Number.isFinite(value) ||
				(field.integer && !Number.isInteger(value)) ||
				value < field.min ||
				(field.max !== undefined && value > field.max)
			) {
				return `need ${field.integer ? "an integer" : "a number"} in [${field.min}, ${field.max ?? "∞"}]`;
			}
			await save({ [field.key]: value } as Partial<GlobalConfig>);
			// Same source of truth as manifestCompatible, so the prompt and the stale check cannot drift.
			if ((INDEX_AFFECTING_KEYS as readonly string[]).includes(field.key)) {
				ctx.ui.notify(`${field.label} changes stored vectors — run /index reindex to apply.`, "info");
			}
			return undefined;
		},
	};
}

function textSetting(key: TextKey, label: string, description: string, placeholder: string): ChaliceCustomSetting {
	return {
		id: key,
		type: "custom",
		label,
		description,
		edit: "input",
		placeholder,
		get: () => readGlobalConfigSync()[key] ?? "",
		set: async (_ctx, _pi, display) => {
			await save({ [key]: display.trim() || undefined } as Partial<GlobalConfig>);
			return undefined;
		},
	};
}

const providerSetting: ChaliceCustomSetting = {
	id: "provider",
	type: "custom",
	label: "Provider",
	description: "Embedding provider. Changing it clears custom endpoint overrides.",
	edit: "select",
	values: PROVIDER_IDS,
	get: () => readGlobalConfigSync().provider,
	set: async (_ctx, _pi, display) => {
		const provider = PROVIDER_IDS.find((id) => id === display);
		if (!provider) return `unknown provider: ${display}`;
		await save({
			provider,
			baseUrl: undefined,
			model: undefined,
			apiKeyEnv: undefined,
			embeddingDim: undefined,
			pricePerMillionTokens: undefined,
		});
		return undefined;
	},
};

export const CODE_INDEX_SECTION: ChaliceSettingsSection = {
	id: "code-index",
	title: "Code index",
	description: "Semantic code search: embedding provider, chunking and search limits.",
	order: 60,
	items: [
		providerSetting,
		textSetting("model", "Model", "Blank uses the provider preset.", "provider default"),
		textSetting("baseUrl", "Base URL", "Blank uses the provider preset.", "provider default"),
		textSetting("apiKeyEnv", "API key env", "Environment variable holding the key. Blank uses the preset.", "VOYAGE_API_KEY"),
		...NUMERIC_FIELDS.map(numberSetting),
		{
			id: "excludeDirs",
			type: "custom",
			label: "Exclude dirs",
			description: "Comma-separated directory names skipped by the indexer.",
			edit: "input",
			get: () => readGlobalConfigSync().excludeDirs.join(","),
			set: async (_ctx, _pi, display) => {
				const dirs = display
					.split(",")
					.map((entry) => entry.trim())
					.filter(Boolean);
				if (dirs.length === 0) return "cannot be empty";
				await save({ excludeDirs: dirs });
				return undefined;
			},
		},
	],
};

export function registerCodeIndexSettings(pi: ExtensionAPI): void {
	registerChaliceSettingsSection(pi, CODE_INDEX_SECTION);
}
