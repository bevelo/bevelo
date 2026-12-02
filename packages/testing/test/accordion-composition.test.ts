// Accordion composition proof: a settings accordion with no primitive. The host
// owns items, headings, panel rendering and removal; bindAccordion owns the shared
// open set, trigger focus, keyboard, ARIA relationships and panel presence.

import { bindAccordion } from "@bevelo/core";
import type { AccordionBinding } from "@bevelo/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

interface Section {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
}

const sections: readonly Section[] = [
  { value: "general", label: "General" },
  { value: "disabled", label: "Disabled", disabled: true },
  { value: "advanced", label: "Advanced" },
  { value: "danger", label: "Danger" },
];

function key(target: Element, keyName: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function click(target: Element): void {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
}

function renderAccordion(options: {
  readonly type?: "single" | "multiple";
  readonly collapsible?: boolean;
  readonly controlled?: readonly string[];
  readonly acceptControlled?: boolean;
  readonly defaultValue?: readonly string[];
  readonly keepMounted?: boolean;
  readonly animate?: boolean;
  readonly disabled?: boolean;
} = {}) {
  let controlled = options.controlled;
  const reports: string[][] = [];
  const root = document.createElement("div");
  document.body.append(root);
  let accordion!: AccordionBinding;

  const render = (): void => {
    root.innerHTML = "";
    for (const section of sections) {
      const item = document.createElement("div");
      item.setAttribute("data-accordion-item", "");
      const heading = document.createElement("div");
      heading.setAttribute("data-accordion-header", "");
      const trigger = document.createElement("button");
      trigger.setAttribute("data-accordion-trigger", "");
      trigger.setAttribute("data-value", section.value);
      trigger.textContent = section.label;
      if (section.disabled === true) trigger.setAttribute("aria-disabled", "true");
      heading.append(trigger);
      item.append(heading);
      const panelMounted = options.keepMounted === true || accordion.isOpen(section.value) || accordion.presence(section.value).mounted;
      if (panelMounted) {
        const panel = document.createElement("div");
        panel.setAttribute("data-accordion-panel", "");
        panel.setAttribute("data-value", section.value);
        panel.textContent = `${section.label} panel`;
        item.append(panel);
      }
      root.append(item);
    }
  };

  accordion = bindAccordion(root, {
    ...(options.controlled === undefined ? {} : { value: () => controlled }),
    ...(options.defaultValue === undefined ? {} : { defaultValue: options.defaultValue }),
    ...(options.type === undefined ? {} : { type: options.type }),
    ...(options.collapsible === undefined ? {} : { collapsible: options.collapsible }),
    ...(options.keepMounted === undefined ? {} : { keepMounted: options.keepMounted }),
    ...(options.animate === undefined ? {} : { animate: options.animate }),
    ...(options.disabled === undefined ? {} : { disabled: options.disabled }),
    onChange: (values) => {
      reports.push([...values]);
      if (controlled !== undefined && options.acceptControlled === true) {
        controlled = [...values];
      }
      render();
      accordion.refresh();
    },
  });
  render();
  accordion.refresh();

  const trigger = (value: string): HTMLElement => {
    const element = root.querySelector<HTMLElement>(`[data-accordion-trigger][data-value="${value}"]`);
    if (element === null) throw new Error(`missing trigger ${value}`);
    return element;
  };
  const panel = (value: string): HTMLElement => {
    const element = root.querySelector<HTMLElement>(`[data-accordion-panel][data-value="${value}"]`);
    if (element === null) throw new Error(`missing panel ${value}`);
    return element;
  };

  return {
    root,
    accordion,
    reports,
    trigger,
    panel,
    hasPanel: (value: string) => root.querySelector(`[data-accordion-panel][data-value="${value}"]`) !== null,
    item: (value: string) => {
      const element = trigger(value).closest("[data-accordion-item]");
      if (!(element instanceof HTMLElement)) throw new Error(`missing item ${value}`);
      return element;
    },
    renderNow() {
      render();
      accordion.refresh();
    },
    setControlled(next: readonly string[]) {
      controlled = next;
      render();
      accordion.refresh();
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("accordion composition", () => {
  it("writes trigger, heading, panel and item semantics without owning markup", () => {
    const { root, accordion, trigger, panel, item, hasPanel } = renderAccordion({ defaultValue: ["general"] });

    expect(root.getAttribute("data-orientation")).toBe("vertical");
    expect(root.getAttribute("data-type")).toBe("single");
    expect(accordion.values()).toEqual(["general"]);
    expect(trigger("general").getAttribute("aria-expanded")).toBe("true");
    expect(trigger("advanced").getAttribute("aria-expanded")).toBe("false");
    expect(trigger("general").getAttribute("aria-controls")).toBe(panel("general").id);
    expect(trigger("advanced").hasAttribute("aria-controls")).toBe(false);
    expect(panel("general").getAttribute("role")).toBe("region");
    expect(panel("general").getAttribute("aria-labelledby")).toBe(trigger("general").id);
    expect(hasPanel("advanced")).toBe(false);
    expect(item("general").getAttribute("data-state")).toBe("open");
    expect(item("advanced").getAttribute("data-state")).toBe("closed");
    expect(trigger("general").closest("[data-accordion-header]")?.getAttribute("role")).toBe("heading");
    expect(trigger("general").closest("[data-accordion-header]")?.getAttribute("aria-level")).toBe("3");
  });

  it("clicking a closed trigger opens it and closes the previous item in single mode", () => {
    const { accordion, trigger, reports, hasPanel } = renderAccordion({ defaultValue: ["general"], animate: false });

    click(trigger("advanced"));

    expect(accordion.values()).toEqual(["advanced"]);
    expect(reports).toEqual([["advanced"]]);
    expect(hasPanel("general")).toBe(false);
    expect(hasPanel("advanced")).toBe(true);
    expect(document.activeElement).toBe(trigger("advanced"));
    expect(trigger("advanced").getAttribute("aria-expanded")).toBe("true");
  });

  it("clicking the open trigger closes it when collapsible", () => {
    const { accordion, trigger, reports, hasPanel } = renderAccordion({ defaultValue: ["general"], animate: false });

    click(trigger("general"));

    expect(accordion.values()).toEqual([]);
    expect(reports).toEqual([[]]);
    vi.advanceTimersByTime(250);
    expect(hasPanel("general")).toBe(false);
  });

  it("single non-collapsible mode refuses to close the open item but keeps it focusable", () => {
    const { accordion, trigger, reports } = renderAccordion({
      defaultValue: ["general"],
      collapsible: false,
    });

    click(trigger("general"));

    expect(accordion.values()).toEqual(["general"]);
    expect(reports).toEqual([]);
    expect(trigger("general").getAttribute("aria-disabled")).toBe("true");
    expect(trigger("general").tabIndex).toBe(0);
    expect(document.activeElement).toBe(trigger("general"));
  });

  it("multiple mode keeps an open set and openAll/closeAll use enabled triggers", () => {
    const { accordion, trigger } = renderAccordion({ type: "multiple", animate: false });

    click(trigger("general"));
    click(trigger("advanced"));
    expect(accordion.values()).toEqual(["general", "advanced"]);

    expect(accordion.openAll()).toBe(true);
    expect(accordion.values()).toEqual(["general", "advanced", "danger"]);
    expect(accordion.values()).not.toContain("disabled");

    trigger("disabled").setAttribute("data-disabled", "");
    expect(accordion.closeAll()).toBe(true);
    expect(accordion.values()).toEqual([]);
  });

  it("controlled open values are reported but not overwritten until the host accepts them", () => {
    const { accordion, trigger, reports, setControlled } = renderAccordion({
      controlled: ["general"],
    });

    click(trigger("advanced"));
    expect(reports).toEqual([["advanced"]]);
    expect(accordion.values()).toEqual(["general"]);
    expect(trigger("general").getAttribute("aria-expanded")).toBe("true");

    setControlled(["advanced"]);
    expect(accordion.values()).toEqual(["advanced"]);
    expect(trigger("advanced").getAttribute("aria-expanded")).toBe("true");
  });

  it("controlled requests the host accepts through the report update the rendered set", () => {
    const { accordion, trigger } = renderAccordion({
      controlled: ["general"],
      acceptControlled: true,
    });

    click(trigger("advanced"));
    expect(accordion.values()).toEqual(["advanced"]);
    expect(trigger("advanced").getAttribute("aria-expanded")).toBe("true");
  });

  it("arrows move real focus vertically, skip disabled triggers and clamp without claiming the edge", () => {
    const { trigger } = renderAccordion();
    trigger("general").focus();

    const first = key(trigger("general"), "ArrowDown");
    expect(document.activeElement).toBe(trigger("advanced"));
    expect(first.defaultPrevented).toBe(true);

    key(trigger("advanced"), "ArrowDown");
    expect(document.activeElement).toBe(trigger("danger"));
    const edge = key(trigger("danger"), "ArrowDown");
    expect(document.activeElement).toBe(trigger("danger"));
    expect(edge.defaultPrevented).toBe(false);

    key(trigger("danger"), "Home");
    expect(document.activeElement).toBe(trigger("general"));
    key(trigger("general"), "End");
    expect(document.activeElement).toBe(trigger("danger"));
  });

  it("Enter and Space toggle once and movement keys never open panels", () => {
    const { accordion, trigger, reports } = renderAccordion({ animate: false });
    trigger("general").focus();

    key(trigger("general"), "Enter");
    expect(accordion.values()).toEqual(["general"]);
    key(trigger("general"), " ");
    expect(accordion.values()).toEqual([]);
    expect(reports).toEqual([["general"], []]);

    key(trigger("general"), "ArrowDown");
    expect(accordion.values()).toEqual([]);
    expect(document.activeElement).toBe(trigger("advanced"));
  });

  it("disabled triggers cannot open, close or receive the tab stop", () => {
    const { accordion, trigger, reports } = renderAccordion({ defaultValue: ["general"] });

    click(trigger("disabled"));
    key(trigger("general"), "ArrowDown");

    expect(accordion.values()).toEqual(["general"]);
    expect(reports).toEqual([]);
    expect(trigger("disabled").tabIndex).toBe(-1);
    expect(document.activeElement).not.toBe(trigger("disabled"));
  });

  it("an unmounted panel starts opening on the refresh that adopts it", () => {
    const { accordion, trigger, panel } = renderAccordion();

    click(trigger("general"));
    expect(accordion.isOpen("general")).toBe(true);
    expect(accordion.presence("general").phase).toBe("opening");
    expect(panel("general").hasAttribute("hidden")).toBe(false);

    vi.advanceTimersByTime(250);
    expect(accordion.presence("general").phase).toBe("open");
  });

  it("closing a kept panel passes through an inert closing phase before hidden closed", () => {
    const { accordion, trigger, panel } = renderAccordion({
      defaultValue: ["general"],
      keepMounted: true,
    });

    click(trigger("general"));
    expect(accordion.presence("general").phase).toBe("closing");
    expect(panel("general").getAttribute("data-state")).toBe("closed");
    expect(panel("general").hasAttribute("hidden")).toBe(false);
    expect(panel("general").hasAttribute("inert")).toBe(true);

    vi.advanceTimersByTime(250);
    expect(accordion.presence("general").phase).toBe("closed");
    expect(panel("general").hasAttribute("hidden")).toBe(true);
    expect(panel("general").hasAttribute("inert")).toBe(true);
  });

  it("a host re-render moves the settle wait to the replacement panel instead of finishing early", () => {
    const { accordion, trigger, renderNow } = renderAccordion({
      defaultValue: ["general"],
      keepMounted: true,
    });

    click(trigger("general"));
    expect(accordion.presence("general").phase).toBe("closing");
    vi.advanceTimersByTime(100);
    renderNow();
    vi.advanceTimersByTime(100);
    expect(accordion.presence("general").phase).toBe("closing");
    vi.advanceTimersByTime(150);
    expect(accordion.presence("general").phase).toBe("closed");
  });

  it("opening a kept panel passes through opening and reopening cancels the exit", () => {
    const { accordion, trigger, panel } = renderAccordion({
      defaultValue: ["general"],
      keepMounted: true,
    });

    click(trigger("advanced"));
    expect(accordion.presence("advanced").phase).toBe("opening");
    expect(panel("advanced").hasAttribute("hidden")).toBe(false);
    vi.advanceTimersByTime(250);
    expect(accordion.presence("advanced").phase).toBe("open");

    click(trigger("advanced"));
    expect(accordion.presence("advanced").phase).toBe("closing");
    click(trigger("advanced"));
    expect(accordion.presence("advanced").phase).toBe("opening");
    vi.advanceTimersByTime(250);
    expect(accordion.presence("advanced").phase).toBe("open");
    expect(panel("advanced").hasAttribute("hidden")).toBe(false);
  });

  it("animate false skips intermediate phases even when panels are kept mounted", () => {
    const { accordion, trigger, panel } = renderAccordion({ keepMounted: true, animate: false });

    click(trigger("general"));
    expect(accordion.presence("general").phase).toBe("open");
    click(trigger("general"));
    expect(accordion.presence("general").phase).toBe("closed");
    expect(panel("general").hasAttribute("hidden")).toBe(true);
  });

  it("refreshing an unchanged controlled value does not restart a settle wait", () => {
    const host = renderAccordion({ controlled: [], keepMounted: true });
    host.setControlled(["general"]);
    expect(host.accordion.presence("general").phase).toBe("opening");
    vi.advanceTimersByTime(100);
    host.accordion.refresh();
    vi.advanceTimersByTime(150);
    expect(host.accordion.presence("general").phase).toBe("open");
  });

  it("restores focus after host re-renders replace the focused trigger, but does not steal it back", () => {
    const { trigger, renderNow } = renderAccordion();
    const outside = document.createElement("button");
    outside.textContent = "outside";
    document.body.append(outside);

    trigger("advanced").focus();
    expect(document.activeElement).toBe(trigger("advanced"));
    renderNow();
    expect(document.activeElement).toBe(trigger("advanced"));

    outside.focus();
    renderNow();
    expect(document.activeElement).toBe(outside);
  });

  it("adopts dynamically added triggers and panels on refresh", () => {
    const { root, accordion } = renderAccordion();
    const item = document.createElement("div");
    item.innerHTML = `
      <button data-accordion-trigger data-value="extra">Extra</button>
      <div data-accordion-panel data-value="extra">Extra panel</div>
    `;
    root.append(item);
    accordion.refresh();

    expect(accordion.focus("extra")).toBe(true);
    accordion.setValue(["extra"]);
    accordion.refresh();
    expect(accordion.values()).toEqual(["extra"]);
    expect(root.querySelector<HTMLElement>('[data-accordion-trigger][data-value="extra"]')?.getAttribute("aria-expanded")).toBe("true");

    item.remove();
    accordion.refresh();
    expect(accordion.closeAll()).toBe(true);
    expect(accordion.values()).toEqual([]);
  });

  it("dispose removes click, keyboard and pending presence ownership", () => {
    const { accordion, trigger, reports } = renderAccordion({ keepMounted: true });
    accordion.dispose();

    click(trigger("general"));
    key(trigger("general"), "ArrowDown");
    vi.advanceTimersByTime(250);

    expect(reports).toEqual([]);
    expect(accordion.values()).toEqual([]);
    expect(document.activeElement).not.toBe(trigger("advanced"));
  });
});
