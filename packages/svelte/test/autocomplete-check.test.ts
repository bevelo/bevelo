// The autocomplete's combobox, filtering, selection, and controlled text behavior in svelte.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Autocomplete from "../src/autocomplete.svelte";
import BindHarness from "./autocomplete-bind-harness.svelte";

const SUGGESTIONS = ["Apple", "Apricot", "Banana", "Blueberry"];
const apps: Array<Record<string, never>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});
function mountAutocomplete(props: Record<string, unknown>, component: unknown = Autocomplete): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(component as typeof Autocomplete, { target, props }) as never);
  flushSync();
  return target;
}
const field = (root: ParentNode): HTMLInputElement => root.querySelector("input[role='combobox']") as HTMLInputElement;
const popup = (root: ParentNode): HTMLElement => root.querySelector("[data-part='popup']") as HTMLElement;
const rows = (root: ParentNode): HTMLElement[] => [...root.querySelectorAll<HTMLElement>("[role='option']")];
const rowTexts = (root: ParentNode): string[] => rows(root).map((row) => row.textContent ?? "");
const type = (element: HTMLInputElement, value: string): void => {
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
const click = (element: Element): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flushSync();
};
const focus = (element: HTMLElement): void => {
  element.focus();
  flushSync();
};

describe("svelte autocomplete", () => {
  it("renders a closed combobox whose popup is hidden", () => {
    const view = mountAutocomplete({ label: "Fruit", options: SUGGESTIONS });
    expect(field(view).getAttribute("aria-expanded")).toBe("false");
    expect(field(view).getAttribute("aria-controls")).toBe(popup(view).id);
    expect(popup(view).hasAttribute("hidden")).toBe(true);
    expect(rows(view)).toHaveLength(0);
  });

  it("opens on focus and lists every suggestion", () => {
    const view = mountAutocomplete({ label: "Fruit", options: SUGGESTIONS });
    focus(field(view));
    expect(field(view).getAttribute("aria-expanded")).toBe("true");
    expect(popup(view).hasAttribute("hidden")).toBe(false);
    expect(rowTexts(view)).toEqual(SUGGESTIONS);
  });

  it("renders the label row, trigger, and clear control when asked", () => {
    const view = mountAutocomplete({ label: "Fruit", showLabel: true, trigger: true, defaultValue: "Banana", options: SUGGESTIONS });
    const label = view.querySelector("label");
    expect(label?.textContent).toBe("Fruit");
    expect(label?.getAttribute("for")).toBe(field(view).id);
    expect(view.querySelector("[data-part='trigger']")?.getAttribute("aria-label")).toBe("Show Fruit suggestions");
    expect(view.querySelector("[data-part='clear']")?.textContent).toBe("×");
    expect(field(view).value).toBe("Banana");
  });

  it("filters as the user types and reports the query", () => {
    const onQueryChange = vi.fn();
    const view = mountAutocomplete({ options: SUGGESTIONS, onQueryChange });
    type(field(view), "apr");
    expect(onQueryChange).toHaveBeenCalledWith("apr");
    expect(rowTexts(view)).toEqual(["Apricot"]);
    type(field(view), "zzz");
    expect(view.querySelector("[role='status']")?.textContent).toBe("No suggestions");
    expect(rows(view)).toHaveLength(0);
  });

  it("commits a clicked suggestion and reports it", () => {
    const onValueChange = vi.fn();
    const view = mountAutocomplete({ options: SUGGESTIONS, onValueChange });
    type(field(view), "blue");
    click(rows(view)[0]!);
    expect(onValueChange).toHaveBeenCalledWith("Blueberry");
    expect(field(view).value).toBe("Blueberry");
    expect(popup(view).hasAttribute("hidden")).toBe(true);
  });

  it("moves the highlight with arrows and commits on Enter", () => {
    const onChange = vi.fn();
    const view = mountAutocomplete({ options: SUGGESTIONS, onChange });
    key(field(view), "ArrowDown");
    expect(field(view).getAttribute("aria-activedescendant")).toBe(view.querySelector("[role='option'][data-active]")?.id);
    key(field(view), "ArrowDown");
    expect(view.querySelector("[role='option'][data-active]")?.textContent).toBe("Apricot");
    key(field(view), "Enter");
    expect(onChange).toHaveBeenCalledWith("Apricot");
    expect(field(view).value).toBe("Apricot");
  });

  it("closes on Escape and focusout", () => {
    const view = mountAutocomplete({ options: SUGGESTIONS });
    focus(field(view));
    expect(popup(view).hasAttribute("hidden")).toBe(false);
    expect(key(field(view), "Escape").defaultPrevented).toBe(true);
    expect(popup(view).hasAttribute("hidden")).toBe(true);
    focus(field(view));
    field(view).dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
    flushSync();
    expect(popup(view).hasAttribute("hidden")).toBe(true);
  });

  it("accepts a controlled value while keeping the picked text visible", () => {
    const onChange = vi.fn();
    const view = mountAutocomplete({ value: "Apple", options: SUGGESTIONS, onChange });
    type(field(view), "ban");
    click(rows(view)[0]!);
    expect(onChange).toHaveBeenCalledWith("Banana");
    expect(field(view).value).toBe("Banana");
  });

  it("writes typing back through bind:query and keeps a refused query", () => {
    const onQueryChange = vi.fn();
    const view = mountAutocomplete({ options: SUGGESTIONS, onQueryChange }, BindHarness);
    focus(field(view));
    expect(rowTexts(view)).toEqual(["Apple", "Apricot"]);
    type(field(view), "ban");
    expect(onQueryChange).toHaveBeenCalledWith("ban");
    expect(view.querySelector("output")?.textContent).toBe("ban");
    expect(rowTexts(view)).toEqual(["Banana"]);

    const refused = mountAutocomplete({ refuse: true, options: SUGGESTIONS, onQueryChange }, BindHarness);
    type(field(refused), "ban");
    expect(onQueryChange).toHaveBeenLastCalledWith("ban");
    expect(field(refused).value).toBe("ap");
  });

  it("clears the value and focuses the field", () => {
    const onChange = vi.fn();
    const view = mountAutocomplete({ defaultValue: "Banana", options: SUGGESTIONS, onChange });
    click(view.querySelector("[data-part='clear']")!);
    expect(onChange).toHaveBeenCalledWith("");
    expect(field(view).value).toBe("");
    expect(document.activeElement).toBe(field(view));
  });
});
