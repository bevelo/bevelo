// The password input's reveal contract, controlled value, and strength meter in svelte.
import { flushSync, mount, unmount } from "svelte";
import type { Component } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import PasswordInput from "../src/password-input.svelte";
import BindHarness from "./form-bind-harness.svelte";

const apps: Array<Record<string, never>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});
function mountPassword(
  props: Record<string, unknown>,
  component: Component<never> = PasswordInput as Component<never>,
): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(component, { target, props: props as never }) as never);
  flushSync();
  return target;
}
const controlOf = (root: ParentNode): HTMLInputElement => root.querySelector("[data-slot='password-input-control']") as HTMLInputElement;
const toggleOf = (root: ParentNode): HTMLElement => root.querySelector("[data-slot='password-input-toggle']") as HTMLElement;
const levelsOf = (root: ParentNode): HTMLElement[] => [...root.querySelectorAll<HTMLElement>("[data-level]")];
const click = (element: Element): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flushSync();
};
const type = (element: HTMLInputElement, value: string): void => {
  element.value = value;
  element.dispatchEvent(new InputEvent("input", { bubbles: true }));
  flushSync();
};

describe("svelte password input", () => {
  it("renders the masked control, toggle, hint, and strength meter", () => {
    const view = mountPassword({ label: "Password", id: "pw" });
    const control = controlOf(view);
    expect(control.type).toBe("password");
    expect(control.getAttribute("aria-describedby")).toBe("pw-hint");
    expect(toggleOf(view).getAttribute("aria-label")).toBe("Show password");
    expect(view.querySelector("[data-hint]")?.textContent).toBe("Password characters are hidden.");
    expect(levelsOf(view)).toHaveLength(4);
  });

  it("types through the primitive and lights the strength levels", () => {
    const onChange = vi.fn();
    const view = mountPassword({ onChange });
    type(controlOf(view), "LongPassword1!");
    expect(onChange).toHaveBeenLastCalledWith("LongPassword1!");
    expect(controlOf(view).value).toBe("LongPassword1!");
    expect(view.querySelector("[data-slot='strength']")?.getAttribute("data-strength")).toBe("4");
    expect(levelsOf(view).map((level) => level.hasAttribute("data-on"))).toEqual([true, true, true, true]);
  });

  it("reveals and hides through the toggle", () => {
    const view = mountPassword({ defaultValue: "secret" });
    click(toggleOf(view));
    expect(controlOf(view).type).toBe("text");
    expect(toggleOf(view).getAttribute("aria-pressed")).toBe("true");
    expect(view.querySelector("[data-hint]")?.textContent).toBe("Password characters are visible.");
    click(toggleOf(view));
    expect(controlOf(view).type).toBe("password");
    expect(toggleOf(view).getAttribute("aria-pressed")).toBe("false");
  });

  it("keeps a controlled value", async () => {
    const onChange = vi.fn();
    const view = mountPassword({ kind: "password-input", initial: "fixed", refuse: true, props: { onChange } }, BindHarness);
    type(controlOf(view), "changed");
    expect(onChange).toHaveBeenCalledWith("changed");
    // The host had its turn to pass the text back; a refused change is undone right after.
    await Promise.resolve();
    expect(controlOf(view).value).toBe("fixed");
  });

  it("omits the strength meter when showStrength is false", () => {
    const view = mountPassword({ showStrength: false });
    expect(view.querySelector("[data-slot='strength']")).toBeNull();
    expect(levelsOf(view)).toHaveLength(0);
  });

  it("disables the control and toggle together", () => {
    const view = mountPassword({ disabled: true });
    expect(controlOf(view).disabled).toBe(true);
    expect((toggleOf(view) as HTMLButtonElement).disabled).toBe(true);
    expect(toggleOf(view).getAttribute("tabindex")).toBe("-1");
  });
});
