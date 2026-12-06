// The element distribution, end to end.
//
// Two kinds of test live here. The first is the table: all twenty-one tags register,
// the observed attributes are the ones the schema declares, and the events are
// the ones the callbacks report — those lists are data, so the data is what is
// asserted. The second is behaviour: seven components are driven through
// their element (button, switch, input, slider, checkbox, dialog, toggle), and
// each one proves a different row of the mapping — a boolean by presence, a
// `data<number>`, a `data<boolean>`, a number, a list, and a report with two
// arguments.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  UiAccordionElement,
  UiAvatarElement,
  UiButtonElement,
  UiCheckboxElement,
  UiDialogElement,
  UiFieldElement,
  UiInputElement,
  UiMenuElement,
  UiMeterElement,
  UiPopoverElement,
  UiProgressElement,
  UiSelectElement,
  UiSeparatorElement,
  UiSheetElement,
  UiSliderElement,
  UiSwitchElement,
  UiTabsElement,
  UiTextareaElement,
  UiToastElement,
  UiToggleElement,
  UiTooltipElement,
} from "../src/elements";

const ELEMENTS = [
  UiAccordionElement,
  UiAvatarElement,
  UiButtonElement,
  UiCheckboxElement,
  UiDialogElement,
  UiFieldElement,
  UiInputElement,
  UiMenuElement,
  UiMeterElement,
  UiPopoverElement,
  UiProgressElement,
  UiSelectElement,
  UiSeparatorElement,
  UiSheetElement,
  UiSliderElement,
  UiSwitchElement,
  UiTabsElement,
  UiTextareaElement,
  UiToastElement,
  UiToggleElement,
  UiTooltipElement,
];

function mount(tag: string, attributes: Record<string, string> = {}): HTMLElement {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  document.body.append(element);
  flush();
  return element;
}

function query<Element_ extends Element>(
  root: ParentNode,
  selector: string,
  expected: new (...args: never[]) => Element_,
): Element_ {
  const found = root.querySelector(selector);
  if (!(found instanceof expected)) {
    throw new Error("missing " + selector);
  }
  return found;
}

