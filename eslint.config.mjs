import js from "@eslint/js";
import tsPlugin from "@typescript-eslint/eslint-plugin";
import tsParser from "@typescript-eslint/parser";
import sveltePlugin from "eslint-plugin-svelte";
import svelteParser from "svelte-eslint-parser";
import globals from "globals";

export default [
	{
		ignores: ["node_modules/", "main.js", "styles.js", "build/", "coverage/", ".obsidian-cache/"],
	},
	js.configs.recommended,
	...tsPlugin.configs["flat/recommended"],
	...sveltePlugin.configs["flat/recommended"],
	{
		languageOptions: {
			globals: {
				...globals.browser,
				...globals.node,
			},
		},
	},
	{
		files: ["**/*.ts", "**/*.svelte"],
		languageOptions: {
			parserOptions: {
				project: "./tsconfig.json",
				extraFileExtensions: [".svelte"],
			},
		},
	},
	{
		files: ["**/*.svelte"],
		languageOptions: {
			parser: svelteParser,
			parserOptions: {
				parser: tsParser,
			},
		},
	},
	{
		files: ["src/components/obsidian_lucide_icon.svelte"],
		rules: {
			"svelte/no-dom-manipulating": "off",
		},
	},
	{
		rules: {
			"svelte/require-each-key": "off",
			"no-unused-vars": "off",
			"@typescript-eslint/no-unused-vars": [
				"error",
				{
					args: "none",
				},
			],
			"@typescript-eslint/ban-ts-comment": "off",
			"no-prototype-builtins": "off",
			"@typescript-eslint/no-empty-function": "off",
			"@typescript-eslint/consistent-type-imports": [
				"error",
				{
					fixStyle: "inline-type-imports",
				},
			],
		},
	},
];
