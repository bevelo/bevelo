// The switch on the headless path: the primitive owns state, attributes and
// listeners; React owns every element. These tests pin the markup the view-based
// component produced, the controlled contract, and the host channels the old
// container adapter dropped.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { Child } from "@bevelo/core";
import { Switch, SwitchThumb } from "../src/switch";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

const controlOf = (root: HTMLElement): HTMLElement => {
  const found = root.querySelector<HTMLElement>('[role="switch"]');
  if (found === null) {
    throw new Error("no switch control");
  }
  return found;
};

const press = (element: HTMLElement): void => {
  act(() => {
    element.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }));
  });
};

describe("Switch", () => {
  it("renders the bare control when the host owns the label", () => {
    const view = render(<Switch ariaLabel="Wi-Fi" />);
    const control = controlOf(view.container);
    expect(control.tagName).toBe("BUTTON");
    expect(control.getAttribute("type")).toBe("button");
    expect(control.getAttribute("data-slot")).toBe("switch");
    expect(control.getAttribute("data-part")).toBeNull();
    expect(control.getAttribute("aria-checked")).toBe("false");
    expect(control.getAttribute("aria-label")).toBe("Wi-Fi");
    expect(control.getAttribute("tabindex")).toBe("0");
    expect(control.querySelector('[data-part="thumb"]')?.getAttribute("data-slot")).toBe(
      "switch-thumb",
    );
    view.unmount();
  });

  it("renders the label row when label is given at creation", () => {
    const view = render(<Switch label="Wi-Fi" />);
    const row = view.container.firstElementChild;
    expect(row?.tagName).toBe("LABEL");
    expect(row?.getAttribute("data-slot")).toBe("label");
    expect(row?.querySelector("[data-label]")?.textContent).toBe("Wi-Fi");
    const control = controlOf(view.container);
    expect(control.getAttribute("data-part")).toBe("switch");
    expect(control.parentElement).toBe(row);
    view.unmount();
  });

  it("toggles on a click and reports the next state", () => {
    const onChange = vi.fn();
    const view = render(<Switch onChange={onChange} />);
    const control = controlOf(view.container);
    act(() => control.click());
    expect(onChange).toHaveBeenCalledWith(true);
    expect(control.getAttribute("aria-checked")).toBe("true");
    expect(control.getAttribute("data-state")).toBe("on");
    view.unmount();
  });

  it("accepts the older name for the same callback, once per gesture", () => {
    const onChange = vi.fn();
    const onCheckedChange = vi.fn();
    const view = render(<Switch onChange={onChange} onCheckedChange={onCheckedChange} />);
    const control = controlOf(view.container);
    act(() => control.click());
    // The canonical name wins; the alias is the same handler, not a second call.
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onCheckedChange).not.toHaveBeenCalled();
    view.unmount();
  });

  it("does not move when the host controls the value", () => {
    const onChange = vi.fn();
    const view = render(<Switch checked={false} onChange={onChange} />);
    const control = controlOf(view.container);
    act(() => control.click());
    expect(onChange).toHaveBeenCalledWith(true);
    expect(control.getAttribute("aria-checked")).toBe("false");
    view.rerender(<Switch checked onChange={onChange} />);
    expect(controlOf(view.container).getAttribute("aria-checked")).toBe("true");
    view.unmount();
  });

  it("toggles on Space, and Enter is suppressed", () => {
    const view = render(<Switch />);
    const control = controlOf(view.container);
    const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    act(() => {
      control.dispatchEvent(enter);
    });
    expect(enter.defaultPrevented).toBe(true);
    expect(control.getAttribute("aria-checked")).toBe("false");
    press(control);
    expect(control.getAttribute("aria-checked")).toBe("true");
    view.unmount();
  });

  it("stays focusable but out of the tab order while disabled", () => {
    const onChange = vi.fn();
    const view = render(<Switch disabled onChange={onChange} />);
    const control = controlOf(view.container);
    expect(control.getAttribute("aria-disabled")).toBe("true");
    expect(control.getAttribute("tabindex")).toBe("-1");
    act(() => control.click());
    expect(onChange).not.toHaveBeenCalled();
    view.unmount();
  });

  it("renders the form value carrier only when named", () => {
    const view = render(<Switch label="Wi-Fi" name="wifi" value="on" defaultChecked />);
    const input = view.container.querySelector<HTMLInputElement>('input[data-slot="switch-input"]');
    expect(input).not.toBeNull();
    expect(input?.name).toBe("wifi");
    expect(input?.value).toBe("on");
    expect(input?.checked).toBe(true);
    expect(input?.getAttribute("aria-hidden")).toBe("true");
    expect(input?.getAttribute("tabindex")).toBe("-1");
    view.unmount();
    const unnamed = render(<Switch />);
    expect(unnamed.container.querySelector("input")).toBeNull();
    unnamed.unmount();
  });

  it("keeps the carrier's checked property in step with the switch", () => {
    const view = render(<Switch name="wifi" />);
    const input = view.container.querySelector<HTMLInputElement>("input")!;
    expect(input.checked).toBe(false);
    act(() => controlOf(view.container).click());
    expect(input.checked).toBe(true);
    act(() => controlOf(view.container).click());
    expect(input.checked).toBe(false);
    view.unmount();
  });

  it("marks a custom indicator instead of the drawn thumb", () => {
    const mark: Child[] = [{ tag: "svg", attrs: { "data-mark": "on" } }];
    const view = render(<Switch label="Wi-Fi" indicator={mark} />);
    const thumb = view.container.querySelector('[data-part="thumb"]');
    expect(thumb?.hasAttribute("data-indicator")).toBe(true);
    expect(thumb?.hasAttribute("data-thumb")).toBe(false);
    expect(thumb?.querySelector("svg")?.getAttribute("data-mark")).toBe("on");
    view.unmount();
  });

  it("delegates the control's element to a render function", () => {
    const view = render(
      <Switch
        defaultChecked
        render={(props, state) => (
          <a href="#wifi" data-render-state={state.state} {...props}>
            link
          </a>
        )}
      />,
    );
    const anchor = view.container.querySelector("a");
    expect(anchor).not.toBeNull();
    expect(anchor?.getAttribute("role")).toBe("switch");
    expect(anchor?.getAttribute("data-render-state")).toBe("on");
    view.unmount();
  });

  it("forwards id, data-* and aria-* channels to the control", () => {
    const view = render(
      <Switch id="wifi-switch" data-testid="wifi" aria-describedby="hint" className="row" />,
    );
    const control = controlOf(view.container);
    expect(control.id).toBe("wifi-switch");
    expect(control.getAttribute("data-testid")).toBe("wifi");
    expect(control.getAttribute("aria-describedby")).toBe("hint");
    expect(control.className).toBe("row");
    view.unmount();
  });

  it("keeps its shape when the label disappears later", () => {
    const view = render(<Switch label="Wi-Fi" />);
    view.rerender(<Switch label="" />);
    // Creation-time shape: the row is still the root, the control is still inside.
    const row = view.container.firstElementChild;
    expect(row?.tagName).toBe("LABEL");
    expect(controlOf(view.container).getAttribute("data-part")).toBe("switch");
    view.unmount();
  });

  it("places a thumb the host wrapped in its own component", () => {
    function MyThumb(props: { readonly className?: string }) {
      return <SwitchThumb {...props} />;
    }
    const view = render(
      <Switch ariaLabel="Wi-Fi">
        <MyThumb className="mine" />
      </Switch>,
    );
    const control = controlOf(view.container);
    const thumbs = control.querySelectorAll('[data-part="thumb"]');
    expect(thumbs).toHaveLength(1);
    expect(thumbs[0]?.parentElement).toBe(control);
    expect(thumbs[0]?.classList.contains("mine")).toBe(true);
    press(control);
    expect(control.getAttribute("aria-checked")).toBe("true");
    view.unmount();
  });

  it("blocks form submission while a required switch is off", () => {
    const view = render(
      <form>
        <Switch ariaLabel="Terms" name="terms" required />
      </form>,
    );
    const form = view.container.querySelector("form") as HTMLFormElement;
    expect(form.checkValidity()).toBe(false);
    press(controlOf(view.container));
    expect(form.checkValidity()).toBe(true);
    view.unmount();
  });
});
