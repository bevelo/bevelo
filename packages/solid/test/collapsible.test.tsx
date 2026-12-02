// The Solid collapsible, on the headless primitive: the trigger/panel pair, the
// open model, the controlled signal, the disabled guard, the description channel
// and the composition surface.

import { createSignal } from "solid-js";
import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  Collapsible,
  CollapsiblePanelPart,
  CollapsibleRootPart,
  CollapsibleSurfacePart,
  CollapsibleTriggerPart,
} from "../src/collapsible";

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
  element.dispatchEvent(event);
  return event.defaultPrevented;
};

describe("Collapsible", () => {
  it("renders a closed trigger with no panel and no dangling reference", () => {
    const host = renderView(() => <Collapsible id="more" label="More" />);
    // The primitive's own root, not an adapter container around it.
    expect(host.children.length).toBe(1);
    expect(rootElement(host).getAttribute("data-part")).toBe("collapsible");
    expect(rootElement(host).getAttribute("data-state")).toBe("closed");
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
    const host = renderView(() => <Collapsible id="more" label="More" defaultOpen />);
    expect(triggerOf(host).getAttribute("aria-expanded")).toBe("true");
    expect(triggerOf(host).getAttribute("aria-controls")).toBe("more-panel");
    const panel = panelOf(host);
    expect(panel?.id).toBe("more-panel");
    expect(panel?.getAttribute("role")).toBe("region");
    expect(panel?.getAttribute("aria-labelledby")).toBe("more-trigger");
    expect(rootElement(host).getAttribute("data-state")).toBe("open");
  });

  it("toggles on click and reports each value once", () => {
    const onOpenChange = vi.fn();
    const host = renderView(() => <Collapsible label="More" onOpenChange={onOpenChange} />);
    triggerOf(host).click();
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    expect(triggerOf(host).getAttribute("aria-expanded")).toBe("true");
    expect(panelOf(host)).not.toBeNull();

    triggerOf(host).click();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(onOpenChange).toHaveBeenCalledTimes(2);
    expect(panelOf(host)).toBeNull();
  });

  it("toggles on Enter and Space and leaves other keys alone", () => {
    const host = renderView(() => <Collapsible label="More" />);
    expect(press(triggerOf(host), "Enter")).toBe(true);
    expect(triggerOf(host).getAttribute("aria-expanded")).toBe("true");
    expect(press(triggerOf(host), " ")).toBe(true);
    expect(triggerOf(host).getAttribute("aria-expanded")).toBe("false");
    expect(press(triggerOf(host), "ArrowDown")).toBe(false);
    expect(triggerOf(host).getAttribute("aria-expanded")).toBe("false");
  });

  it("renders the host's controlled value and reports without applying", () => {
    const onOpenChange = vi.fn();
    const host = renderView(() => (
      <Collapsible label="More" open={false} onOpenChange={onOpenChange} />
    ));
    triggerOf(host).click();
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(triggerOf(host).getAttribute("aria-expanded")).toBe("false");
    expect(panelOf(host)).toBeNull();
  });

  it("follows the host's controlled signal", () => {
    const [open, setOpen] = createSignal(false);
    const host = renderView(() => <Collapsible label="More" open={open()} onOpenChange={setOpen} />);
    expect(triggerOf(host).getAttribute("aria-expanded")).toBe("false");
    setOpen(true);
    expect(triggerOf(host).getAttribute("aria-expanded")).toBe("true");
    expect(panelOf(host)).not.toBeNull();
    setOpen(false);
    expect(panelOf(host)).toBeNull();
  });

  it("refuses presses while disabled and says so in attributes", () => {
    const onOpenChange = vi.fn();
    const host = renderView(() => (
      <Collapsible label="More" disabled onOpenChange={onOpenChange} />
    ));
    const trigger = triggerOf(host);
    expect(trigger.hasAttribute("disabled")).toBe(true);
    expect(trigger.getAttribute("aria-disabled")).toBe("true");
    expect(trigger.getAttribute("data-disabled")).toBe("");
    expect(rootElement(host).getAttribute("data-disabled")).toBe("");
    trigger.click();
    expect(press(trigger, "Enter")).toBe(false);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(panelOf(host)).toBeNull();
  });

  it("renders description children and Solid markup in the panel", () => {
    const described = renderView(() => (
      <Collapsible label="More" defaultOpen children={["Orders ship the same day."]} />
    ));
    expect(panelOf(described)?.textContent).toBe("Orders ship the same day.");
    dispose?.();
    dispose = undefined;
    document.body.innerHTML = "";

    const composed = renderView(() => (
      <Collapsible label="More" defaultOpen>
        <p>Body</p>
      </Collapsible>
    ));
    expect(panelOf(composed)?.querySelector("p")?.textContent).toBe("Body");
  });

  it("passes the host's channels to the root element", () => {
    let node: HTMLElement | undefined;
    const host = renderView(() => (
      <Collapsible
        label="More"
        class="mine"
        data-testid="c"
        ref={(element: HTMLElement) => {
          node = element;
        }}
      />
    ));
    const element = rootElement(host);
    expect(element.className).toBe("mine");
    expect(element.getAttribute("data-testid")).toBe("c");
    expect(node).toBe(element);
  });

  it("lets the host replace the root element with render", () => {
    const host = renderView(() => (
      <Collapsible
        label="More"
        defaultOpen
        render={(partProps, partState) => (
          <section
            {...partProps}
            data-testid="root"
            data-render-state={partState.state as string}
          />
        )}
      />
    ));
    const section = host.querySelector<HTMLElement>('section[data-testid="root"]');
    expect(section).not.toBeNull();
    expect(section?.getAttribute("data-slot")).toBe("collapsible");
    expect(section?.getAttribute("data-render-state")).toBe("open");
    expect(section?.querySelector('[data-part="trigger"]')).not.toBeNull();
    expect(section?.querySelector('[data-part="panel"]')).not.toBeNull();
  });

  it("gives each instance its own ids when none is passed", () => {
    const host = renderView(() => (
      <div>
        <Collapsible label="A" defaultOpen />
        <Collapsible label="B" defaultOpen />
      </div>
    ));
    const ids = [...host.querySelectorAll<HTMLButtonElement>("button")].map((button) => button.id);
    expect(ids[0]).toBeTruthy();
    expect(ids[1]).toBeTruthy();
    expect(ids[0]).not.toBe(ids[1]);
  });
});

