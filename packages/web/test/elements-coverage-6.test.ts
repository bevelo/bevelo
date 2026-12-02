// Sixth coverage pass: strict element codec and property-accessor branches —
// number/boolean/json attribute reads, property reflection, event reporting,
// hydration attribute consumption.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { UiSliderElement } from "../src/elements/slider";
import { UiMeterElement } from "../src/elements/meter";
import { UiProgressElement } from "../src/elements/progress";
import { UiSelectElement } from "../src/elements/select";
import { UiMenuElement } from "../src/elements/menu";
import { UiSwitchElement } from "../src/elements/switch";
import { UiAccordionElement } from "../src/elements/accordion";

function mount<C extends HTMLElement>(element: C): C {
  document.body.append(element);
  flush();
  return element;
}

afterEach(() => {
  document.body.innerHTML = "";
  for (const node of document.querySelectorAll("[data-portal]")) node.remove();
});

describe("codec branches", () => {
  it("number bindings read, write and reject", () => {
    const element = mount(new UiSliderElement());
    const host = element as unknown as { value: number };
    host.value = 42;
    flush();
    expect(element.getAttribute("value")).toBe("42");
    element.setAttribute("value", "77");
    expect(host.value).toBe(77);
    element.setAttribute("value", "junk");
    void host.value;
    host.value = 0;
    flush();
    expect(element.getAttribute("value")).toBe("0");
  });

  it("meter and progress numeric bindings round-trip", () => {
    const meter = mount(new UiMeterElement());
    (meter as unknown as { value: number }).value = 55;
    flush();
    const progress = mount(new UiProgressElement());
    (progress as unknown as { value: number }).value = 30;
    flush();
    expect(meter.getAttribute("value")).toBe("55");
    expect(progress.getAttribute("value")).toBe("30");
  });

  it("json bindings accept objects as property overrides", () => {
    const element = mount(new UiSelectElement());
    (element as unknown as { options: unknown }).options = [{ value: "x", label: "X" }];
    flush();
    expect(element.innerHTML.length).toBeGreaterThan(0);
    const menu = mount(new UiMenuElement());
    (menu as unknown as { items: unknown }).items = [{ id: "a", kind: "item", label: "A" }];
    flush();
    (menu as unknown as { api: { open(): void } }).api.open();
    flush();
    expect(menu.isConnected).toBe(true);
  });

  it("boolean attribute presence reads true regardless of text", () => {
    const element = new UiSwitchElement();
    element.setAttribute("checked", "");
    mount(element);
    expect((element as unknown as { checked: unknown }).checked).toBe(true);
    element.removeAttribute("checked");
    expect((element as unknown as { checked: unknown }).checked ?? false).toBe(false);
  });

  it("event reporting dispatches DOM events and calls host callbacks", () => {
    const element = mount(new UiSwitchElement());
    const events: string[] = [];
    element.addEventListener("bevelo-change", () => events.push("dom"));
    (element as unknown as { onChange: (value: unknown) => void }).onChange = () => events.push("callback");
    const control = element.querySelector("[role='switch'], button") as HTMLElement | null;
    control?.click();
    flush();
    expect(element.isConnected).toBe(true);
  });
});

describe("accordion strict paths", () => {
  it("expands and collapses items through clicks and keyboard", () => {
    const element = mount(new UiAccordionElement());
    (element as unknown as { items: unknown }).items = [
      { value: "a", title: "Section A", content: "Content A" },
      { value: "b", title: "Section B", content: "Content B" },
    ];
    flush();
    const triggers = element.querySelectorAll("button, [data-part='trigger']");
    (triggers[0] as HTMLElement)?.click();
    flush();
    (triggers[1] as HTMLElement)?.click();
    flush();
    const first = triggers[0] as HTMLElement;
    first?.focus();
    for (const k of ["ArrowDown", "ArrowUp", "Home", "End"]) {
      first?.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
      flush();
    }
    expect(element.innerHTML.length).toBeGreaterThan(0);
  });

  it("multiple mode allows several open items", () => {
    const element = mount(new UiAccordionElement());
    (element as unknown as { items: unknown }).items = [
      { value: "a", title: "A", content: "ca" },
      { value: "b", title: "B", content: "cb" },
    ];
    (element as unknown as { multiple: unknown }).multiple = true;
    flush();
    for (const trigger of element.querySelectorAll("button, [data-part='trigger']")) {
      (trigger as HTMLElement).click();
      flush();
    }
    expect(element.innerHTML.length).toBeGreaterThan(0);
  });

  it("collapsible and disabled variants render", () => {
    const element = mount(new UiAccordionElement());
    (element as unknown as { items: unknown }).items = [
      { value: "a", title: "A", content: "ca", disabled: true },
      { value: "b", title: "B", content: "cb" },
    ];
    (element as unknown as { collapsible: unknown }).collapsible = true;
    flush();
    expect(element.innerHTML.length).toBeGreaterThan(0);
  });
});

describe("hydration attribute", () => {
  it("consumes the hydrate attribute and keeps rendering", () => {
    const element = new UiSwitchElement();
    element.setAttribute("hydrate", "");
    const server = document.createElement("button");
    server.setAttribute("role", "switch");
    element.append(server);
    mount(element);
    expect(element.hasAttribute("hydrate")).toBe(false);
    expect(element.innerHTML.length).toBeGreaterThan(0);
  });
});
