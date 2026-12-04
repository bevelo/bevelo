// The switch on Solid's headless path.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import { Switch } from "../src/switch";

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

const controlOf = (root: HTMLElement): HTMLElement => {
  const found = root.querySelector<HTMLElement>('[role="switch"]');
  if (found === null) {
    throw new Error("no switch control");
  }
  return found;
};

describe("Solid Switch", () => {
  it("renders the bare control and toggles", () => {
    const onChange = vi.fn();
    const view = renderView(() => <Switch ariaLabel="Wi-Fi" onChange={onChange} />);
    const control = controlOf(view);
    expect(control.tagName).toBe("BUTTON");
    expect(control.getAttribute("data-slot")).toBe("switch");
    expect(control.getAttribute("data-part")).toBeNull();
    expect(control.getAttribute("aria-checked")).toBe("false");
    expect(control.querySelector('[data-part="thumb"]')).not.toBeNull();
    control.click();
    expect(onChange).toHaveBeenCalledWith(true, expect.objectContaining({ reason: expect.any(String) }));
    expect(controlOf(view).getAttribute("aria-checked")).toBe("true");
  });

  it("renders the label row when label is given", () => {
    const view = renderView(() => <Switch label="Wi-Fi" />);
    const row = view.firstElementChild;
    expect(row?.tagName).toBe("LABEL");
    expect(row?.querySelector("[data-label]")?.textContent).toBe("Wi-Fi");
    expect(controlOf(view).getAttribute("data-part")).toBe("switch");
  });

  it("applies a changed option without recreating the element", () => {
    const [disabled, setDisabled] = createSignal(false);
    const view = renderView(() => <Switch disabled={disabled()} />);
    const control = controlOf(view);
    setDisabled(true);
    expect(controlOf(view)).toBe(control);
    expect(control.getAttribute("aria-disabled")).toBe("true");
    expect(control.getAttribute("tabindex")).toBe("-1");
  });

  it("keeps a controlled value", () => {
    const onChange = vi.fn();
    const view = renderView(() => <Switch checked={false} onChange={onChange} />);
    controlOf(view).click();
    expect(onChange).toHaveBeenCalledWith(true, expect.objectContaining({ reason: expect.any(String) }));
    expect(controlOf(view).getAttribute("aria-checked")).toBe("false");
  });

  it("toggles on Space and suppresses Enter", () => {
    const view = renderView(() => <Switch />);
    const control = controlOf(view);
    const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    control.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
    expect(control.getAttribute("aria-checked")).toBe("false");
    control.dispatchEvent(
      new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }),
    );
    expect(controlOf(view).getAttribute("aria-checked")).toBe("true");
  });

  it("renders the form carrier only when named, and keeps it in step", () => {
    const view = renderView(() => <Switch name="wifi" value="on" />);
    const input = view.querySelector<HTMLInputElement>('[data-slot="switch-input"]');
    expect(input?.name).toBe("wifi");
    expect(input?.value).toBe("on");
    expect(input?.checked).toBe(false);
    expect(input?.getAttribute("aria-hidden")).toBe("true");
    controlOf(view).click();
    expect(view.querySelector<HTMLInputElement>("input")?.checked).toBe(true);
  });

  it("marks a custom indicator and forwards its content", () => {
    const view = renderView(() => (
      <Switch label="Wi-Fi" indicator={[<i data-mark="on" />]} />
    ));
    const thumb = view.querySelector('[data-part="thumb"]');
    expect(thumb?.hasAttribute("data-indicator")).toBe(true);
    expect(thumb?.querySelector("i[data-mark='on']")).not.toBeNull();
  });

  it("forwards id, data-* and class to the control", () => {
    const view = renderView(() => (
      <Switch id="wifi" data-testid="wifi" aria-describedby="hint" class="row" />
    ));
    const control = controlOf(view);
    expect(control.id).toBe("wifi");
    expect(control.getAttribute("data-testid")).toBe("wifi");
    expect(control.getAttribute("aria-describedby")).toBe("hint");
    expect(control.className).toBe("row");
  });
});
