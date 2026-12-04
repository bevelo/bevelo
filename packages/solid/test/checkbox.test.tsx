// The checkbox on Solid's headless path.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import { Checkbox } from "../src/checkbox";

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

const inputOf = (root: HTMLElement): HTMLInputElement => {
  const found = root.querySelector<HTMLInputElement>("input");
  if (found === null) {
    throw new Error("no checkbox input");
  }
  return found;
};

describe("Solid Checkbox (native shape)", () => {
  it("renders the label row, the box, the input and the mark", () => {
    const view = renderView(() => <Checkbox label="Accept" />);
    const row = view.firstElementChild;
    expect(row?.tagName).toBe("LABEL");
    expect(row?.getAttribute("data-slot")).toBe("label");
    expect(row?.querySelector("[data-label]")?.textContent).toBe("Accept");
    expect(row?.querySelector('[data-slot="checkbox"]')?.getAttribute("data-state")).toBe(
      "unchecked",
    );
    expect(inputOf(view).getAttribute("data-slot")).toBe("checkbox-input");
    expect(view.querySelector('[data-part="indicator"]')?.getAttribute("aria-hidden")).toBe("true");
  });

  it("toggles through the native input and reports it", () => {
    const onChange = vi.fn();
    const view = renderView(() => <Checkbox onChange={onChange} />);
    const input = inputOf(view);
    input.click();
    expect(onChange).toHaveBeenLastCalledWith(true, expect.objectContaining({ reason: expect.any(String) }));
    expect(inputOf(view).checked).toBe(true);
    inputOf(view).click();
    expect(onChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: expect.any(String) }));
    expect(inputOf(view).checked).toBe(false);
  });

  it("keeps a controlled value", () => {
    const onChange = vi.fn();
    const view = renderView(() => <Checkbox checked={false} onChange={onChange} />);
    inputOf(view).click();
    expect(onChange).toHaveBeenCalledWith(true, expect.objectContaining({ reason: expect.any(String) }));
    expect(inputOf(view).checked).toBe(false);
  });

  it("writes and clears the indeterminate property", () => {
    const [indeterminate, setIndeterminate] = createSignal(true);
    const view = renderView(() => <Checkbox indeterminate={indeterminate()} />);
    expect(inputOf(view).indeterminate).toBe(true);
    expect(inputOf(view).closest('[data-slot="checkbox"]')?.getAttribute("data-state")).toBe(
      "indeterminate",
    );
    inputOf(view).click();
    expect(inputOf(view).indeterminate).toBe(false);
    expect(inputOf(view).checked).toBe(true);
    setIndeterminate(false);
    setIndeterminate(true);
    expect(inputOf(view).indeterminate).toBe(true);
  });

  it("refuses the edit while read-only", () => {
    const onChange = vi.fn();
    const view = renderView(() => <Checkbox readOnly onChange={onChange} />);
    inputOf(view).click();
    expect(onChange).not.toHaveBeenCalled();
    expect(inputOf(view).checked).toBe(false);
  });
});

describe("Solid Checkbox (button shape)", () => {
  it("renders button[role=checkbox] with the state vocabulary", () => {
    const view = renderView(() => <Checkbox renderAsButton indeterminate />);
    const control = view.querySelector('[role="checkbox"]');
    expect(control?.tagName).toBe("BUTTON");
    expect(control?.getAttribute("aria-checked")).toBe("mixed");
    expect(control?.getAttribute("data-state")).toBe("indeterminate");
    expect(view.querySelector("input")).toBeNull();
  });

  it("toggles on click and on Space", () => {
    const onChange = vi.fn();
    const view = renderView(() => <Checkbox renderAsButton onChange={onChange} />);
    const control = view.querySelector<HTMLElement>('[role="checkbox"]')!;
    control.click();
    expect(onChange).toHaveBeenLastCalledWith(true, expect.objectContaining({ reason: expect.any(String) }));
    control.dispatchEvent(
      new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }),
    );
    expect(onChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: expect.any(String) }));
  });
});
