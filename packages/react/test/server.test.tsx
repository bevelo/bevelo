// @vitest-environment node
//
// A server render, in a process with no DOM at all: this is the environment a
// Next/Remix/Rails host has. The component's *initial* description is rendered as
// React elements (see describe.tsx), so the response contains the component's real
// markup rather than an empty container, and nothing in this file may touch
// `document`.

import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

describe("server rendering", () => {
  // The first test in this file pays the transform cost of the whole adapter on
  // a loaded machine, so it gets a budget of its own: this is a rendering
  // assertion, not a performance one.
  it("renders the component's own markup", { timeout: 20_000 }, async () => {
    const { Button } = await import("../src/button");
    const markup = renderToString(createElement(Button, { label: "Save" }));
    expect(markup).toContain("<button");
    expect(markup).toContain("Save");
    expect(markup).toContain('type="button"');
    expect(markup).toContain('data-state="idle"');
    // Nothing interactive was half-rendered: no listeners, no pending state.
    expect(markup).not.toContain("aria-busy");
  });

  it("server-renders a component whose root is portalled", { timeout: 20_000 }, async () => {
    const { Dialog } = await import("../src/dialog-surface");
    const markup = renderToString(
      createElement(Dialog, {
        id: "signin",
        label: "Sign in",
        description: "Use the account you already have.",
        defaultOpen: true,
      }),
    );
    expect(markup).toContain('role="dialog"');
    expect(markup).toContain('aria-label="Sign in"');
    expect(markup).toContain('aria-modal="true"');
    // The description is wired by id, and the id came from the host.
    expect(markup).toContain('aria-describedby="signin-description"');
    expect(markup).toContain('id="signin-description"');
    expect(markup).toContain("Use the account you already have.");
  });

  it("renders description children as elements, in their own namespace", async () => {
    const { Toggle } = await import("../src/toggle");
    const markup = renderToString(
      createElement(Toggle, {
        label: "Bold",
        icon: [{ tag: "svg", attrs: { viewBox: "0 0 16 16" }, children: [{ tag: "path", attrs: { d: "M0 0L8 8" } }] }],
      }),
    );
    // React picks the namespace from the tag, so the icon is real SVG in the
    // response — the same fix the DOM renderer got for `createElementNS`.
    expect(markup).toContain("<svg");
    expect(markup).toContain("<path");
  });

  it("escapes host text instead of parsing it", async () => {
    const { Button } = await import("../src/button");
    const markup = renderToString(
      createElement(Button, { label: '<img src=x onerror="alert(1)">' }),
    );
    expect(markup).not.toContain("<img");
    expect(markup).toContain("&lt;img");
  });

  it("renders a component whose view reads measured state", async () => {
    const { ScrollArea } = await import("../src/scroll-area");
    // No DOM, so nothing was ever measured: the initial description is the one a
    // browser would show before its first frame, which is what hydration needs.
    const markup = renderToString(
      createElement(ScrollArea, { id: "list", label: "Notes" }, "First note"),
    );
    expect(markup).toContain('id="list"');
    expect(markup).toContain("First note");
  });
});