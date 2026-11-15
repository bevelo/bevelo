// The half of a server render that actually runs: the server sent an empty
// container, the client builds the component into it.
//
// This is a real browser path (jsdom environment), unlike server.test.tsx, which
// runs with no DOM at all. If hydration throws, "safe to server render" is
// worthless, so it is asserted here rather than reasoned about.

import { act, createElement } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("hydration", () => {
  it("builds the component into the container the server sent", async () => {
    const { Button } = await import("../src/button");
    const markup = renderToString(createElement(Button, { label: "Save" }));

    const container = document.createElement("div");
    container.innerHTML = markup;
    document.body.append(container);
    expect(container.querySelector("button")).toBeNull();

    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => {
      root = hydrateRoot(container, createElement(Button, { label: "Save" }));
    });

    expect(container.querySelectorAll("button")).toHaveLength(1);
    expect(container.querySelector("button")?.textContent).toBe("Save");

    await act(async () => root?.unmount());
    container.remove();
  });

  it("hydrates React content that goes into a content slot", async () => {
    const { Button } = await import("../src/button");
    const { Icon } = await import("../src/icon");
    const tree = createElement(Button, { label: "Download" }, createElement(Icon, { name: "download" }));
    // Server markup for a slot is the container: React children are portalled on
    // the client, so none of them are in the response.
    const markup = renderToString(tree);

    const container = document.createElement("div");
    container.innerHTML = markup;
    document.body.append(container);

    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => {
      root = hydrateRoot(container, tree);
    });

    const button = container.querySelector("button");
    expect(button).not.toBeNull();
    // The host's node landed in the slot the component rendered for it.
    expect(button?.querySelector('[data-slot="content"] [data-icon="download"]')).not.toBeNull();

    await act(async () => root?.unmount());
    container.remove();
  });
});

// A component whose root is portalled (dialog, drawer, menu) is not asserted here:
// running renderToString in a DOM environment makes the *server* pass create a real
// instance, and its portalled panel is appended to the layer root with nothing to
// dispose it. A real server has no DOM, so it creates no instance and leaks
// nothing — the artifact belongs to the test environment, not to the adapter.
