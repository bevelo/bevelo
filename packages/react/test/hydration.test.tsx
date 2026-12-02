// The half of a server render that actually runs: the server sent the component's
// markup, React hydrates it, and then the live instance takes the container over.
//
// A hydration mismatch would be worse than no SSR: React 19 throws away the server
// markup when it disagrees with the client render, which both loses the SSR win and
// prints an error. So this file asserts the console stays quiet, not just that the
// button exists.

import { act, createElement } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

/** Every console.error React emits while the callback runs. */
async function consoleErrors(run: () => Promise<void> | void): Promise<string[]> {
  const messages: string[] = [];
  const spy = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    messages.push(args.map((arg) => String(arg)).join(" "));
  });
  try {
    await run();
  } finally {
    spy.mockRestore();
  }
  return messages;
}

describe("hydration", () => {
  it("hydrates the server's markup and hands the element to the live instance", async () => {
    const { Button } = await import("../src/button");
    const onPress = vi.fn();
    const markup = renderToString(createElement(Button, { label: "Save", onPress }));
    // The response really contains the component, not an empty container.
    expect(markup).toContain("<button");

    const container = document.createElement("div");
    container.innerHTML = markup;
    document.body.append(container);
    const serverButton = container.querySelector("button");
    expect(serverButton?.textContent).toBe("Save");

    let root: ReturnType<typeof hydrateRoot> | undefined;
    const errors = await consoleErrors(async () => {
      await act(async () => {
        root = hydrateRoot(container, createElement(Button, { label: "Save", onPress }));
      });
    });
    expect(errors).toEqual([]);

    // The live instance owns the element now: hydration is not a second copy.
    expect(container.querySelectorAll("button")).toHaveLength(1);
    act(() => {
      container.querySelector("button")!.click();
    });
    expect(onPress).toHaveBeenCalledTimes(1);

    await act(async () => root?.unmount());
  });

  it("hydrates a component that owns ids when the host passes them", async () => {
    const { Dialog } = await import("../src/dialog-surface");
    const tree = createElement(
      Dialog,
      { id: "signin", label: "Sign in", description: "Use your account.", defaultOpen: true },
      "Body",
    );
    const markup = renderToString(tree);

    const container = document.createElement("div");
    container.innerHTML = markup;
    document.body.append(container);

    let root: ReturnType<typeof hydrateRoot> | undefined;
    const errors = await consoleErrors(async () => {
      await act(async () => {
        root = hydrateRoot(container, tree);
      });
    });
    // Same props, same ids: the two passes agree, so React keeps the server markup.
    expect(errors).toEqual([]);

    const panel = document.querySelector('[role="dialog"]');
    expect(panel?.getAttribute("aria-label")).toBe("Sign in");
    expect(panel?.textContent).toContain("Body");

    await act(async () => root?.unmount());
  });

  it("hydrates React content into the content slot after the client render", async () => {
    const { Button } = await import("../src/button");
    const { Icon } = await import("../src/icon");
    const tree = createElement(Button, { label: "Download" }, createElement(Icon, { name: "download" }));
    // A slot is a portal, which React cannot server-render: the response has the
    // button and its own label, and the host's node arrives on the client.
    const markup = renderToString(tree);
    expect(markup).toContain("<button");

    const container = document.createElement("div");
    container.innerHTML = markup;
    document.body.append(container);

    let root: ReturnType<typeof hydrateRoot> | undefined;
    const errors = await consoleErrors(async () => {
      await act(async () => {
        root = hydrateRoot(container, tree);
      });
    });
    expect(errors).toEqual([]);

    const button = container.querySelector("button");
    expect(button).not.toBeNull();
    expect(button?.querySelector('[data-slot="content"] [data-icon="download"]')).not.toBeNull();

    await act(async () => root?.unmount());
  });
});
