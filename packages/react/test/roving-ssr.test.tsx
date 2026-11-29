// @vitest-environment node
//
// A server render of the three roving wrappers, in a process with no DOM: the
// primitive is DOM-free, so the whole bar's markup is in the response, and the
// adapter's focus half (refs, layout effects) never runs.

import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

describe("roving wrappers on the server", () => {
  it("server-renders a menubar's row and buttons", { timeout: 20_000 }, async () => {
    const { Menubar } = await import("../src/menubar");
    const markup = renderToString(
      createElement(Menubar, {
        label: "Editor",
        items: [
          { value: "file", label: "File" },
          { value: "edit", label: "Edit", disabled: true },
        ],
        expanded: "file",
      }),
    );
    expect(markup).toContain('role="menubar"');
    expect(markup).toContain('aria-label="Editor"');
    expect(markup).toContain('data-count="2"');
    expect(markup).toContain('role="menuitem"');
    expect(markup).toContain('aria-expanded="true"');
    expect(markup).toContain('data-value="edit"');
    expect(markup).toContain('aria-disabled="true"');
    // One tab stop, decided without a DOM.
    expect(markup.match(/tabindex="0"/gu)).toHaveLength(1);
  });

  it("server-renders a toolbar's entries", { timeout: 20_000 }, async () => {
    const { Toolbar } = await import("../src/toolbar");
    const markup = renderToString(
      createElement(Toolbar, {
        label: "Formatting",
        orientation: "vertical",
        items: [
          { value: "bold", label: "Bold" },
          { kind: "separator", value: "gap" },
          { kind: "input", value: "query", label: "Search", text: "ab" },
        ],
      }),
    );
    expect(markup).toContain('role="toolbar"');
    expect(markup).toContain('aria-orientation="vertical"');
    expect(markup).toContain('data-count="2"');
    expect(markup).toContain('role="separator"');
    expect(markup).toContain('data-part="input"');
    expect(markup).toContain('value="ab"');
  });

  it("server-renders a pagination's mid-range", { timeout: 20_000 }, async () => {
    const { Pagination } = await import("../src/pagination");
    const markup = renderToString(
      createElement(Pagination, { page: 5, pageCount: 10, label: "Results" }),
    );
    expect(markup).toContain("<nav");
    expect(markup).toContain('aria-label="Results"');
    expect(markup).toContain('data-page-count="10"');
    expect(markup).toContain('aria-current="page"');
    expect(markup).toContain("data-ellipsis");
    expect(markup).toContain("Previous page");
    expect(markup).toContain("Last page");
  });
});
