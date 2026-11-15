import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { collapsible } from "../src/components/collapsible";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof collapsible>[0] = {}) {
  const instance = collapsible(options);
  document.body.append(instance.element);
  return instance;
}

const triggerOf = (root: Element): HTMLElement =>
  root.querySelector<HTMLElement>("button") as HTMLElement;
const panelOf = (root: Element): HTMLElement | null =>
  root.querySelector<HTMLElement>('[role="region"]');

const press = (element: Element, key: string): boolean => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  return event.defaultPrevented;
};

describe("collapsible rendering", () => {
  it("renders a closed trigger with no reference to a panel that is not in the DOM", () => {
    const instance = mount({ id: "more" });
    const root = instance.element;
    const trigger = triggerOf(root);
    expect(root.tagName).toBe("DIV");
    expect(root.getAttribute("data-state")).toBe("closed");
    expect(trigger.tagName).toBe("BUTTON");
    expect(trigger.getAttribute("type")).toBe("button");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.id).toBe("more-trigger");
    // The panel is unmounted while closed, so there is nothing to point at.
    // The relationship appears with the panel on the next render.
    expect(trigger.hasAttribute("aria-controls")).toBe(false);
    expect(panelOf(root)).toBeNull();
  });

  it("wires the trigger to the panel once the panel is in the DOM", () => {
    const instance = mount({ id: "more" });
    instance.api.toggle();
    const panel = panelOf(instance.element);
    expect(panel?.id).toBe("more-panel");
    expect(triggerOf(instance.element).getAttribute("aria-controls")).toBe("more-panel");
  });

  it("renders the panel with its region role and label when defaultOpen is set", () => {
    const instance = mount({ id: "more", defaultOpen: true, label: "More" });
    const root = instance.element;
    expect(triggerOf(root).getAttribute("aria-expanded")).toBe("true");
    expect(triggerOf(root).getAttribute("data-state")).toBe("open");
    expect(root.getAttribute("data-state")).toBe("open");
    const panel = panelOf(root);
    expect(panel?.id).toBe("more-panel");
    expect(panel?.getAttribute("aria-labelledby")).toBe("more-trigger");
    expect(panel?.getAttribute("data-state")).toBe("open");
  });

  it("renders the label in the trigger and the children in the panel", () => {
    const instance = mount({
      defaultOpen: true,
      label: "Details",
      children: [{ tag: "p", children: ["Body"] }],
    });
    expect(triggerOf(instance.element).textContent).toBe("Details");
    expect(panelOf(instance.element)?.textContent).toBe("Body");
  });

  it("gives each instance a unique id when the host passes none", () => {
    const a = mount({});
    const b = mount({});
    const first = triggerOf(a.element).id;
    const second = triggerOf(b.element).id;
    expect(first).toBeTruthy();
    expect(first).not.toBe(second);
    expect(first.endsWith("-trigger")).toBe(true);
  });
});

describe("collapsible interaction", () => {
  it("toggles on click and reports each value once", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ onOpenChange });
    triggerOf(instance.element).click();
    settle();
    expect(triggerOf(instance.element).getAttribute("aria-expanded")).toBe("true");
    expect(panelOf(instance.element)).not.toBeNull();
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(true);

    triggerOf(instance.element).click();
    settle();
    expect(triggerOf(instance.element).getAttribute("aria-expanded")).toBe("false");
    expect(panelOf(instance.element)).toBeNull();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(onOpenChange).toHaveBeenCalledTimes(2);
  });

  it("toggles on Enter and on Space, claiming the key from the native button", () => {
    const instance = mount({});
    const root = instance.element;
    expect(press(triggerOf(root), "Enter")).toBe(true);
    settle();
    expect(triggerOf(root).getAttribute("aria-expanded")).toBe("true");
    expect(press(triggerOf(root), " ")).toBe(true);
    settle();
    expect(triggerOf(root).getAttribute("aria-expanded")).toBe("false");
  });

  it("leaves keys it does not own alone", () => {
    const instance = mount({});
    expect(press(triggerOf(instance.element), "ArrowDown")).toBe(false);
    settle();
    expect(triggerOf(instance.element).getAttribute("aria-expanded")).toBe("false");
  });

  it("reports and toggles through the api", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ onOpenChange });
    instance.api.toggle();
    settle();
    expect(instance.api.open).toBe(true);
    instance.api.toggle();
    settle();
    expect(instance.api.open).toBe(false);
    expect(onOpenChange).toHaveBeenCalledTimes(2);
  });
});

