// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { markdownToSanitizedHtml } from "./markdown";

describe("markdownToSanitizedHtml", () => {
	it("renders Markdown and keeps safe HTML elements", () => {
		const html = markdownToSanitizedHtml("## Heading\n\n**bold** text");

		expect(html).toContain("<h2>Heading</h2>");
		expect(html).toContain("<strong>bold</strong>");
		expect(html).toContain("text");
	});

	it("strips scripts and event handlers from Markdown HTML", () => {
		const container = document.createElement("div");
		container.innerHTML = markdownToSanitizedHtml(
			'Hello <img src="x" onerror="window.pwned=1"><script>window.pwned=2</script>',
		);

		expect(container.textContent).toContain("Hello");
		expect(container.querySelector("script")).toBeNull();
		expect(container.querySelector("img")?.getAttribute("onerror")).toBeNull();
		expect(container.innerHTML).not.toContain("onerror");
	});

	it("removes javascript URLs from Markdown links", () => {
		const html = markdownToSanitizedHtml("[click](javascript:alert(1))");

		expect(html).toContain("click");
		expect(html).not.toContain("javascript:");
	});
});