/** The detail a CustomEvent carried, typed for assertions. */
function detailsOf(element: HTMLElement, name: string): unknown[] {
  const seen: unknown[] = [];
  element.addEventListener(name, (event) => {
    seen.push((event as CustomEvent).detail);
  });
  return seen;
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("the generated table", () => {
  it("registers twenty-one tags, one class each", () => {
    expect(ELEMENTS).toHaveLength(21);
    for (const definition of ELEMENTS) {
      expect(definition.tag.startsWith("bevelo-")).toBe(true);
      expect(customElements.get(definition.tag)).toBe(definition);
    }
  });

  it("watches exactly the attributes the generated bindings list", () => {
    expect([...UiButtonElement.observedAttributes]).toEqual([
      "disabled",
      "focusable-when-disabled",
      "type",
      "variant",
      "label",
      "composed",
      "content-slot",
    ]);
    expect([...UiMeterElement.observedAttributes]).toContain("optimum");
    expect([...UiProgressElement.observedAttributes]).toContain("value");
    expect([...UiSliderElement.observedAttributes]).toContain("step");
  });

  it("keeps a prop with no string form off the attribute channel", () => {
    expect([...UiMenuElement.observedAttributes]).not.toContain("items");
    expect([...UiMenuElement.observedAttributes]).not.toContain("anchor");
    expect([...UiButtonElement.observedAttributes]).not.toContain("children");
    expect([...UiSelectElement.observedAttributes]).not.toContain("options");
  });

  it("publishes the events its callbacks become", () => {
    expect(UiButtonElement.events).toEqual({ onClick: "bevelo-click" });
    expect(UiMenuElement.events).toEqual({ onSelect: "bevelo-select", onOpenChange: "bevelo-open-change" });
    expect(UiInputElement.events).toEqual({
      onChange: "bevelo-change",
      onEnter: "bevelo-enter",
      onClear: "bevelo-clear",
    });
    expect(UiProgressElement.events).toEqual({});
    expect(UiMeterElement.events).toEqual({});
  });

  it("renders every element's server markup without a live component", () => {
    for (const definition of ELEMENTS) {
      const markup = definition.render({});
      expect(markup.startsWith("<" + definition.tag)).toBe(true);
      expect(markup.endsWith("</" + definition.tag + ">")).toBe(true);
    }
  });
});

describe("button: a boolean attribute and a report", () => {
  it("maps presence to the prop and reflects a property back onto the attribute", () => {
    const element = mount("bevelo-button", { label: "Save" }) as InstanceType<typeof UiButtonElement>;
    const inner = query(element, "button", HTMLButtonElement);
    expect(inner.textContent).toBe("Save");
    expect(inner.getAttribute("data-state")).toBe("idle");

    element.setAttribute("disabled", "");
    flush();
    expect(element.disabled).toBe(true);
    expect(inner.getAttribute("data-state")).toBe("disabled");

    element.disabled = false;
    flush();
    expect(element.hasAttribute("disabled")).toBe(false);
    expect(inner.getAttribute("data-state")).toBe("idle");
  });

  it("reflects a camelCase prop under its kebab-case attribute", () => {
    const element = mount("bevelo-button", { disabled: "" }) as InstanceType<typeof UiButtonElement>;
    element.focusableWhenDisabled = true;
    const inner = query(element, "button", HTMLButtonElement);
    expect(element.getAttribute("focusable-when-disabled")).toBe("");
    flush();
    expect(inner.hasAttribute("disabled")).toBe(false);
    expect(inner.getAttribute("aria-disabled")).toBe("true");
  });

  it("reports a press as a bevelo-click whose detail is the call's arguments", () => {
    const element = mount("bevelo-button") as InstanceType<typeof UiButtonElement>;
    const details = detailsOf(element, "bevelo-click");
    const onClick = vi.fn();
    element.onClick = onClick;

    query(element, "button", HTMLButtonElement).click();
    flush();

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(details).toHaveLength(1);
    const detail = details[0];
    expect(Array.isArray(detail)).toBe(true);
    const args = detail as [Event, { source: string }];
    expect(args[0]).toBeInstanceOf(Event);
    expect(args[1].source).toBe("mouse");
  });

  it("delivers one update per write: the reflected attribute does not re-enter", () => {
    const element = mount("bevelo-button") as InstanceType<typeof UiButtonElement>;
    const update = vi.spyOn(element.instance, "update");
    element.disabled = true;
    expect(update).toHaveBeenCalledTimes(1);
    element.setAttribute("label", "Changed");
    expect(update).toHaveBeenCalledTimes(2);
    element.setAttribute("data-unknown", "ignored");
    expect(update).toHaveBeenCalledTimes(2);
  });
});

describe("switch: a data<boolean> prop", () => {
  it("reads checked by presence and reports the toggle", () => {
    const element = mount("bevelo-switch", { checked: "" }) as InstanceType<typeof UiSwitchElement>;
    const control = query(element, "[role=switch]", HTMLElement);
    expect(control.getAttribute("role")).toBe("switch");
    expect(control.getAttribute("aria-checked")).toBe("true");
    expect(element.checked).toBe(true);

    const details = detailsOf(element, "bevelo-change");
    control.click();
    flush();

    // The detail is the value and the change details.
    expect(details).toEqual([[false, expect.objectContaining({ reason: "press" })]]);
    // The host owns the value: the component reports and does not flip alone.
    expect(control.getAttribute("aria-checked")).toBe("true");

    element.checked = false;
    expect(element.hasAttribute("checked")).toBe(false);
    element.remove();
    flush();
  });
});

describe("input: a text prop and the namespaced report", () => {
  it("reads value and placeholder, reports typing, and cannot be confused with the native event", () => {
    const element = mount("bevelo-input", { placeholder: "Type" }) as InstanceType<typeof UiInputElement>;
    const input = query(element, "input", HTMLInputElement);
    expect(input.getAttribute("placeholder")).toBe("Type");

    const reports = detailsOf(element, "bevelo-change");
    const natives = detailsOf(element, "input");

    input.value = "typed";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    flush();

    expect(reports).toEqual([["typed", expect.objectContaining({ reason: "input-change" })]]);
    // The inner control's own `input` event reaches the host too, with no
    // detail at all (it is the browser's event, not a report). An unnamespaced
    // name would have made one host listener answer two different things;
    // `bevelo-change` is only the kit's report.
    expect(natives).toEqual([undefined]);
    expect(element.instance.api.value()).toBe("typed");
  });

  it("reflects a property onto the attribute the markup channel reads", () => {
    const element = mount("bevelo-input") as InstanceType<typeof UiInputElement>;
    element.value = "set";
    expect(element.getAttribute("value")).toBe("set");
    flush();
    expect(query(element, "input", HTMLInputElement).value).toBe("set");
  });

  it("snaps a controlled value back until the host accepts the report", () => {
    const element = mount("bevelo-input", { value: "start" }) as InstanceType<typeof UiInputElement>;
    const input = query(element, "input", HTMLInputElement);
    const reports = detailsOf(element, "bevelo-change");
    expect(input.value).toBe("start");

    input.value = "typed";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    flush();

    // Controlled: the host heard the report and did not take it, so the value
    // the prop declares is put back, and the caret jumps no further than it must.
    expect(reports).toEqual([["typed", expect.objectContaining({ reason: "input-change" })]]);
    expect(input.value).toBe("start");

    element.value = "typed";
    flush();
    expect(element.getAttribute("value")).toBe("typed");
    expect(input.value).toBe("typed");
  });
});

describe("slider: a number attribute and a number report", () => {
  it("reads numbers, falls back to the default for junk, and reports a step", () => {
    const element = mount("bevelo-slider", { min: "10", max: "90", step: "5" }) as InstanceType<
      typeof UiSliderElement
    >;
    const root = query(element, 'input[type="range"]', HTMLInputElement);
    expect(element.max).toBe(90);
    expect(root.getAttribute("max")).toBe("90");

    element.setAttribute("max", "not a number");
    flush();
    expect(element.max).toBe(100);
    expect(root.getAttribute("max")).toBe("100");

    element.max = 50;
    expect(element.getAttribute("max")).toBe("50");

    const details = detailsOf(element, "bevelo-change");
    root.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    flush();
    expect(details).toEqual([[15, expect.objectContaining({ reason: "step-key", thumb: 0 })]]);
  });
});

describe("checkbox: a boolean report from the native control", () => {
  it("reports the new checked state when the input changes", () => {
    const element = mount("bevelo-checkbox") as InstanceType<typeof UiCheckboxElement>;
    const input = query(element, "input", HTMLInputElement);
    const details = detailsOf(element, "bevelo-change");

    input.click();
    flush();

    expect(details).toEqual([[true, expect.objectContaining({ reason: "press" })]]);
    expect((element.instance.api as { checked(): boolean }).checked()).toBe(true);
  });
});

describe("progress and meter: a value that is also a number", () => {
  it("reads data<number> value, treats an unparseable one as absent, and keeps zero", () => {
    const element = mount("bevelo-progress", { value: "40" }) as InstanceType<typeof UiProgressElement>;
    const root = query(element, '[data-slot="progress"]', HTMLElement);
    expect(root.getAttribute("aria-valuenow")).toBe("40");

    element.setAttribute("value", "");
    flush();
    expect(element.value).toBeUndefined();
    expect(root.hasAttribute("aria-valuenow")).toBe(false);
    expect(root.hasAttribute("data-indeterminate")).toBe(true);

    element.value = 0;
    expect(element.getAttribute("value")).toBe("0");
    flush();
    expect(root.getAttribute("aria-valuenow")).toBe("0");
  });

  it("reads a meter's thresholds as numbers", () => {
    const element = mount("bevelo-meter", { value: "30", low: "20", high: "80", optimum: "90" }) as InstanceType<
      typeof UiMeterElement
    >;
    const root = query(element, '[role="meter"]', HTMLElement);
    expect(element.low).toBe(20);
    expect(root.getAttribute("data-low")).toBe("20");
    expect(root.getAttribute("data-high")).toBe("80");
    expect(root.getAttribute("data-optimum")).toBe("90");
  });
});

describe("accordion: a data<readonly string[]> prop", () => {
  it("reads a comma list and writes it back, and an empty list removes the attribute", () => {
    const element = mount("bevelo-accordion", { value: "a,b" }) as InstanceType<typeof UiAccordionElement>;
    expect(element.value).toEqual(["a", "b"]);
    expect(element.instance.options().value).toEqual(["a", "b"]);

    element.value = ["c"];
    expect(element.getAttribute("value")).toBe("c");
    element.value = [];
    expect(element.hasAttribute("value")).toBe(false);
    flush();
  });
});

describe("toggle: a second on/off control", () => {
  it("reports a press and reflects the controlled value", () => {
    const element = mount("bevelo-toggle") as InstanceType<typeof UiToggleElement>;
    const details = detailsOf(element, "bevelo-change");
    query(element, "button", HTMLButtonElement).click();
    flush();
    expect(details).toEqual([[true, expect.objectContaining({ reason: "press" })]]);

    element.pressed = true;
    expect(element.getAttribute("pressed")).toBe("");
    flush();
    expect(query(element, "button", HTMLButtonElement).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("dialog: a report with two arguments", () => {
  it("carries both the open value and the reason", () => {
    const element = mount("bevelo-dialog", { label: "Hello" }) as InstanceType<typeof UiDialogElement>;
    const details = detailsOf(element, "bevelo-open-change");
    element.api.open();
    flush();
    expect(element.api.isOpen()).toBe(true);
    expect(details).toHaveLength(1);
    const args = details[0] as [boolean, string];
    expect(args[0]).toBe(true);
    expect(typeof args[1]).toBe("string");
  });
});

describe("sheet: the portalled panel and its scroll body", () => {
  it("defines bevelo-sheet with the family's attributes and the sheet's own", () => {
    expect(UiSheetElement.tag).toBe("bevelo-sheet");
    // The spread from the dialog family is resolved, so the family's props are
    // attributes here too, and the body content is the property-only list.
    expect([...UiSheetElement.observedAttributes]).toContain("open");
    expect([...UiSheetElement.observedAttributes]).toContain("dismissible");
    expect([...UiSheetElement.observedAttributes]).toContain("default-detent");
    expect([...UiSheetElement.observedAttributes]).not.toContain("detents");
    expect([...UiSheetElement.observedAttributes]).not.toContain("children");
    expect(UiSheetElement.events).toEqual({
      onOpenChange: "bevelo-open-change",
      onDetentChange: "bevelo-detent-change",
      onDismiss: "bevelo-dismiss",
    });
  });

  it("adopts authored children into the body scroll region, inside the portalled panel", () => {
    const element = document.createElement("bevelo-sheet") as InstanceType<typeof UiSheetElement>;
    element.setAttribute("open", "");
    element.setAttribute("label", "Filters");
    element.append("Body copy");
    document.body.append(element);
    flush();

    const panel = query(document, '[data-slot="sheet-content"]', HTMLElement);
    expect(panel.getAttribute("role")).toBe("dialog");
    expect(panel.getAttribute("data-side")).toBe("bottom");
    expect(panel.querySelector('[data-slot="sheet-title"]')?.textContent).toBe("Filters");
    // The slot the adapter adopts into is inside the region the hand-off reads,
    // so a pull over the host's markup scrolls the body before the sheet moves.
    const region = query(panel, '[data-part="body"]', HTMLElement);
    expect(query(region, "[data-slot=content]", HTMLElement).textContent).toBe("Body copy");
    expect(element.childNodes).toHaveLength(0);

    element.remove();
    expect(element.textContent).toBe("Body copy");
  });

  it("reports the reason a sheet closed as a bevelo-dismiss", () => {
    // Uncontrolled: no `open` attribute, so the api owns the state and the close
    // actually moves the machine. A controlled `open` would only be reported.
    const element = mount("bevelo-sheet", { label: "Filters" }) as InstanceType<typeof UiSheetElement>;
    const changes = detailsOf(element, "bevelo-open-change");
    const dismissals = detailsOf(element, "bevelo-dismiss");
    element.api.open();
    flush();
    const panel = query(document, '[data-slot="sheet-content"]', HTMLElement);
    expect(panel.getAttribute("data-state")).toBe("open");
    query(panel, '[data-slot="sheet-close"]', HTMLElement).dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    flush();
    expect(panel.getAttribute("data-state")).toBe("closed");
    expect(changes).toEqual([
      [true, "imperative"],
      [false, "close-press"],
    ]);
    expect(dismissals).toEqual(["close-press"]);
  });
});

describe("slots: light DOM in, the component's own element out", () => {
  it("moves authored children into the content slot and back on disconnect", () => {
    const element = document.createElement("bevelo-button");
    element.append("Save");
    document.body.append(element);
    flush();

    const slot = query(element, "[data-slot=content]", HTMLElement);
    expect(slot.textContent).toBe("Save");
    expect(element.childNodes).toHaveLength(1);
    expect(element.querySelector("button")).not.toBeNull();

    element.remove();
    expect(element.textContent).toBe("Save");
    expect(element.querySelector("button")).toBeNull();
  });

  it("renders authored children as the checkbox mark", () => {
    const element = document.createElement("bevelo-checkbox");
    const tick = document.createElement("span");
    tick.setAttribute("data-icon", "tick");
    element.append(tick);
    document.body.append(element);
    flush();
    expect(element.querySelector("[data-indicator] [data-icon=tick]")).not.toBeNull();
  });
});

describe("hydration", () => {
  it("adopts the server markup the same class rendered", () => {
    const markup = UiButtonElement.render({ label: "Save" }, { hydrate: true });
    expect(markup).toContain(" hydrate");
    document.body.innerHTML = markup;
    flush();

    const element = document.body.querySelector("bevelo-button");
    expect(element).toBeInstanceOf(UiButtonElement);
    const typed = element as InstanceType<typeof UiButtonElement>;
    expect(typed.hydrated).toBe(true);
    expect(typed.instance.options().label).toBe("Save");
    // One tree, not two: the server's markup was replaced where it stood.
    expect(document.body.querySelectorAll("button")).toHaveLength(1);
    expect(typed.textContent).toBe("Save");
  });

  it("mounts normally when the server rendered nothing", () => {
    const element = mount("bevelo-button", { label: "Client" }) as InstanceType<typeof UiButtonElement>;
    expect(element.hydrated).toBe(false);
    expect(element.textContent).toBe("Client");
  });
});