describe("collapsible controlled", () => {
  it("renders the host value and reports a press without applying it", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ open: false, onOpenChange });
    triggerOf(instance.element).click();
    settle();
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(triggerOf(instance.element).getAttribute("aria-expanded")).toBe("false");
    expect(panelOf(instance.element)).toBeNull();
  });

  it("follows the host value through update", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ open: false, onOpenChange });
    instance.update({ open: true, onOpenChange });
    settle();
    expect(triggerOf(instance.element).getAttribute("aria-expanded")).toBe("true");
    expect(panelOf(instance.element)).not.toBeNull();
    instance.update({ open: false, onOpenChange });
    settle();
    expect(panelOf(instance.element)).toBeNull();
  });

  it("opens through the api even while disabled, because that is the host's channel", () => {
    const instance = mount({ disabled: true });
    instance.api.setOpen(true);
    settle();
    expect(instance.api.open).toBe(true);
    expect(panelOf(instance.element)).not.toBeNull();
  });
});

describe("collapsible disabled", () => {
  it("refuses presses and says so in attributes", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ disabled: true, onOpenChange });
    const root = instance.element;
    const trigger = triggerOf(root);
    expect(root.getAttribute("data-disabled")).toBe("");
    expect(trigger.hasAttribute("disabled")).toBe(true);
    expect(trigger.getAttribute("aria-disabled")).toBe("true");
    expect(trigger.getAttribute("data-disabled")).toBe("");

    trigger.click();
    trigger.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    press(trigger, "Enter");
    settle();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });
});

describe("collapsible lifecycle", () => {
  it("keeps data-state in step with the machine", () => {
    const instance = mount({ defaultOpen: true });
    const root = instance.element;
    expect(root.getAttribute("data-state")).toBe("open");
    triggerOf(root).click();
    settle();
    expect(root.getAttribute("data-state")).toBe("closed");
    expect(triggerOf(root).getAttribute("data-state")).toBe("closed");
  });

  it("stops rendering after dispose", () => {
    const instance = mount({});
    const element = instance.element;
    instance.dispose();
    instance.update({ defaultOpen: true });
    settle();
    expect(triggerOf(element).getAttribute("aria-expanded")).toBe("false");
  });
});
describe("collapsible ids", () => {
  it("derives the trigger and panel ids from the id prop on two instances", () => {
    const options = { id: "more", defaultOpen: true, label: "More" };
    const a = mount(options);
    const b = mount(options);
    for (const instance of [a, b]) {
      expect(triggerOf(instance.element).id).toBe("more-trigger");
      expect(triggerOf(instance.element).getAttribute("aria-controls")).toBe("more-panel");
      expect(panelOf(instance.element)?.id).toBe("more-panel");
      expect(panelOf(instance.element)?.getAttribute("aria-labelledby")).toBe("more-trigger");
    }
  });

  it("gives each instance its own trigger and panel ids when none is passed", () => {
    const a = mount({ defaultOpen: true });
    const b = mount({ defaultOpen: true });
    const triggerIds = [triggerOf(a.element).id, triggerOf(b.element).id];
    const panelIds = [panelOf(a.element)?.id, panelOf(b.element)?.id];
    expect(triggerIds[0]).toBeTruthy();
    expect(panelIds[0]).toBeTruthy();
    expect(triggerIds[0]).not.toBe(triggerIds[1]);
    expect(panelIds[0]).not.toBe(panelIds[1]);
    expect(triggerIds[0]?.endsWith("-trigger")).toBe(true);
    expect(panelIds[0]?.endsWith("-panel")).toBe(true);
  });
});
