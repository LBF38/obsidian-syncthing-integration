import { marked } from "marked";
import { sanitizeHTMLToDom } from "obsidian";

/**
 * Converts Markdown to HTML and sanitizes the rendered markup before it is
 * injected with Svelte's `{@html}` directive.
 */
export function markdownToSanitizedHtml(content: string): string {
	const container = document.createElement("div");
	container.appendChild(sanitizeHTMLToDom(marked(content) as string));
	return container.innerHTML;
}