describe("Collapsible composition", () => {
  it("the composition root renders the parts the primitive describes", () => {
    const host = renderView(() => (
      <CollapsibleRootPart id="more" defaultOpen>
        <CollapsibleTriggerPart>More</CollapsibleTriggerPart>
        <CollapsiblePanelPart>Body</CollapsiblePanelPart>
      </CollapsibleRootPart>
    ));
    expect(rootElement(host).getAttribute("data-state")).toBe("open");
    const trigger = triggerOf(host);
    expect(trigger.id).toBe("more-trigger");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.textContent).toBe("More");
    expect(panelOf(host)?.textContent).toBe("Body");
  });

  it("a composed trigger toggles the shared instance", () => {
    const onOpenChange = vi.fn();
    const host = renderView(() => (
      <CollapsibleRootPart label="More" onOpenChange={onOpenChange}>
        <CollapsibleTriggerPart>More</CollapsibleTriggerPart>
        <CollapsiblePanelPart>Body</CollapsiblePanelPart>
      </CollapsibleRootPart>
    ));
    expect(panelOf(host)).toBeNull();
    triggerOf(host).click();
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(panelOf(host)?.textContent).toBe("Body");
  });

  it("the surface part is the same element as the root", () => {
    const host = renderView(() => (
      <CollapsibleRootPart id="more">
        <CollapsibleSurfacePart>content</CollapsibleSurfacePart>
      </CollapsibleRootPart>
    ));
    const surface = host.querySelector<HTMLElement>('[data-part="collapsible"]');
    expect(surface).not.toBeNull();
    expect(surface?.textContent).toBe("content");
  });

  it("mounts every part inside the root with index 0, as the parts smoke test does", () => {
    let error: unknown;
    try {
      renderView(() => (
        <CollapsibleRootPart label="More">
          <CollapsibleSurfacePart index={0} />
          <CollapsibleTriggerPart index={0} />
          <CollapsiblePanelPart index={0} />
        </CollapsibleRootPart>
      ));
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeUndefined();
  });
});
