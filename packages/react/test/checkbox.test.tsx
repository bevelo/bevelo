// The checkbox on the headless path. The primitive owns the two shapes, the
// state and the keyboard grammar; React owns every element and the two DOM-only
// facts a checkbox has: the live `checked` property and `indeterminate`.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { Child } from "@ui-kit/core";
import { Checkbox } from "../src/checkbox";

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

const inputOf = (root: HTMLElement): HTMLInputElement => {
  const found = root.querySelector<HTMLInputElement>("input");
  if (found === null) {
    throw new Error("no checkbox input");
  }
  return found;
};

describe("Checkbox (native shape)", () => {
  it("renders the mark, the input and the label row", () => {
    const view = render(<Checkbox label="Accept" />);
    const row = view.container.firstElementChild;
    expect(row?.tagName).toBe("LABEL");
    expect(row?.getAttribute("data-slot")).toBe("label");
    const box = row?.querySelector('[data-slot="checkbox"]');
    expect(box?.tagName).toBe("SPAN");
    expect(box?.getAttribute("data-state")).toBe("unchecked");
    const input = inputOf(view.container);
    expect(input.getAttribute("data-slot")).toBe("checkbox-input");
    expect(input.type).toBe("checkbox");
    expect(input.checked).toBe(false);
    expect(box?.querySelector('[data-part="indicator"]')?.getAttribute("aria-hidden")).toBe("true");
    expect(row?.querySelector("[data-label]")?.textContent).toBe("Accept");
    view.unmount();
  });

  it("renders the bare box when the host owns the label", () => {
    const view = render(<Checkbox />);
    const root = view.container.firstElementChild;
    expect(root?.tagName).toBe("SPAN");
    expect(root?.getAttribute("data-slot")).toBe("checkbox");
    expect(view.container.querySelector("label")).toBeNull();
    view.unmount();
  });

  it("toggles through the browser and reports the next state", () => {
    const onChange = vi.fn();
    const view = render(<Checkbox onChange={onChange} />);
    const input = inputOf(view.container);
    act(() => input.click());
    expect(onChange).toHaveBeenLastCalledWith(true);
    expect(input.checked).toBe(true);
    expect(input.getAttribute("data-state")).toBe("checked");
    act(() => input.click());
    expect(onChange).toHaveBeenLastCalledWith(false);
    expect(input.checked).toBe(false);
    view.unmount();
  });

  it("accepts the older callback name", () => {
    const onCheckedChange = vi.fn();
    const view = render(<Checkbox onCheckedChange={onCheckedChange} />);
    act(() => inputOf(view.container).click());
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    view.unmount();
  });

  it("does not move when the host controls the value", () => {
    const onChange = vi.fn();
    const view = render(<Checkbox checked={false} onChange={onChange} />);
    const input = inputOf(view.container);
    act(() => input.click());
    expect(onChange).toHaveBeenCalledWith(true);
    expect(input.checked).toBe(false);
    view.rerender(<Checkbox checked onChange={onChange} />);
    expect(inputOf(view.container).checked).toBe(true);
    view.unmount();
  });

  it("writes the indeterminate property and clears it on toggle", () => {
    const view = render(<Checkbox indeterminate />);
    const input = inputOf(view.container);
    expect(input.indeterminate).toBe(true);
    expect(input.getAttribute("aria-checked")).toBeNull();
    expect(input.closest('[data-slot="checkbox"]')?.getAttribute("data-state")).toBe(
      "indeterminate",
    );
    act(() => input.click());
    expect(input.indeterminate).toBe(false);
    expect(input.checked).toBe(true);
    view.unmount();
  });

  it("follows a changed indeterminate prop", () => {
    const view = render(<Checkbox />);
    expect(inputOf(view.container).indeterminate).toBe(false);
    view.rerender(<Checkbox indeterminate />);
    expect(inputOf(view.container).indeterminate).toBe(true);
    view.unmount();
  });

  it("refuses the edit while disabled or read-only", () => {
    const onChange = vi.fn();
    const view = render(<Checkbox disabled onChange={onChange} />);
    const input = inputOf(view.container);
    expect(input.disabled).toBe(true);
    act(() => input.click());
    expect(onChange).not.toHaveBeenCalled();
    view.unmount();

    const readOnly = render(<Checkbox readOnly onChange={onChange} />);
    const roInput = inputOf(readOnly.container);
    expect(roInput.getAttribute("aria-readonly")).toBe("true");
    act(() => roInput.click());
    expect(onChange).not.toHaveBeenCalled();
    expect(roInput.checked).toBe(false);
    readOnly.unmount();
  });
});

