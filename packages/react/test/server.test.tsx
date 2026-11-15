// @vitest-environment node
// A server render has no DOM. The adapter must render what it can (the
// container the component will be placed in) instead of throwing, so a host app
// that server-renders a page with kit components starts instead of crashing.
// This is not SSR: the component's own markup needs a DOM, so it appears on the
// client's first render. See the adapter's header for why.

import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

describe("server rendering", () => {
  it("renders the container instead of throwing", async () => {
    const { Button } = await import("../src/button");
    const markup = renderToString(createElement(Button, { label: "Save" }));
    expect(markup).toContain("<div");
    expect(markup).not.toContain("Save");
  });

  it("renders a component that takes content, still without touching the DOM", async () => {
    const { Dialog } = await import("../src/dialog");
    const markup = renderToString(
      createElement(Dialog, { label: "Settings" }, "Saved on this device."),
    );
    expect(markup).toContain("<div");
  });
});
