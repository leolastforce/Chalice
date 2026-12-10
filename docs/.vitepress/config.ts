import { defineConfig } from "vitepress";
import sidebar from "./sidebar.generated.json";

const REPO = "https://github.com/leolastforce/Chalice";

export default defineConfig({
	// Project pages live under the repo name: https://leolastforce.github.io/Chalice/
	base: "/Chalice/",
	title: "Chalice",
	description: "An opinionated bundle of extensions for the Pi agent harness.",
	// Generated links are extensionless; GitHub Pages serves .html for them.
	cleanUrls: true,
	themeConfig: {
		nav: [
			{ text: "Install", link: "/guide/" },
			{ text: "Modules", link: "/modules/" },
			{ text: "GitHub", link: REPO },
		],
		sidebar,
		search: { provider: "local" },
		outline: { level: [2, 3] },
	},
});
