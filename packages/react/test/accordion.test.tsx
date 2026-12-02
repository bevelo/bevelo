// The React accordion, on the headless primitive: the sections, the open set,
// the roving tab stop (and the DOM focus the adapter moves), the controlled
// value, the disabled guard and the composition surface.

import { act, createElement } from "react";
import type { ReactElement } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  Accordion,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
  createAccordionController,
} from "../src/accordion";
import { AccordionRootPart, AccordionSurfacePart } from "../src/accordion-parts";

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

const items = [
  { value: "one", label: "One", content: ["Body one"] },
  { value: "two", label: "Two" },
  { value: "three", label: "Three" },
];

const triggers = (host: ParentNode): HTMLButtonElement[] => [
  ...host.querySelectorAll<HTMLButtonElement>('[data-part="trigger"]'),
];
const trigger = (host: ParentNode, value: string): HTMLButtonElement | null =>
  host.querySelector<HTMLButtonElement>('[data-part="trigger"][data-value="' + value + '"]');
const panel = (host: ParentNode, value: string): HTMLElement | null =>
  host.querySelector<HTMLElement>('[data-part="panel"][data-value="' + value + '"]');
const tabStops = (host: ParentNode): HTMLButtonElement[] =>
  triggers(host).filter((element) => element.getAttribute("tabindex") === "0");

/** Dispatches a keydown the way a browser delivers it: on the focused element,
 * bubbling, cancelable. Returns whether the component claimed the key. */
const press = (element: Element, key: string): boolean => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  act(() => {
    element.dispatchEvent(event);
  });
  return event.defaultPrevented;
};

