// The Solid accordion, on the headless primitive: the sections, the open set,
// the roving tab stop (and the DOM focus the adapter moves), the controlled
// signal, the disabled guard and the composition surface.

import { createSignal } from "solid-js";
import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  Accordion,
  AccordionItemPart,
  AccordionPanelPart,
  AccordionRootPart,
  AccordionSurfacePart,
  AccordionTriggerPart,
} from "../src/accordion";
import type { AccordionItem as Item } from "@bevelo/core";

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
});

const items: Item[] = [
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

/** Dispatches a keydown the way a browser delivers it; returns whether the
 * component claimed the key. */
const press = (element: Element, key: string): boolean => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  return event.defaultPrevented;
};

describe("Accordion", () => {
  it("renders one heading and trigger per item and no panels", () => {
    const host = renderView(() => <Accordion id="acc" items={items} />);
    const root = host.querySelector('[data-slot="accordion"]');
    expect(root?.getAttribute("data-part")).toBe("accordion");
    expect(root?.getAttribute("data-orientation")).toBe("vertical");
    expect(root?.getAttribute("data-type")).toBe("single");
    expect(root?.hasAttribute("data-disabled")).toBe(false);
    expect(triggers(host)).toHaveLength(3);
    expect(host.querySelectorAll("h3")).toHaveLength(3);
    expect(host.querySelectorAll('[data-slot="accordion-header"]')).toHaveLength(3);
    for (const element of triggers(host)) {
      expect(element.getAttribute("type")).toBe("button");
      expect(element.getAttribute("aria-expanded")).toBe("false");
      expect(element.parentElement?.tagName).toBe("H3");
    }
    expect(host.querySelectorAll('[data-part="panel"]')).toHaveLength(0);
  });

  it("wires trigger and panel ids and renders an open panel's content", () => {
    const host = renderView(() => <Accordion id="acc" items={items} defaultValue={["one"]} />);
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
    const host = renderView(() => (
      <Accordion items={items} defaultValue={["one"]} onChange={onChange} />
    ));
    trigger(host, "two")?.click();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(["two"]);
    expect(trigger(host, "one")?.getAttribute("aria-expanded")).toBe("false");
    expect(trigger(host, "two")?.getAttribute("aria-expanded")).toBe("true");
    expect(host.querySelectorAll('[data-part="panel"]')).toHaveLength(1);
  });

  it("keeps a set in multiple mode", () => {
    const onChange = vi.fn();
    const host = renderView(() => (
      <Accordion items={items} type="multiple" onChange={onChange} />
    ));
    trigger(host, "one")?.click();
    trigger(host, "three")?.click();
    expect(onChange).toHaveBeenLastCalledWith(["one", "three"]);
    expect(host.querySelectorAll('[data-part="panel"]')).toHaveLength(2);
  });

  it("refuses to close the last open item when collapsible is false", () => {
    const onChange = vi.fn();
    const host = renderView(() => (
      <Accordion items={items} defaultValue={["one"]} collapsible={false} onChange={onChange} />
    ));
    trigger(host, "one")?.click();
    expect(trigger(host, "one")?.getAttribute("aria-expanded")).toBe("true");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("renders the host's controlled value and reports without applying", () => {
    const onChange = vi.fn();
    const host = renderView(() => (
      <Accordion items={items} value={[]} type="multiple" onChange={onChange} />
    ));
    trigger(host, "one")?.click();
    expect(onChange).toHaveBeenCalledWith(["one"]);
    expect(trigger(host, "one")?.getAttribute("aria-expanded")).toBe("false");
    expect(panel(host, "one")).toBeNull();
  });

  it("follows the host's controlled signal", () => {
    const [value, setValue] = createSignal<readonly string[]>(["one"]);
    const host = renderView(() => (
      <Accordion items={items} value={value()} type="multiple" onChange={setValue} />
    ));
    expect(panel(host, "one")).not.toBeNull();
    setValue(["two"]);
    expect(trigger(host, "one")?.getAttribute("aria-expanded")).toBe("false");
    expect(trigger(host, "two")?.getAttribute("aria-expanded")).toBe("true");
  });

  it("keeps closed panels mounted and hidden when keepMounted is set", () => {
    const host = renderView(() => <Accordion items={items} keepMounted />);
    const closed = panel(host, "one");
    expect(closed).not.toBeNull();
    expect(closed?.hidden).toBe(true);
    expect(trigger(host, "one")?.getAttribute("aria-controls")).toBe(closed?.id);
    trigger(host, "one")?.click();
    expect(panel(host, "one")?.hidden).toBe(false);
  });

  it("takes the heading level from headingLevel and clamps it", () => {
    const host = renderView(() => <Accordion items={items} headingLevel={2} />);
    expect(trigger(host, "one")?.parentElement?.tagName).toBe("H2");
    dispose?.();
    dispose = undefined;
    document.body.innerHTML = "";

    const clamped = renderView(() => <Accordion items={items} headingLevel={99} />);
    expect(trigger(clamped, "one")?.parentElement?.tagName).toBe("H6");
  });

  it("rebuilds the rows when the item list changes", () => {
    const [list, setList] = createSignal<Item[]>(items.slice(0, 2));
    const host = renderView(() => <Accordion items={list()} />);
    expect(triggers(host)).toHaveLength(2);
    setList([...items]);
    expect(triggers(host)).toHaveLength(3);
    expect(trigger(host, "three")?.id).toContain("-trigger-three");
  });
});

describe("Accordion keyboard", () => {
  it("puts exactly one trigger in the tab order", () => {
    const host = renderView(() => <Accordion items={items} defaultValue={["two"]} />);
    expect(tabStops(host)).toHaveLength(1);
    expect(tabStops(host)[0]?.getAttribute("data-value")).toBe("two");
  });

  it("moves DOM focus with the arrows and the tab stop follows", () => {
    const host = renderView(() => <Accordion items={items} />);
    expect(tabStops(host)[0]?.getAttribute("data-value")).toBe("one");
    expect(press(trigger(host, "one")!, "ArrowDown")).toBe(true);
    expect(document.activeElement).toBe(trigger(host, "two"));
    expect(tabStops(host)[0]?.getAttribute("data-value")).toBe("two");
    expect(press(trigger(host, "two")!, "ArrowUp")).toBe(true);
    expect(document.activeElement).toBe(trigger(host, "one"));
  });

  it("moves to the ends with Home and End and clamps there", () => {
    const host = renderView(() => <Accordion items={items} />);
    expect(press(trigger(host, "one")!, "End")).toBe(true);
    expect(document.activeElement).toBe(trigger(host, "three"));
    expect(press(trigger(host, "three")!, "ArrowDown")).toBe(false);
    expect(document.activeElement).toBe(trigger(host, "three"));
    expect(press(trigger(host, "three")!, "Home")).toBe(true);
    expect(document.activeElement).toBe(trigger(host, "one"));
  });

  it("toggles on Enter and Space and claims the key from the button", () => {
    const host = renderView(() => <Accordion items={items} />);
    expect(press(trigger(host, "one")!, "Enter")).toBe(true);
    expect(trigger(host, "one")?.getAttribute("aria-expanded")).toBe("true");
    expect(press(trigger(host, "one")!, " ")).toBe(true);
    expect(trigger(host, "one")?.getAttribute("aria-expanded")).toBe("false");
  });

  it("skips a disabled item when moving and cannot open it", () => {
    const onChange = vi.fn();
    const withDisabled: Item[] = [
      { value: "one", label: "One" },
      { value: "two", label: "Two", disabled: true },
      { value: "three", label: "Three" },
    ];
    const host = renderView(() => <Accordion items={withDisabled} onChange={onChange} />);
    expect(press(trigger(host, "one")!, "ArrowDown")).toBe(true);
    expect(document.activeElement).toBe(trigger(host, "three"));
    expect(trigger(host, "two")?.getAttribute("aria-disabled")).toBe("true");
    trigger(host, "two")?.click();
    expect(onChange).not.toHaveBeenCalled();
    expect(panel(host, "two")).toBeNull();
  });

  it("refuses every press while disabled and leaves no tab stop", () => {
    const onChange = vi.fn();
    const host = renderView(() => <Accordion items={items} disabled onChange={onChange} />);
    expect(host.querySelector('[data-slot="accordion"]')?.getAttribute("data-disabled")).toBe("");
    expect(tabStops(host)).toHaveLength(0);
    trigger(host, "one")?.click();
    expect(press(trigger(host, "one")!, "Enter")).toBe(false);
    expect(press(trigger(host, "one")!, "ArrowDown")).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
    expect(host.querySelectorAll('[data-part="panel"]')).toHaveLength(0);
  });
});

describe("Accordion composition", () => {
  it("the composition root and parts carry the primitive's contract", () => {
    const host = renderView(() => (
      <AccordionRootPart id="acc" items={items} defaultValue={["one"]}>
        <AccordionItemPart index={0}>
          {/* The heading is the host's element on the composed surface; the
              primitive's `header` part is used by the whole component. */}
          <h3 data-slot="accordion-header">
            <AccordionTriggerPart index={0}>One</AccordionTriggerPart>
          </h3>
          <AccordionPanelPart index={0}>Body</AccordionPanelPart>
        </AccordionItemPart>
      </AccordionRootPart>
    ));
    expect(host.querySelector('[data-part="accordion"]')).not.toBeNull();
    const composedTrigger = host.querySelector<HTMLButtonElement>('[data-part="trigger"]');
    expect(composedTrigger?.parentElement?.tagName).toBe("H3");
    expect(composedTrigger?.id).toBe("acc-trigger-one");
    expect(composedTrigger?.getAttribute("aria-expanded")).toBe("true");
    expect(composedTrigger?.getAttribute("aria-controls")).toBe("acc-panel-one");
    expect(host.querySelector<HTMLElement>('[data-part="panel"]')?.textContent).toBe("Body");
  });

  it("a composed trigger toggles the shared instance", () => {
    const onChange = vi.fn();
    const host = renderView(() => (
      <AccordionRootPart items={items} onChange={onChange}>
        <AccordionItemPart index={0}>
          <AccordionTriggerPart index={0}>One</AccordionTriggerPart>
          <AccordionPanelPart index={0}>Body</AccordionPanelPart>
        </AccordionItemPart>
      </AccordionRootPart>
    ));
    expect(host.querySelector('[data-part="panel"]')).toBeNull();
    host.querySelector<HTMLButtonElement>('[data-part="trigger"]')?.click();
    expect(onChange).toHaveBeenCalledWith(["one"]);
    expect(host.querySelector('[data-part="panel"]')?.textContent).toBe("Body");
  });

  it("the surface part is the same element as the root", () => {
    const host = renderView(() => (
      <AccordionRootPart id="acc">
        <AccordionSurfacePart>sections</AccordionSurfacePart>
      </AccordionRootPart>
    ));
    expect(host.querySelector<HTMLElement>('[data-part="accordion"]')?.textContent).toBe("sections");
  });

  it("mounts every part inside the root with index 0, as the parts smoke test does", () => {
    let error: unknown;
    try {
      renderView(() => (
        <AccordionRootPart items={[{ id: "a", label: "A" } as never]}>
          <AccordionItemPart index={0} />
          <AccordionSurfacePart index={0} />
          <AccordionTriggerPart index={0} />
          <AccordionPanelPart index={0} />
        </AccordionRootPart>
      ));
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeUndefined();
  });
});
