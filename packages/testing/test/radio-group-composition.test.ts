// Composition proof: a notification-preference radio group with no primitive.
// The host owns rows, labels and indicators; bindRadioGroup owns one selection,
// the tab stop, APG keys and radio ARIA.

import { bindRadioGroup } from "@bevelo/core";
import type { RadioGroupBindingOptions } from "@bevelo/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const values = ["all", "disabled", "mentions", "none"] as const;

function key(target: Element, keyName: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function click(target: Element): void {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
}

function renderGroup(options: RadioGroupBindingOptions = {}) {
  const root = document.createElement("div");
  root.setAttribute("data-radio-group", "");
  const rows: HTMLElement[] = [];
  const radios: HTMLElement[] = [];
  for (const value of values) {
    const row = document.createElement("div");
    row.setAttribute("data-radio-item", "");
    row.setAttribute("data-value", value);
    const radio = document.createElement("span");
    radio.setAttribute("data-radio", "");
    radio.setAttribute("data-value", value);
    if (value === "disabled") radio.setAttribute("aria-disabled", "true");
    const text = document.createElement("span");
    text.textContent = value;
    row.append(radio, text);
    root.append(row);
    rows.push(row);
    radios.push(radio);
  }
  document.body.append(root);
  const behavior = bindRadioGroup(root, options);
  return { root, rows, radios, behavior };
}

afterEach(() => {
  document.body.innerHTML = "";
  document.dir = "";
});

describe("radio-group composition", () => {
  it("writes radiogroup and radio facts with one tab stop and no initial selection", () => {
    const { root, rows, radios, behavior } = renderGroup();

    expect(root.getAttribute("role")).toBe("radiogroup");
    expect(root.getAttribute("data-orientation")).toBe("vertical");
    expect(behavior.value()).toBe("");
    expect(radios[0]?.getAttribute("role")).toBe("radio");
    expect(radios[0]?.getAttribute("aria-checked")).toBe("false");
    expect(radios[0]?.getAttribute("tabindex")).toBe("0");
    expect(radios[1]?.getAttribute("aria-disabled")).toBe("true");
    expect(radios[1]?.getAttribute("tabindex")).toBe("-1");
    expect(rows[0]?.getAttribute("data-state")).toBe("unchecked");
  });

  it("clicking the row selects the contained radio and focuses the control", () => {
    const onChange = vi.fn();
    const { rows, radios, behavior } = renderGroup({ onChange });

    click(rows[2]?.lastElementChild as Element);
    expect(behavior.value()).toBe("mentions");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("mentions");
    expect(document.activeElement).toBe(radios[2]);
    expect(radios[2]?.getAttribute("aria-checked")).toBe("true");
    expect(rows[2]?.getAttribute("data-state")).toBe("checked");
    expect(radios[2]?.getAttribute("tabindex")).toBe("0");
  });

  it("vertical arrows move and select, skipping disabled radios and wrapping", () => {
    const { radios, behavior } = renderGroup();

    radios[0]?.focus();
    key(radios[0] as Element, "ArrowDown");
    expect(document.activeElement).toBe(radios[2]);
    expect(behavior.value()).toBe("mentions");
    key(radios[2] as Element, "ArrowDown");
    expect(document.activeElement).toBe(radios[3]);
    expect(behavior.value()).toBe("none");
    key(radios[3] as Element, "ArrowDown");
    expect(document.activeElement).toBe(radios[0]);
    expect(behavior.value()).toBe("all");
    key(radios[0] as Element, "ArrowUp");
    expect(document.activeElement).toBe(radios[3]);
    expect(behavior.value()).toBe("none");
  });

  it("loop false stops arrows at the enabled ends", () => {
    const { radios, behavior } = renderGroup({ loop: false });

    radios[0]?.focus();
    key(radios[0] as Element, "ArrowUp");
    expect(document.activeElement).toBe(radios[0]);
    expect(behavior.value()).toBe("all");
    key(radios[0] as Element, "End");
    key(radios[3] as Element, "ArrowDown");
    expect(document.activeElement).toBe(radios[3]);
    expect(behavior.value()).toBe("none");
  });

  it("horizontal arrows honor rtl while vertical keys are ignored", () => {
    const { root, radios, behavior } = renderGroup({ orientation: "horizontal" });
    root.dir = "rtl";

    radios[0]?.focus();
    key(radios[0] as Element, "ArrowDown");
    expect(document.activeElement).toBe(radios[0]);
    key(radios[0] as Element, "ArrowLeft");
    expect(document.activeElement).toBe(radios[2]);
    expect(behavior.value()).toBe("mentions");
    key(radios[2] as Element, "ArrowRight");
    expect(document.activeElement).toBe(radios[0]);
    expect(behavior.value()).toBe("all");
  });

  it("Home and End move the tab stop without selecting", () => {
    const { radios, behavior } = renderGroup();

    radios[0]?.focus();
    key(radios[0] as Element, "End");
    expect(document.activeElement).toBe(radios[3]);
    expect(behavior.value()).toBe("");
    key(radios[3] as Element, "Home");
    expect(document.activeElement).toBe(radios[0]);
    expect(behavior.value()).toBe("");
  });

  it("Space selects the radio carrying the tab stop", () => {
    const { radios, behavior } = renderGroup();

    radios[0]?.focus();
    key(radios[0] as Element, "End");
    key(radios[3] as Element, " ");
    expect(behavior.value()).toBe("none");
    expect(radios[3]?.getAttribute("aria-checked")).toBe("true");
  });

  it("readOnly moves focus but refuses selection changes", () => {
    const onChange = vi.fn();
    const { rows, radios, behavior } = renderGroup({ readOnly: true, onChange });

    radios[0]?.focus();
    key(radios[0] as Element, "ArrowDown");
    expect(document.activeElement).toBe(radios[2]);
    expect(behavior.value()).toBe("");
    expect(onChange).not.toHaveBeenCalled();
    click(rows[2] as Element);
    expect(document.activeElement).toBe(radios[2]);
    expect(behavior.value()).toBe("");
    expect(radios[2]?.getAttribute("aria-readonly")).toBe("true");
  });

  it("controlled selection reports rejection and applies only after host acceptance", () => {
    let value: string | undefined = "all";
    const reports: string[] = [];
    const { radios, behavior } = renderGroup({
      value: () => value,
      onChange: (next) => reports.push(next),
    });

    radios[0]?.focus();
    key(radios[0] as Element, "ArrowDown");
    expect(reports).toEqual(["mentions"]);
    expect(behavior.value()).toBe("all");
    expect(document.activeElement).toBe(radios[2]);
    expect(radios[2]?.getAttribute("aria-checked")).toBe("false");

    value = "mentions";
    behavior.refresh();
    expect(behavior.value()).toBe("mentions");
    expect(radios[2]?.getAttribute("aria-checked")).toBe("true");
  });

  it("disabled groups and radios consume clicks without selecting or focusing", () => {
    const hostClick = vi.fn();
    const { root, rows, behavior } = renderGroup();
    root.addEventListener("click", hostClick);

    click(rows[1] as Element);
    expect(behavior.value()).toBe("");
    expect(hostClick).not.toHaveBeenCalled();

    const disabledGroup = renderGroup({ disabled: true, defaultValue: "all" });
    expect(disabledGroup.behavior.value()).toBe("all");
    expect(disabledGroup.radios.every((radio) => radio.getAttribute("tabindex") === "-1")).toBe(true);
    click(disabledGroup.rows[0] as Element);
    expect(document.activeElement).not.toBe(disabledGroup.radios[0]);
  });

  it("invalid and group readonly facts propagate to group and controls", () => {
    const { root, radios } = renderGroup({ invalid: true, readOnly: true });

    expect(root.getAttribute("aria-invalid")).toBe("true");
    expect(root.getAttribute("aria-readonly")).toBe("true");
    expect(radios[0]?.getAttribute("aria-invalid")).toBe("true");
    expect(radios[0]?.getAttribute("aria-readonly")).toBe("true");
    expect(radios[0]?.hasAttribute("data-invalid")).toBe(true);
  });

  it("focus continuity survives host re-rendering the focused control", () => {
    const { radios, behavior } = renderGroup();

    radios[0]?.focus();
    key(radios[0] as Element, "ArrowDown");
    expect(document.activeElement).toBe(radios[2]);
    const replacement = radios[2]?.cloneNode(true) as HTMLElement;
    radios[2]?.replaceWith(replacement);
    expect(document.activeElement).toBe(document.body);
    behavior.refresh();
    expect(document.activeElement).toBe(replacement);
    expect(behavior.focusedValue()).toBe("mentions");
  });

  it("does not pull focus back after the user explicitly leaves the group", () => {
    const { radios, behavior } = renderGroup();
    const outside = document.createElement("button");
    document.body.append(outside);

    radios[0]?.focus();
    key(radios[0] as Element, "ArrowDown");
    outside.focus();
    const replacement = radios[2]?.cloneNode(true) as HTMLElement;
    radios[2]?.replaceWith(replacement);
    behavior.refresh();
    expect(document.activeElement).toBe(outside);
  });

  it("nested radio groups keep independent scopes", () => {
    const { root, rows, radios, behavior } = renderGroup();
    const nested = document.createElement("div");
    nested.setAttribute("data-radio-group", "");
    nested.innerHTML = `
      <div data-radio-item data-value="nested-a"><span data-radio data-value="nested-a"></span>a</div>
      <div data-radio-item data-value="nested-b"><span data-radio data-value="nested-b"></span>b</div>
    `;
    rows[0]?.append(nested);
    const nestedBehavior = bindRadioGroup(nested, { defaultValue: "nested-a" });
    behavior.refresh();

    expect(behavior.value()).toBe("");
    expect(radios[0]?.getAttribute("aria-checked")).toBe("false");
    expect(nestedBehavior.value()).toBe("nested-a");
    const nestedRadios = [...nested.querySelectorAll<HTMLElement>("[data-radio]")];
    nestedRadios[0]?.focus();
    key(nestedRadios[0] as Element, "ArrowDown");
    expect(nestedBehavior.value()).toBe("nested-b");
    expect(behavior.value()).toBe("");
    expect(root.contains(nested)).toBe(true);
    nestedBehavior.dispose();
  });

  it("setValue replaces only uncontrolled state and dispose removes ownership", () => {
    const onChange = vi.fn();
    const { radios, behavior } = renderGroup({ onChange });

    behavior.setValue("none");
    expect(behavior.value()).toBe("none");
    expect(onChange).not.toHaveBeenCalled();
    behavior.dispose();
    radios[0]?.focus();
    key(radios[0] as Element, "ArrowDown");
    expect(behavior.value()).toBe("none");
    expect(onChange).not.toHaveBeenCalled();
  });
});