describe("Accordion", () => {
  it("renders one heading and trigger per item and no panels", () => {
    const host = render(createElement(Accordion, { id: "acc", items }));
    const root_ = host.querySelector('[data-slot="accordion"]');
    expect(root_?.getAttribute("data-part")).toBe("accordion");
    expect(root_?.getAttribute("data-orientation")).toBe("vertical");
    expect(root_?.getAttribute("data-type")).toBe("single");
    expect(root_?.hasAttribute("data-disabled")).toBe(false);

    expect(triggers(host)).toHaveLength(3);
    expect(host.querySelectorAll("h3")).toHaveLength(3);
    expect(host.querySelectorAll('[data-slot="accordion-header"]')).toHaveLength(3);
    for (const element of triggers(host)) {
      expect(element.getAttribute("type")).toBe("button");
      expect(element.getAttribute("aria-expanded")).toBe("false");
      expect(element.getAttribute("data-state")).toBe("closed");
      expect(element.parentElement?.tagName).toBe("H3");
    }
    expect(host.querySelectorAll('[data-part="panel"]')).toHaveLength(0);
  });

  it("wires trigger and panel ids and renders an open panel's content", () => {
    const host = render(createElement(Accordion, { id: "acc", items, defaultValue: ["one"] }));
    const first = trigger(host, "one");
    expect(first?.id).toBe("acc-trigger-one");
    expect(first?.getAttribute("aria-controls")).toBe("acc-panel-one");
    expect(first?.getAttribute("aria-expanded")).toBe("true");
    const region = panel(host, "one");
    expect(region?.id).toBe("acc-panel-one");
    expect(region?.getAttribute("role")).toBe("region");
    expect(region?.getAttribute("aria-labelledby")).toBe("acc-trigger-one");
    expect(region?.textContent).toBe("Body one");
  });

  it("opens another item in single mode and reports the next set once", () => {
    const onChange = vi.fn();
    const host = render(
      createElement(Accordion, { items, defaultValue: ["one"], onChange }),
    );
    act(() => {
      trigger(host, "two")?.click();
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(["two"]);
    expect(trigger(host, "one")?.getAttribute("aria-expanded")).toBe("false");
    expect(trigger(host, "two")?.getAttribute("aria-expanded")).toBe("true");
    expect(host.querySelectorAll('[data-part="panel"]')).toHaveLength(1);
  });

  it("keeps a set in multiple mode", () => {
    const onChange = vi.fn();
    const host = render(
      createElement(Accordion, { items, type: "multiple", onChange }),
    );
    act(() => {
      trigger(host, "one")?.click();
      trigger(host, "three")?.click();
    });
    expect(onChange).toHaveBeenLastCalledWith(["one", "three"]);
    expect(host.querySelectorAll('[data-part="panel"]')).toHaveLength(2);
  });

  it("refuses to close the last open item when collapsible is false", () => {
    const onChange = vi.fn();
    const host = render(
      createElement(Accordion, { items, defaultValue: ["one"], collapsible: false, onChange }),
    );
    act(() => {
      trigger(host, "one")?.click();
    });
    expect(trigger(host, "one")?.getAttribute("aria-expanded")).toBe("true");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("renders the host's controlled value and reports without applying", () => {
    const onChange = vi.fn();
    const host = render(
      createElement(Accordion, { items, value: [], type: "multiple", onChange }),
    );
    act(() => {
      trigger(host, "one")?.click();
    });
    expect(onChange).toHaveBeenCalledWith(["one"]);
    expect(trigger(host, "one")?.getAttribute("aria-expanded")).toBe("false");
    expect(panel(host, "one")).toBeNull();
  });

  it("follows the controlled value through a rerender", () => {
    const host = render(
      createElement(Accordion, { items, value: ["one"], type: "multiple" }),
    );
    expect(panel(host, "one")).not.toBeNull();
    act(() => {
      root?.render(createElement(Accordion, { items, value: ["two"], type: "multiple" }));
    });
    expect(trigger(host, "one")?.getAttribute("aria-expanded")).toBe("false");
    expect(trigger(host, "two")?.getAttribute("aria-expanded")).toBe("true");
  });

  it("keeps closed panels mounted and hidden when keepMounted is set", () => {
    const host = render(createElement(Accordion, { items, keepMounted: true }));
    const closed = panel(host, "one");
    expect(closed).not.toBeNull();
    expect(closed?.hidden).toBe(true);
    expect(trigger(host, "one")?.getAttribute("aria-controls")).toBe(closed?.id);
    act(() => {
      trigger(host, "one")?.click();
    });
    expect(panel(host, "one")?.hidden).toBe(false);
  });

  it("takes the heading level from headingLevel and clamps it", () => {
    const host = render(createElement(Accordion, { items, headingLevel: 2 }));
    expect(trigger(host, "one")?.parentElement?.tagName).toBe("H2");
    act(() => root?.unmount());
    root = undefined;
    document.body.innerHTML = "";

    const clamped = render(createElement(Accordion, { items, headingLevel: 99 }));
    expect(trigger(clamped, "one")?.parentElement?.tagName).toBe("H6");
  });

  it("keeps its generated ids identical across a server render and hydration", async () => {
    const tree = () => createElement(Accordion, { items, defaultValue: ["one"] });
    const markup = renderToString(tree());
    expect(markup).toContain("aria-controls");

    const container = document.createElement("div");
    container.innerHTML = markup;
    document.body.append(container);
    const serverTriggerId = container.querySelector<HTMLElement>('[data-part="trigger"]')?.id;
    const serverPanelId = container.querySelector<HTMLElement>('[data-part="panel"]')?.id;
    expect(serverTriggerId).toBeTruthy();
    expect(serverPanelId).toBeTruthy();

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
    expect(container.querySelector<HTMLElement>('[data-part="trigger"]')?.id).toBe(serverTriggerId);
    expect(container.querySelector<HTMLElement>('[data-part="panel"]')?.id).toBe(serverPanelId);
    await act(async () => hydrated?.unmount());
  });

  it("lets the host replace the root element with render", () => {
    const host = render(
      createElement(Accordion, {
        items,
        defaultValue: ["one"],
        render: (partProps: Record<string, unknown>, partState: { open: string[] }) =>
          createElement("section", {
            ...partProps,
            "data-testid": "root",
            "data-render-open": partState.open.join(","),
          } as never),
      } as never),
    );
    const section = host.querySelector<HTMLElement>('section[data-testid="root"]');
    expect(section).not.toBeNull();
    expect(section?.getAttribute("data-slot")).toBe("accordion");
    expect(section?.getAttribute("data-render-open")).toBe("one");
    expect(section?.querySelectorAll('[data-part="trigger"]')).toHaveLength(3);
    expect(section?.querySelector('[data-part="panel"]')).not.toBeNull();
  });
});

describe("Accordion keyboard", () => {
  it("puts exactly one trigger in the tab order", () => {
    const host = render(createElement(Accordion, { items, defaultValue: ["two"] }));
    expect(tabStops(host)).toHaveLength(1);
    expect(tabStops(host)[0]?.getAttribute("data-value")).toBe("two");
  });

  it("moves DOM focus with the arrows and the tab stop follows", () => {
    const host = render(createElement(Accordion, { items }));
    expect(tabStops(host)[0]?.getAttribute("data-value")).toBe("one");
    expect(press(trigger(host, "one")!, "ArrowDown")).toBe(true);
    expect(document.activeElement).toBe(trigger(host, "two"));
    expect(tabStops(host)[0]?.getAttribute("data-value")).toBe("two");

    expect(press(trigger(host, "two")!, "ArrowUp")).toBe(true);
    expect(document.activeElement).toBe(trigger(host, "one"));
  });

  it("moves to the ends with Home and End and clamps there", () => {
    const host = render(createElement(Accordion, { items }));
    expect(press(trigger(host, "one")!, "End")).toBe(true);
    expect(document.activeElement).toBe(trigger(host, "three"));
    // Nothing after the last trigger: the key is not claimed and focus stays.
    expect(press(trigger(host, "three")!, "ArrowDown")).toBe(false);
    expect(document.activeElement).toBe(trigger(host, "three"));
    expect(press(trigger(host, "three")!, "Home")).toBe(true);
    expect(document.activeElement).toBe(trigger(host, "one"));
  });

  it("toggles on Enter and Space and claims the key from the button", () => {
    const host = render(createElement(Accordion, { items }));
    expect(press(trigger(host, "one")!, "Enter")).toBe(true);
    expect(trigger(host, "one")?.getAttribute("aria-expanded")).toBe("true");
    expect(press(trigger(host, "one")!, " ")).toBe(true);
    expect(trigger(host, "one")?.getAttribute("aria-expanded")).toBe("false");
  });

  it("skips a disabled item when moving and cannot open it", () => {
    const onChange = vi.fn();
    const withDisabled = [
      { value: "one", label: "One" },
      { value: "two", label: "Two", disabled: true },
      { value: "three", label: "Three" },
    ];
    const host = render(createElement(Accordion, { items: withDisabled, onChange }));
    expect(press(trigger(host, "one")!, "ArrowDown")).toBe(true);
    expect(document.activeElement).toBe(trigger(host, "three"));
    expect(trigger(host, "two")?.getAttribute("aria-disabled")).toBe("true");
    act(() => {
      trigger(host, "two")?.click();
    });
    expect(onChange).not.toHaveBeenCalled();
    expect(panel(host, "two")).toBeNull();
  });

  it("refuses every press while disabled and leaves no tab stop", () => {
    const onChange = vi.fn();
    const host = render(createElement(Accordion, { items, disabled: true, onChange }));
    expect(host.querySelector('[data-slot="accordion"]')?.getAttribute("data-disabled")).toBe("");
    expect(tabStops(host)).toHaveLength(0);
    for (const element of triggers(host)) {
      expect(element.getAttribute("aria-disabled")).toBe("true");
      expect(element.getAttribute("tabindex")).toBe("-1");
    }
    act(() => {
      trigger(host, "one")?.click();
    });
    expect(press(trigger(host, "one")!, "Enter")).toBe(false);
    expect(press(trigger(host, "one")!, "ArrowDown")).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
    expect(host.querySelectorAll('[data-part="panel"]')).toHaveLength(0);
  });
});

describe("Accordion composition", () => {
  it("the composition root and parts carry the primitive's contract", () => {
    const host = render(
      createElement(
        AccordionRootPart,
        { id: "acc", items, defaultValue: ["one"] },
        createElement(
          AccordionItem,
          { index: 0 },
          // The heading is the host's element on the composed surface; the
          // primitive's `header` part is used by the whole component.
          createElement(
            "h3",
            { "data-slot": "accordion-header" },
            createElement(AccordionTrigger, { index: 0 }, "One"),
          ),
          createElement(AccordionPanel, { index: 0 }, "Body"),
        ),
      ),
    );
    const surface = host.querySelector('[data-part="accordion"]');
    expect(surface).not.toBeNull();
    const composedTrigger = host.querySelector<HTMLButtonElement>('[data-part="trigger"]');
    expect(composedTrigger?.parentElement?.tagName).toBe("H3");
    expect(composedTrigger?.id).toBe("acc-trigger-one");
    expect(composedTrigger?.getAttribute("aria-expanded")).toBe("true");
    expect(composedTrigger?.getAttribute("aria-controls")).toBe("acc-panel-one");
    const composedPanel = host.querySelector<HTMLElement>('[data-part="panel"]');
    expect(composedPanel?.textContent).toBe("Body");
  });

  it("a composed trigger toggles the shared instance", () => {
    const onChange = vi.fn();
    const host = render(
      createElement(
        AccordionRootPart,
        { items, onChange },
        createElement(
          AccordionItem,
          { index: 0 },
          createElement(AccordionTrigger, { index: 0 }, "One"),
          createElement(AccordionPanel, { index: 0 }, "Body"),
        ),
      ),
    );
    expect(host.querySelector('[data-part="panel"]')).toBeNull();
    act(() => {
      host.querySelector<HTMLButtonElement>('[data-part="trigger"]')?.click();
    });
    expect(onChange).toHaveBeenCalledWith(["one"]);
    expect(host.querySelector('[data-part="panel"]')?.textContent).toBe("Body");
  });

  it("the surface part is the same element as the root", () => {
    const host = render(
      createElement(AccordionRootPart, { id: "acc" }, createElement(AccordionSurfacePart, null, "sections")),
    );
    const surface = host.querySelector<HTMLElement>('[data-part="accordion"]');
    expect(surface?.textContent).toBe("sections");
  });

  it("mounts every part inside the root with index 0, as the parts smoke test does", () => {
    expect(() =>
      render(
        createElement(
          AccordionRootPart,
          // The smoke test's prop shape: an item with an `id` and no `value`.
          { items: [{ id: "a", label: "A" }] as never },
          createElement(AccordionItem, { index: 0, key: "Item" }),
          createElement(AccordionSurfacePart, { index: 0, key: "Surface" }),
          createElement(AccordionTrigger, { index: 0, key: "Trigger" }),
          createElement(AccordionPanel, { index: 0, key: "Panel" }),
        ),
      ),
    ).not.toThrow();
  });

  it("opens and closes items through the controller", () => {
    const controller = createAccordionController();
    const onChange = vi.fn();
    const host = render(
      <Accordion type="multiple" items={items} controller={controller} onChange={onChange} />,
    );
    const expanded = () =>
      triggers(host)
        .filter((element) => element.getAttribute("aria-expanded") === "true")
        .map((element) => element.dataset["value"]);
    act(() => controller.open("two"));
    expect(expanded()).toEqual(["two"]);
    act(() => controller.open("two"));
    expect(expanded()).toEqual(["two"]);
    act(() => controller.openAll());
    expect(expanded()).toEqual(["one", "two", "three"]);
    act(() => controller.close("one"));
    expect(expanded()).toEqual(["two", "three"]);
    act(() => controller.closeAll());
    expect(expanded()).toEqual([]);
  });
});
