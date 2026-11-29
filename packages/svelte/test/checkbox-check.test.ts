// The checkbox's native and button-shaped toggle contracts in svelte.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Checkbox from "../src/checkbox.svelte";

const apps: Array<Record<string, never>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});
function mountCheckbox(props: Record<string, unknown>): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(Checkbox, { target, props }) as never);
  flushSync();
  return target;
}
const inputOf = (root: ParentNode): HTMLInputElement => root.querySelector("input") as HTMLInputElement;
const click = (element: Element): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flushSync();
};

describe("svelte checkbox", () => {
  it("renders the label row, box, input, and mark", () => {
    const view = mountCheckbox({ label: "Accept" });
    const row = view.firstElementChild as HTMLElement;
    expect(row.tagName).toBe("LABEL");
    expect(row.querySelector("[data-label]")?.textContent).toBe("Accept");
    expect(row.querySelector('[data-slot="checkbox"]')?.getAttribute("data-state")).toBe("unchecked");
    expect(inputOf(view).getAttribute("data-slot")).toBe("checkbox-input");
    expect(view.querySelector('[data-part="indicator"]')?.getAttribute("aria-hidden")).toBe("true");
  });

  it("toggles through the native input and reports it", () => {
    const onChange = vi.fn();
    const view = mountCheckbox({ onChange });
    click(inputOf(view));
    expect(onChange).toHaveBeenLastCalledWith(true);
    expect(inputOf(view).checked).toBe(true);
    click(inputOf(view));
    expect(onChange).toHaveBeenLastCalledWith(false);
    expect(inputOf(view).checked).toBe(false);
  });

  it("keeps a controlled value", () => {
    const onChange = vi.fn();
    const view = mountCheckbox({ checked: false, onChange });
    click(inputOf(view));
    expect(onChange).toHaveBeenCalledWith(true);
    expect(inputOf(view).checked).toBe(false);
  });

  it("starts indeterminate and clears that property on toggle", () => {
    const view = mountCheckbox({ indeterminate: true });
    expect(inputOf(view).indeterminate).toBe(true);
    expect(inputOf(view).closest('[data-slot="checkbox"]')?.getAttribute("data-state")).toBe("indeterminate");
    click(inputOf(view));
    expect(inputOf(view).indeterminate).toBe(false);
    expect(inputOf(view).checked).toBe(true);
  });

  it("refuses the edit while read-only", () => {
    const onChange = vi.fn();
    const view = mountCheckbox({ readOnly: true, onChange });
    click(inputOf(view));
    expect(onChange).not.toHaveBeenCalled();
    expect(inputOf(view).checked).toBe(false);
  });

  it("renders and toggles the button shape without a carrier", () => {
    const onChange = vi.fn();
    const view = mountCheckbox({ renderAsButton: true, indeterminate: true, onChange });
    const control = view.querySelector<HTMLElement>('[role="checkbox"]') as HTMLElement;
    expect(control.tagName).toBe("BUTTON");
    expect(control.getAttribute("aria-checked")).toBe("mixed");
    expect(view.querySelector("input")).toBeNull();
    click(control);
    expect(onChange).toHaveBeenLastCalledWith(true);
    control.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }));
    flushSync();
    expect(onChange).toHaveBeenLastCalledWith(false);
  });
});
