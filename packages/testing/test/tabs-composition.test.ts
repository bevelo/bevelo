// Composition proof: account settings tabs with no primitive. The host owns the
// markup and panel mounting; bindTabs owns selection, the one tab stop, APG keys,
// automatic/manual activation and tab/panel relationships.

import { bindTabs } from "@bevelo/core";
import type { TabsBindingOptions } from "@bevelo/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const values = ["general", "disabled", "billing", "danger"] as const;

function key(target: Element, keyName: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function click(target: Element): void {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
}

function renderTabs(options: TabsBindingOptions & {
  readonly keepPanelsMounted?: boolean;
  readonly initialSelected?: string;
} = {}) {
  const { keepPanelsMounted = true, initialSelected = "general", ...bindingOptions } = options;
  const root = document.createElement("div");
  const list = document.createElement("div");
  list.setAttribute("data-tabs-list", "");
  root.append(list);
  const tabs: HTMLButtonElement[] = [];
  for (const value of values) {
    const tab = document.createElement("button");
    tab.setAttribute("data-tabs-tab", "");
    tab.setAttribute("data-value", value);
    tab.textContent = value;
    if (value === "disabled") tab.setAttribute("aria-disabled", "true");
    list.append(tab);
    tabs.push(tab);
  }
  const panels = new Map<string, HTMLElement>();
  const renderPanels = (selected: string): void => {
    for (const panel of panels.values()) panel.remove();
    panels.clear();
    for (const value of values) {
      if (!keepPanelsMounted && value !== selected) continue;
      const panel = document.createElement("section");
      panel.setAttribute("data-tabs-panel", "");
      panel.setAttribute("data-value", value);
      panel.textContent = `${value} panel`;
      root.append(panel);
      panels.set(value, panel);
    }
  };
  renderPanels(initialSelected);
  document.body.append(root);
  const behavior = bindTabs(root, bindingOptions);
  return { root, list, tabs, panels, behavior, renderPanels };
}

afterEach(() => {
  document.body.innerHTML = "";
  document.dir = "";
});

describe("tabs composition", () => {
  it("writes tablist, tabs, panels and the initial fallback selection", () => {
    const { list, tabs, panels, behavior } = renderTabs();

    expect(behavior.selectedValue()).toBe("general");
    expect(list.getAttribute("role")).toBe("tablist");
    expect(list.hasAttribute("aria-orientation")).toBe(false);
    expect(tabs[0]?.getAttribute("role")).toBe("tab");
    expect(tabs[0]?.getAttribute("aria-selected")).toBe("true");
    expect(tabs[0]?.getAttribute("tabindex")).toBe("0");
    expect(tabs[1]?.getAttribute("aria-disabled")).toBe("true");
    expect(tabs[2]?.getAttribute("tabindex")).toBe("-1");
    const panel = panels.get("general");
    expect(panel?.getAttribute("role")).toBe("tabpanel");
    expect(panel?.hidden).toBe(false);
    expect(panel?.getAttribute("aria-labelledby")).toBe(tabs[0]?.id);
    expect(tabs[0]?.getAttribute("aria-controls")).toBe(panel?.id);
    expect(panels.get("billing")?.hidden).toBe(true);
  });

  it("click selects, reports once and updates both tab and panel facts", () => {
    const onChange = vi.fn();
    const { tabs, panels, behavior } = renderTabs({ onChange });

    click(tabs[2] as Element);
    expect(behavior.selectedValue()).toBe("billing");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("billing");
    expect(tabs[2]?.getAttribute("aria-selected")).toBe("true");
    expect(tabs[2]?.getAttribute("tabindex")).toBe("0");
    expect(tabs[0]?.getAttribute("tabindex")).toBe("-1");
    expect(panels.get("billing")?.hidden).toBe(false);
    expect(panels.get("general")?.hidden).toBe(true);
  });

  it("automatic activation moves focus and selection with wrapping arrows", () => {
    const { tabs, behavior } = renderTabs();

    tabs[0]?.focus();
    key(tabs[0] as Element, "ArrowRight");
    expect(document.activeElement).toBe(tabs[2]);
    expect(behavior.selectedValue()).toBe("billing");
    key(tabs[2] as Element, "ArrowRight");
    key(tabs[3] as Element, "ArrowRight");
    expect(document.activeElement).toBe(tabs[0]);
    expect(behavior.selectedValue()).toBe("general");
    key(tabs[0] as Element, "ArrowLeft");
    expect(document.activeElement).toBe(tabs[3]);
    expect(behavior.selectedValue()).toBe("danger");
    expect(tabs[3]?.getAttribute("data-activation-direction")).toBe("right");
  });

  it("horizontal arrows honor right-to-left reading direction", () => {
    const { list, tabs, behavior } = renderTabs();
    list.dir = "rtl";

    tabs[0]?.focus();
    key(tabs[0] as Element, "ArrowLeft");
    expect(document.activeElement).toBe(tabs[2]);
    expect(behavior.selectedValue()).toBe("billing");
    key(tabs[2] as Element, "ArrowRight");
    expect(document.activeElement).toBe(tabs[0]);
    expect(behavior.selectedValue()).toBe("general");
  });

  it("vertical activation uses vertical arrows and direction facts", () => {
    const { list, tabs, behavior } = renderTabs({ orientation: "vertical" });

    expect(list.getAttribute("aria-orientation")).toBe("vertical");
    tabs[0]?.focus();
    key(tabs[0] as Element, "ArrowRight");
    expect(document.activeElement).toBe(tabs[0]);
    key(tabs[0] as Element, "ArrowDown");
    expect(document.activeElement).toBe(tabs[2]);
    expect(behavior.selectedValue()).toBe("billing");
    expect(tabs[2]?.getAttribute("data-activation-direction")).toBe("down");
  });

  it("manual activation moves focus without selecting until Enter or Space", () => {
    const { tabs, behavior } = renderTabs({ activationMode: "manual" });

    tabs[0]?.focus();
    key(tabs[0] as Element, "ArrowRight");
    expect(document.activeElement).toBe(tabs[2]);
    expect(behavior.selectedValue()).toBe("general");
    expect(tabs[2]?.getAttribute("tabindex")).toBe("0");
    key(tabs[2] as Element, "Enter");
    expect(behavior.selectedValue()).toBe("billing");

    key(tabs[2] as Element, "End");
    expect(behavior.selectedValue()).toBe("billing");
    key(tabs[3] as Element, " ");
    expect(behavior.selectedValue()).toBe("danger");
  });

  it("Home and End move to enabled ends and skip disabled tabs", () => {
    const { tabs, behavior } = renderTabs();

    tabs[0]?.focus();
    key(tabs[0] as Element, "End");
    expect(document.activeElement).toBe(tabs[3]);
    expect(behavior.selectedValue()).toBe("danger");
    key(tabs[3] as Element, "Home");
    expect(document.activeElement).toBe(tabs[0]);
    expect(behavior.selectedValue()).toBe("general");
  });

  it("controlled selection reports rejection and applies only after the host accepts", () => {
    let value: string | undefined = "general";
    const reports: string[] = [];
    const { tabs, behavior } = renderTabs({
      value: () => value,
      onChange: (next) => reports.push(next),
    });

    click(tabs[2] as Element);
    expect(reports).toEqual(["billing"]);
    expect(behavior.selectedValue()).toBe("general");
    expect(tabs[2]?.getAttribute("aria-selected")).toBe("false");
    expect(tabs[2]?.getAttribute("tabindex")).toBe("0");

    value = "billing";
    behavior.refresh();
    expect(behavior.selectedValue()).toBe("billing");
    expect(tabs[2]?.getAttribute("aria-selected")).toBe("true");
  });

  it("a controlled value naming no enabled tab selects nothing but keeps a way in", () => {
    const { tabs, behavior } = renderTabs({ value: "missing" });

    expect(behavior.selectedValue()).toBeUndefined();
    expect(tabs.every((tab) => tab.getAttribute("aria-selected") === "false")).toBe(true);
    expect(tabs[0]?.getAttribute("tabindex")).toBe("0");
  });

  it("unmounted inactive panels remove aria-controls instead of dangling", () => {
    const { tabs, panels, behavior, renderPanels } = renderTabs({ keepPanelsMounted: false });

    expect(panels.has("billing")).toBe(false);
    expect(tabs[2]?.hasAttribute("aria-controls")).toBe(false);
    tabs[0]?.focus();
    key(tabs[0] as Element, "ArrowRight");
    expect(behavior.selectedValue()).toBe("billing");
    renderPanels("billing");
    behavior.refresh();
    expect(tabs[2]?.getAttribute("aria-controls")).toBe(panels.get("billing")?.id);
    expect(panels.get("billing")?.hidden).toBe(false);
  });

  it("disabled tabs and a disabled tablist consume clicks instead of selecting", () => {
    const onChange = vi.fn();
    const hostClick = vi.fn();
    const { root, tabs, behavior } = renderTabs({ onChange });
    root.addEventListener("click", hostClick);

    click(tabs[1] as Element);
    expect(behavior.selectedValue()).toBe("general");
    expect(onChange).not.toHaveBeenCalled();
    expect(hostClick).not.toHaveBeenCalled();

    const disabledRoot = renderTabs({ disabled: true, onChange });
    disabledRoot.root.addEventListener("click", hostClick);
    click(disabledRoot.tabs[0] as Element);
    expect(disabledRoot.behavior.selectedValue()).toBeUndefined();
    expect(onChange).not.toHaveBeenCalled();
    expect(disabledRoot.tabs.every((tab) => tab.getAttribute("tabindex") === "-1")).toBe(true);
  });

  it("focus continuity survives host re-rendering the focused tab", () => {
    const { list, tabs, behavior } = renderTabs({ activationMode: "manual" });

    tabs[0]?.focus();
    key(tabs[0] as Element, "ArrowRight");
    expect(document.activeElement).toBe(tabs[2]);
    const replacement = document.createElement("button");
    replacement.setAttribute("data-tabs-tab", "");
    replacement.setAttribute("data-value", "billing");
    replacement.textContent = "billing";
    tabs[2]?.replaceWith(replacement);
    expect(document.activeElement).toBe(document.body);
    behavior.refresh();
    expect(document.activeElement).toBe(replacement);
    expect(behavior.focusedValue()).toBe("billing");
    expect(list.contains(replacement)).toBe(true);
  });

  it("does not pull focus back after the user explicitly leaves the tablist", () => {
    const { tabs, behavior } = renderTabs({ activationMode: "manual" });
    const outside = document.createElement("button");
    document.body.append(outside);

    tabs[0]?.focus();
    key(tabs[0] as Element, "ArrowRight");
    outside.focus();
    const replacement = tabs[2]?.cloneNode(true) as HTMLElement;
    tabs[2]?.replaceWith(replacement);
    outside.focus();
    behavior.refresh();
    expect(document.activeElement).toBe(outside);
    expect(replacement.isConnected).toBe(true);
  });


  it("nested tabs inside a panel keep their own scope", () => {
    const { root, tabs, panels, behavior } = renderTabs();
    const panel = panels.get("general");
    const nested = document.createElement("div");
    nested.innerHTML = `
      <div data-tabs-list>
        <button data-tabs-tab data-value="nested-a">nested a</button>
        <button data-tabs-tab data-value="nested-b">nested b</button>
      </div>
      <section data-tabs-panel data-value="nested-a">nested a panel</section>
      <section data-tabs-panel data-value="nested-b">nested b panel</section>
    `;
    panel?.append(nested);
    const nestedBehavior = bindTabs(nested, { defaultValue: "nested-a" });
    behavior.refresh();

    expect(tabs.map((tab) => tab.getAttribute("role"))).toEqual(["tab", "tab", "tab", "tab"]);
    expect(root.querySelectorAll('[data-value="nested-a"][role="tab"]')).toHaveLength(1);
    expect(nestedBehavior.selectedValue()).toBe("nested-a");
    expect(panels.get("general")?.hidden).toBe(false);
    expect(nested.querySelector('section[data-value="nested-a"]')?.hasAttribute("hidden")).toBe(false);
    expect(nested.querySelector('section[data-value="nested-b"]')?.hasAttribute("hidden")).toBe(true);
    expect(nested.querySelector('[data-value="nested-b"]')?.getAttribute("aria-selected")).toBe("false");

    const nestedTabs = [...nested.querySelectorAll("button")];
    nestedTabs[0]?.focus();
    key(nestedTabs[0] as Element, "ArrowRight");
    expect(nestedBehavior.selectedValue()).toBe("nested-b");
    expect(behavior.selectedValue()).toBe("general");
    nestedBehavior.dispose();
  });

  it("setValue replaces only uncontrolled state without reporting a gesture", () => {
    const onChange = vi.fn();
    const { behavior, tabs } = renderTabs({ onChange });

    behavior.setValue("danger");
    expect(behavior.selectedValue()).toBe("danger");
    expect(onChange).not.toHaveBeenCalled();
    expect(tabs[3]?.getAttribute("aria-selected")).toBe("true");
  });

  it("dispose removes keyboard and click ownership", () => {
    const onChange = vi.fn();
    const { tabs, behavior } = renderTabs({ onChange });
    behavior.dispose();

    tabs[0]?.focus();
    key(tabs[0] as Element, "ArrowRight");
    click(tabs[2] as Element);
    expect(behavior.selectedValue()).toBe("general");
    expect(onChange).not.toHaveBeenCalled();
  });
});
