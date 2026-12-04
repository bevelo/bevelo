// What the form controls offer beyond their primitives' options, on Solid: the
// imperative controllers, form-carrier attributes, compound groups and custom
// rendering.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Switch, createSwitchController } from "../src/switch";

let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

describe("capability parity: Solid form controls", () => {
  it("capability(switch.controller) toggles and sets through the controller", () => {
    const onChange = vi.fn();
    const controller = createSwitchController();
    const view = renderView(() => <Switch ariaLabel="Wi-Fi" controller={controller} onChange={onChange} />);
    controller.toggle();
    expect(onChange).toHaveBeenLastCalledWith(true, expect.objectContaining({ reason: expect.any(String) }));
    expect(controller.checked()).toBe(true);
    expect(view.querySelector("[role='switch']")?.getAttribute("aria-checked")).toBe("true");
    controller.setChecked(false);
    expect(view.querySelector("[role='switch']")?.getAttribute("aria-checked")).toBe("false");
  });

  it("capability(switch.required) marks the form carrier required", () => {
    const view = renderView(() => <Switch ariaLabel="Terms" name="terms" required />);
    const carrier = view.querySelector("input") as HTMLInputElement;
    expect(carrier.required).toBe(true);
    expect(carrier.checkValidity()).toBe(false);
    expect(view.querySelector("[role='switch']")?.hasAttribute("required")).toBe(false);
  });
});