describe("Checkbox (button shape)", () => {
  it("renders button[role=checkbox] and no input", () => {
    const view = render(<Checkbox label="Accept" renderAsButton />);
    const control = view.container.querySelector('[role="checkbox"]');
    expect(control?.tagName).toBe("BUTTON");
    expect(control?.getAttribute("aria-checked")).toBe("false");
    expect(control?.getAttribute("data-part")).toBeNull();
    expect(view.container.querySelector("input")).toBeNull();
    view.unmount();
  });

  it("reports mixed through aria-checked", () => {
    const view = render(<Checkbox renderAsButton indeterminate />);
    const control = view.container.querySelector('[role="checkbox"]');
    expect(control?.getAttribute("aria-checked")).toBe("mixed");
    expect(control?.getAttribute("data-state")).toBe("indeterminate");
    expect(control?.getAttribute("data-indeterminate")).toBe("");
    view.unmount();
  });

  it("toggles on click and on Space, and suppresses Enter", () => {
    const onChange = vi.fn();
    const view = render(<Checkbox renderAsButton onChange={onChange} />);
    const control = view.container.querySelector<HTMLElement>('[role="checkbox"]')!;
    act(() => control.click());
    expect(onChange).toHaveBeenLastCalledWith(true);
    expect(control.getAttribute("aria-checked")).toBe("true");

    const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    act(() => {
      control.dispatchEvent(enter);
    });
    expect(enter.defaultPrevented).toBe(true);
    expect(control.getAttribute("aria-checked")).toBe("true");

    const space = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true });
    act(() => {
      control.dispatchEvent(space);
    });
    expect(space.defaultPrevented).toBe(true);
    expect(control.getAttribute("aria-checked")).toBe("false");
    view.unmount();
  });

  it("stays focusable but out of the tab order while disabled", () => {
    const view = render(<Checkbox renderAsButton disabled />);
    const control = view.container.querySelector('[role="checkbox"]');
    expect(control?.getAttribute("aria-disabled")).toBe("true");
    expect(control?.getAttribute("tabindex")).toBe("-1");
    view.unmount();
  });
});

describe("Checkbox channels", () => {
  it("renders a custom indicator in the shared mark wrapper", () => {
    const mark: Child[] = [{ tag: "svg", attrs: { "data-mark": "" } }];
    const view = render(<Checkbox label="Accept" indicator={mark} />);
    const indicator = view.container.querySelector('[data-part="indicator"]');
    expect(indicator?.querySelector("svg")).not.toBeNull();
    expect(indicator?.getAttribute("aria-hidden")).toBe("true");
    view.unmount();
  });

  it("forwards id, data-*, aria-* and className to the control", () => {
    const view = render(
      <Checkbox id="terms" data-testid="terms" aria-describedby="hint" className="row" />,
    );
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.id).toBe("terms");
    expect(root.getAttribute("data-testid")).toBe("terms");
    expect(root.getAttribute("aria-describedby")).toBe("hint");
    expect(root.className).toBe("row");
    view.unmount();
  });

  it("delegates the control's element to a render function", () => {
    const view = render(
      <Checkbox
        defaultChecked
        render={(props, state) => <i {...props} data-render-state={state.state} />}
      />,
    );
    const mark = view.container.querySelector("i");
    expect(mark?.getAttribute("data-render-state")).toBe("checked");
    view.unmount();
  });

  it("keeps its shape when the label disappears later", () => {
    const view = render(<Checkbox label="Accept" />);
    view.rerender(<Checkbox label="" />);
    expect(view.container.firstElementChild?.tagName).toBe("LABEL");
    view.unmount();
  });
});
