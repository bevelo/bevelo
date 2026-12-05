// The React collapsible, on the headless primitive: the trigger/panel pair, the
// open model, the controlled value, the disabled guard, the description channel
// and the composition surface.

import { act, createElement } from "react";
import type { ReactElement } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../src/collapsible";
import { CollapsibleRootPart, CollapsibleSurfacePart } from "../src/collapsible-parts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: ReturnType<typeof createRoot> | undefined;

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.innerHTML = "";
});

function render(node: ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

function rerender(node: ReactElement): void {
  act(() => {
    root?.render(node);
  });
}

const rootElement = (host: ParentNode): HTMLElement => {
  const element = host.querySelector<HTMLElement>('[data-slot="collapsible"]');
  if (element === null) {
    throw new Error("expected the collapsible's root");
  }
  return element;
};
const triggerOf = (host: ParentNode): HTMLButtonElement => {
  const element = host.querySelector<HTMLButtonElement>('[data-slot="collapsible-trigger"]');
  if (element === null) {
    throw new Error("expected the collapsible's trigger");
  }
  return element;
};
const panelOf = (host: ParentNode): HTMLElement | null =>
  host.querySelector<HTMLElement>('[data-part="panel"]');

const press = (element: Element, key: string): boolean => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  act(() => {
    element.dispatchEvent(event);
  });
  return event.defaultPrevented;
};

describe("Collapsible", () => {
  it("renders one root and a closed trigger with no panel in the DOM", () => {
    const host = render(createElement(Collapsible, { id: "more", label: "More" }));
    // The component's own root, not an adapter container around it.
    expect(host.children.length).toBe(1);
    const rootElement_ = rootElement(host);
    expect(rootElement_.tagName).toBe("DIV");
    expect(rootElement_.getAttribute("data-part")).toBe("collapsible");
    expect(rootElement_.getAttribute("data-state")).toBe("closed");

    const trigger = triggerOf(host);
    expect(trigger.tagName).toBe("BUTTON");
    expect(trigger.getAttribute("type")).toBe("button");
    expect(trigger.id).toBe("more-trigger");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.hasAttribute("aria-controls")).toBe(false);
    expect(trigger.textContent).toBe("More");
    expect(panelOf(host)).toBeNull();
  });

  it("renders the panel, its region role and the aria-controls link once open", () => {
    const host = render(createElement(Collapsible, { id: "more", label: "More", defaultOpen: true }));
    expect(triggerOf(host).getAttribute("aria-expanded")).toBe("true");
    expect(triggerOf(host).getAttribute("aria-controls")).toBe("more-panel");
    const panel = panelOf(host);
    expect(panel?.id).toBe("more-panel");
    expect(panel?.getAttribute("role")).toBe("region");
    expect(panel?.getAttribute("aria-labelledby")).toBe("more-trigger");
    expect(rootElement(host).getAttribute("data-state")).toBe("open");
  });

  it("toggles on click and reports each value once", async () => {
    const onOpenChange = vi.fn();
    const host = render(createElement(Collapsible, { label: "More", onOpenChange }));
    act(() => {
      triggerOf(host).click();
    });
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(true, expect.objectContaining({ reason: "trigger-press" }));
    expect(triggerOf(host).getAttribute("aria-expanded")).toBe("true");
    expect(panelOf(host)).not.toBeNull();

    act(() => {
      triggerOf(host).click();
    });
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "trigger-press" }));
    expect(onOpenChange).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => expect(panelOf(host)).toBeNull());
  });

  it("toggles on Enter and Space and claims the key from the button", () => {
    const host = render(createElement(Collapsible, { label: "More" }));
    expect(press(triggerOf(host), "Enter")).toBe(true);
    expect(triggerOf(host).getAttribute("aria-expanded")).toBe("true");
    expect(press(triggerOf(host), " ")).toBe(true);
    expect(triggerOf(host).getAttribute("aria-expanded")).toBe("false");
    // A key it does not own is left to the browser.
    expect(press(triggerOf(host), "ArrowDown")).toBe(false);
    expect(triggerOf(host).getAttribute("aria-expanded")).toBe("false");
  });

  it("renders the host's controlled value and reports without applying", () => {
    const onOpenChange = vi.fn();
    const host = render(createElement(Collapsible, { label: "More", open: false, onOpenChange }));
    act(() => {
      triggerOf(host).click();
    });
    expect(onOpenChange).toHaveBeenCalledWith(true, expect.objectContaining({ reason: "trigger-press" }));
    expect(triggerOf(host).getAttribute("aria-expanded")).toBe("false");
    expect(panelOf(host)).toBeNull();
  });

  it("follows the controlled value through a rerender", async () => {
    const host = render(createElement(Collapsible, { label: "More", open: false }));
    rerender(createElement(Collapsible, { label: "More", open: true }));
    expect(triggerOf(host).getAttribute("aria-expanded")).toBe("true");
    expect(panelOf(host)).not.toBeNull();
    rerender(createElement(Collapsible, { label: "More", open: false }));
    await vi.waitFor(() => expect(panelOf(host)).toBeNull());
  });

  it("refuses presses while disabled and says so in attributes", () => {
    const onOpenChange = vi.fn();
    const host = render(createElement(Collapsible, { label: "More", disabled: true, onOpenChange }));
    const trigger = triggerOf(host);
    expect(trigger.hasAttribute("disabled")).toBe(false);
    expect(trigger.getAttribute("aria-disabled")).toBe("true");
    expect(trigger.getAttribute("data-disabled")).toBe("");
    expect(rootElement(host).getAttribute("data-disabled")).toBe("");
    act(() => {
      trigger.click();
    });
    expect(press(trigger, "Enter")).toBe(false);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(panelOf(host)).toBeNull();
  });

  it("renders description children and React nodes in the panel", () => {
    const described = render(
      createElement(Collapsible, {
        label: "More",
        defaultOpen: true,
        children: ["Orders placed before 15:00 ship the same day."],
      }),
    );
    expect(panelOf(described)?.textContent).toBe("Orders placed before 15:00 ship the same day.");
    act(() => root?.unmount());
    root = undefined;
    document.body.innerHTML = "";

    const composed = render(
      createElement(
        Collapsible,
        { label: "More", defaultOpen: true },
        createElement("p", null, "Body"),
      ),
    );
    expect(panelOf(composed)?.querySelector("p")?.textContent).toBe("Body");
  });

  it("passes the host's channels to the root element", () => {
    let node: HTMLElement | null = null;
    const host = render(
      createElement(Collapsible, {
        label: "More",
        className: "mine",
        "data-testid": "c",
        ref: (element: HTMLElement | null) => {
          node = element;
        },
      } as never),
    );
    const element = rootElement(host);
    expect(element.className).toBe("mine");
    expect(element.getAttribute("data-testid")).toBe("c");
    expect(node).toBe(element);
  });

  it("lets the host replace the root element with render", () => {
    const host = render(
      createElement(Collapsible, {
        label: "More",
        defaultOpen: true,
        render: (partProps: Record<string, unknown>, partState: { state: string }) =>
          createElement(
            "section",
            { ...partProps, "data-testid": "root", "data-render-state": partState.state } as never,
          ),
      } as never),
    );
    const section = host.querySelector<HTMLElement>('section[data-testid="root"]');
    expect(section).not.toBeNull();
    expect(section?.getAttribute("data-slot")).toBe("collapsible");
    expect(section?.getAttribute("data-render-state")).toBe("open");
    // The trigger and the panel are inside the host's element.
    expect(section?.querySelector('[data-part="trigger"]')).not.toBeNull();
    expect(section?.querySelector('[data-part="panel"]')).not.toBeNull();
  });

  it("gives each instance its own ids when none is passed", () => {
    const host = render(
      createElement("div", null, [
        createElement(Collapsible, { key: "a", label: "A", defaultOpen: true }),
        createElement(Collapsible, { key: "b", label: "B", defaultOpen: true }),
      ]),
    );
    const ids = [...host.querySelectorAll<HTMLButtonElement>("button")].map((button) => button.id);
    expect(ids[0]).toBeTruthy();
    expect(ids[1]).toBeTruthy();
    expect(ids[0]).not.toBe(ids[1]);
  });

  it("keeps its ids identical across a server render and hydration", async () => {
    const tree = () => createElement(Collapsible, { label: "More", defaultOpen: true });
    const markup = renderToString(tree());
    expect(markup).toContain("aria-controls");

    const container = document.createElement("div");
    container.innerHTML = markup;
    document.body.append(container);
    const serverId = container.querySelector("button")?.id;
    expect(serverId).toBeTruthy();

    const errors: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      errors.push(args.map((arg) => String(arg)).join(" "));
    });
    let hydrated: ReturnType<typeof hydrateRoot> | undefined;
    try {
      await act(async () => {
        hydrated = hydrateRoot(container, tree());
      });
    } finally {
      spy.mockRestore();
    }
    expect(errors).toEqual([]);
    expect(container.querySelector("button")?.id).toBe(serverId);
    expect(container.querySelectorAll("button")).toHaveLength(1);
    await act(async () => hydrated?.unmount());
  });
});

