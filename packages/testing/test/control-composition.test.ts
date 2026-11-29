// Sixth composition proof: a switch built from a bare div — no primitive, no
// framework. bindControl expresses the state, bindFormCarrier makes a real form
// read it, and the host owns the one decision that is actually theirs: what a
// press does.

import { bindControl, bindFormCarrier } from "@ui-kit/core";
import { afterEach, describe, expect, it } from "vite-plus/test";

afterEach(() => {
  document.body.innerHTML = "";
});

function renderSwitch(_name: string): { host: HTMLElement; form: HTMLFormElement } {
  const form = document.createElement("form");
  const host = document.createElement("div");
  host.setAttribute("role", "switch");
  host.tabIndex = 0;
  form.append(host);
  document.body.append(form);
  return { host, form };
}

describe("control composition", () => {
  it("aria state and data hooks follow the flags the host sets", () => {
    const { host } = renderSwitch("notifications");
    const control = bindControl(host, { role: "switch", flags: { checked: true } });
    expect(host.getAttribute("aria-checked")).toBe("true");
    expect(host.getAttribute("data-state")).toBe("checked");
    control.update({ checked: false });
    expect(host.getAttribute("aria-checked")).toBe("false");
    expect(host.getAttribute("data-state")).toBe("unchecked");
  });

  it("a click toggles while editable, and the guard blocks a disabled control", () => {
    const { host } = renderSwitch("notifications");
    let checked = false;
    const control = bindControl(host, { role: "switch" });
    host.addEventListener("click", () => {
      if (!control.editable()) return;
      checked = !checked;
      control.update({ checked });
    });

    host.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(checked).toBe(true);

    control.update({ disabled: true });
    host.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    // The guard consumed the press before the host's listener ever ran.
    expect(checked).toBe(true);
    expect(host.getAttribute("aria-disabled")).toBe("true");
    expect(host.hasAttribute("disabled")).toBe(false);
  });

  it("read-only on a checkable becomes aria-disabled, not a tab-order removal", () => {
    const { host } = renderSwitch("notifications");
    const control = bindControl(host, { role: "switch", flags: { readOnly: true } });
    expect(host.getAttribute("aria-disabled")).toBe("true");
    expect(host.getAttribute("data-readonly")).toBe("");
    expect(control.editable()).toBe(false);
    // The control stays focusable: read-only must still be reachable.
    expect(host.tabIndex).toBe(0);
  });

  it("indeterminate outranks checked as the mixed state", () => {
    const { host } = renderSwitch("notifications");
    bindControl(host, { role: "checkbox", flags: { checked: true, indeterminate: true } });
    expect(host.getAttribute("aria-checked")).toBe("mixed");
    expect(host.getAttribute("data-state")).toBe("mixed");
  });

  it("a native input gets live properties, not just attributes", () => {
    const input = document.createElement("input");
    input.type = "checkbox";
    document.body.append(input);
    const control = bindControl(input, { role: "checkbox", flags: { native: true, checked: true } });
    expect(input.checked).toBe(true);
    control.update({ indeterminate: true });
    expect(input.indeterminate).toBe(true);
    expect(input.checked).toBe(true);
  });

  it("the carrier input makes a custom control readable by FormData", () => {
    const { host, form } = renderSwitch("notifications");
    const control = bindControl(host, { role: "switch" });
    const carrier = bindFormCarrier(host, {
      name: "notifications",
      type: "checkbox",
      value: "on",
      checked: false,
      slot: "switch-input",
    });

    host.addEventListener("click", () => {
      if (!control.editable()) return;
      const next = host.getAttribute("aria-checked") !== "true";
      control.update({ checked: next });
      carrier.update({ name: "notifications", type: "checkbox", value: "on", checked: next, slot: "switch-input" });
    });

    expect(new FormData(form).has("notifications")).toBe(false);
    host.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(new FormData(form).get("notifications")).toBe("on");
    expect(carrier.input()?.getAttribute("aria-hidden")).toBe("true");
    carrier.dispose();
  });

  it("an unnamed field submits nothing and carries no input", () => {
    const { host, form } = renderSwitch("notifications");
    const carrier = bindFormCarrier(host, { name: "", type: "checkbox", slot: "switch-input" });
    expect(carrier.input()).toBeUndefined();
    expect(new FormData(form).has("notifications")).toBe(false);
    carrier.update({ name: "notifications", type: "checkbox", value: "on", checked: true, slot: "switch-input" });
    expect(carrier.input()).toBeDefined();
    expect(new FormData(form).get("notifications")).toBe("on");
  });
});
