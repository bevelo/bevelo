// The token input's chips, editor, suggestions, and controlled text behavior in svelte.
import { flushSync, mount, unmount } from "svelte";
import type { Component } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import TokenInput from "../src/token-input.svelte";
import BindHarness from "./form-bind-harness.svelte";

const TOKENS = [
  { id: "red", label: "Red" },
  { id: "blue", label: "Blue" },
];
const apps: Array<Record<string, never>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});
function mountToken(
  props: Record<string, unknown>,
  component: Component<never> = TokenInput as Component<never>,
): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(component, { target, props: props as never }) as never);
  flushSync();
  return target;
}
const editorOf = (root: ParentNode): HTMLInputElement => root.querySelector("[data-part='input-editor']") as HTMLInputElement;
const chipsOf = (root: ParentNode): HTMLElement[] => [...root.querySelectorAll<HTMLElement>("[data-part='input-token']")];
const chipOf = (root: ParentNode, id: string): HTMLElement => chipsOf(root).find((chip) => chip.getAttribute("data-token-id") === id) as HTMLElement;
const typeInto = (element: HTMLInputElement, value: string): void => {
  element.value = value;
  element.dispatchEvent(new InputEvent("input", { bubbles: true }));
  flushSync();
};
const key = (element: Element, key: string): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  flushSync();
  return event;
};
describe("svelte token input", () => {
  it("renders chips with one roving tab stop and the editor", () => {
    const view = mountToken({ tokens: TOKENS, label: "Tags", placeholder: "Add tag" });
    expect((view.firstElementChild as HTMLElement).getAttribute("role")).toBe("group");
    expect(chipsOf(view)).toHaveLength(2);
    expect(chipOf(view, "red").getAttribute("tabindex")).toBe("0");
    expect(chipOf(view, "blue").getAttribute("tabindex")).toBe("-1");
    expect(editorOf(view).getAttribute("placeholder")).toBe("Add tag");
  });

  it("moves chip focus with arrows and removes on Delete", () => {
    const onChange = vi.fn();
    const view = mountToken({ tokens: TOKENS, onChange });
    const red = chipOf(view, "red");
    red.focus();
    key(red, "ArrowRight");
    expect(document.activeElement).toBe(chipOf(view, "blue"));
    key(document.activeElement as Element, "Delete");
    expect(onChange).toHaveBeenCalledWith([TOKENS[0]]);
    expect(document.activeElement).toBe(editorOf(view));
  });

  it("removes the last token on Backspace in an empty editor", () => {
    const onChange = vi.fn();
    const view = mountToken({ tokens: TOKENS, onChange });
    key(editorOf(view), "Backspace");
    expect(onChange).toHaveBeenCalledWith([TOKENS[0]]);
  });

  it("reports a typed token on Enter and clears the editor", () => {
    const onChange = vi.fn();
    const view = mountToken({ tokens: [], onChange });
    typeInto(editorOf(view), "Green");
    key(editorOf(view), "Enter");
    expect(onChange).toHaveBeenCalledWith([{ id: "green", label: "Green" }]);
    expect(editorOf(view).value).toBe("");
  });

  it("opens filtered suggestions, highlights with arrows, and chooses with Enter", () => {
    const onChange = vi.fn();
    const view = mountToken({ tokens: [], suggestions: ["Red", "Green", "Blue"], onChange });
    typeInto(editorOf(view), "e");
    expect(view.querySelector("[role='listbox']")).not.toBeNull();
    expect(view.querySelectorAll("[role='option']")).toHaveLength(3);
    key(editorOf(view), "ArrowDown");
    expect(editorOf(view).getAttribute("aria-activedescendant")).toContain("-0");
    key(editorOf(view), "Enter");
    expect(onChange).toHaveBeenCalledWith([{ id: "red", label: "Red" }]);
  });

  it("keeps a controlled editor value", async () => {
    const onInput = vi.fn();
    const view = mountToken(
      { kind: "token-input", initial: "fixed", refuse: true, props: { tokens: [], onInput } },
      BindHarness,
    );
    typeInto(editorOf(view), "changed");
    expect(onInput).toHaveBeenCalledWith("changed");
    // The host had its turn to pass the text back; a refused change is undone right after.
    await Promise.resolve();
    expect(editorOf(view).value).toBe("fixed");
  });

  it("ignores duplicates and disables the field", () => {
    const onChange = vi.fn();
    const view = mountToken({ tokens: TOKENS, onChange });
    typeInto(editorOf(view), "red");
    key(editorOf(view), "Enter");
    expect(onChange).not.toHaveBeenCalled();

    const disabled = mountToken({ tokens: TOKENS, disabled: true });
    expect(editorOf(disabled).disabled).toBe(true);
    expect(chipsOf(disabled).every((chip) => chip.getAttribute("tabindex") === "-1")).toBe(true);
  });
});
