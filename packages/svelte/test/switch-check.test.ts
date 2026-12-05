// The switch's button keyboard grammar and hidden carrier synchronization in svelte.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Switch from "../src/switch.svelte";
import BindHarness from "./switch-bind-harness.svelte";

const apps: Array<Record<string, never>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});
function mountSwitch(props: Record<string, unknown>, component: unknown = Switch): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(component as typeof Switch, { target, props }) as never);
  flushSync();
  return target;
}
const controlOf = (root: ParentNode): HTMLElement => root.querySelector("[role='switch']") as HTMLElement;
const click = (element: Element): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flushSync();
};
const key = (element: Element, key: string): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  flushSync();
  return event;
};

describe("svelte switch", () => {
  it("renders the bare control and toggles", () => {
    const onChange = vi.fn();
    const view = mountSwitch({ ariaLabel: "Wi-Fi", onChange });
    const control = controlOf(view);
    expect(control.tagName).toBe("BUTTON");
    expect(control.getAttribute("data-slot")).toBe("switch");
    expect(control.getAttribute("aria-checked")).toBe("false");
    expect(control.querySelector('[data-part="thumb"]')).not.toBeNull();
    click(control);
    expect(onChange).toHaveBeenCalledWith(true, expect.objectContaining({ reason: expect.any(String) }));
    expect(controlOf(view).getAttribute("aria-checked")).toBe("true");
  });

  it("renders the label row when label is given", () => {
    const view = mountSwitch({ label: "Wi-Fi" });
    const row = view.firstElementChild as HTMLElement;
    expect(row.tagName).toBe("LABEL");
    expect(row.querySelector("[data-label]")?.textContent).toBe("Wi-Fi");
    expect(controlOf(view).getAttribute("data-part")).toBe("switch");
  });

  it("writes the next value through bind:checked and keeps one the host refuses", () => {
    const onChange = vi.fn();
    const view = mountSwitch({ onChange }, BindHarness);
    click(controlOf(view));
    expect(onChange).toHaveBeenCalledWith(true, expect.objectContaining({ reason: expect.any(String) }));
    expect(view.querySelector("output")?.textContent).toBe("true");
    expect(controlOf(view).getAttribute("aria-checked")).toBe("true");

    const refused = mountSwitch({ refuse: true, onChange }, BindHarness);
    click(controlOf(refused));
    expect(onChange).toHaveBeenLastCalledWith(true, expect.objectContaining({ reason: expect.any(String) }));
    expect(controlOf(refused).getAttribute("aria-checked")).toBe("false");
  });

  it("toggles on Space and suppresses Enter", () => {
    const view = mountSwitch({});
    const enter = key(controlOf(view), "Enter");
    expect(enter.defaultPrevented).toBe(true);
    expect(controlOf(view).getAttribute("aria-checked")).toBe("false");
    key(controlOf(view), " ");
    expect(controlOf(view).getAttribute("aria-checked")).toBe("true");
  });

  it("renders the form carrier only when named and keeps it in step", () => {
    const view = mountSwitch({ name: "wifi", value: "on" });
    const input = view.querySelector<HTMLInputElement>('[data-slot="switch-input"]') as HTMLInputElement;
    expect(input.name).toBe("wifi");
    expect(input.value).toBe("on");
    expect(input.checked).toBe(false);
    click(controlOf(view));
    expect(view.querySelector<HTMLInputElement>("input")?.checked).toBe(true);
  });

  it("refuses read-only edits", () => {
    const onChange = vi.fn();
    const view = mountSwitch({ readOnly: true, onChange });
    click(controlOf(view));
    expect(onChange).not.toHaveBeenCalled();
    expect(controlOf(view).getAttribute("aria-checked")).toBe("false");
  });
});