describe("Collapsible composition", () => {
  it("the composition root renders the parts the primitive describes", () => {
    const host = render(
      createElement(
        CollapsibleRootPart,
        { id: "more", defaultOpen: true },
        createElement(CollapsibleTrigger, null, "More"),
        createElement(CollapsiblePanel, null, "Body"),
      ),
    );
    expect(rootElement(host).getAttribute("data-state")).toBe("open");
    const trigger = triggerOf(host);
    expect(trigger.id).toBe("more-trigger");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.textContent).toBe("More");
    expect(panelOf(host)?.textContent).toBe("Body");
  });

  it("a composed trigger toggles the shared instance", () => {
    const onOpenChange = vi.fn();
    const host = render(
      createElement(
        CollapsibleRootPart,
        { label: "More", onOpenChange },
        createElement(CollapsibleTrigger, null, "More"),
        createElement(CollapsiblePanel, null, "Body"),
      ),
    );
    expect(panelOf(host)).toBeNull();
    act(() => {
      triggerOf(host).click();
    });
    expect(onOpenChange).toHaveBeenCalledWith(true, expect.objectContaining({ reason: "trigger-press" }));
    expect(panelOf(host)?.textContent).toBe("Body");
  });

  it("the surface part is the same element as the root", () => {
    const host = render(
      createElement(
        CollapsibleRootPart,
        { id: "more" },
        createElement(CollapsibleSurfacePart, null, "content"),
      ),
    );
    const surface = host.querySelector<HTMLElement>('[data-part="collapsible"]');
    expect(surface).not.toBeNull();
    expect(surface?.textContent).toBe("content");
  });

  it("mounts every part inside the root with index 0, as the parts smoke test does", () => {
    expect(() =>
      render(
        createElement(
          CollapsibleRootPart,
          { label: "More" },
          createElement(CollapsibleSurfacePart, { index: 0, key: "Surface" }),
          createElement(CollapsibleTrigger, { key: "Trigger" }),
          createElement(CollapsiblePanel, { key: "Panel" }),
        ),
      ),
    ).not.toThrow();
  });
});
