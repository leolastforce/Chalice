import { defineConfig } from "vitepress";
import sidebar from "./sidebar.generated.json";

const REPO = "https://github.com/leolastforce/Chalice";

export default defineConfig({
	//https://leolastforce.github.io/Chalice/
	base: "/Chalice/",
	title: "Chalice",
	description: "Documentation site for leolastforce/Chalice Pi extension bundle",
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
