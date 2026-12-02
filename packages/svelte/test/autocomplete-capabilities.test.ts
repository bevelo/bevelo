// Autocomplete's capabilities beyond the primitive's options, driven through the DOM.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Autocomplete from "../src/autocomplete.svelte";
import type { AutocompleteApi } from "../src/autocomplete.svelte";
import SnippetsHarness from "./autocomplete-snippets-harness.svelte";
import AsyncHarness from "./autocomplete-async-harness.svelte";
import OpenHarness from "./autocomplete-open-harness.svelte";

const FRUITS = ["Apple", "Apricot", "Banana", "Blueberry"];

const apps: object[] = [];
afterEach(async () => {
  vi.useRealTimers();
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});

function render(props: Record<string, unknown>, component: unknown = Autocomplete): { target: HTMLElement; app: Record<string, unknown> } {
  const target = document.createElement("div");
  document.body.append(target);
  const app = mount(component as typeof Autocomplete, { target, props: props as never }) as unknown as Record<string, unknown>;
  apps.push(app);
  flushSync();
  return { target, app };
}

const field = (root: ParentNode): HTMLInputElement => root.querySelector("input[role='combobox']") as HTMLInputElement;
const rows = (root: ParentNode): HTMLElement[] => [...root.querySelectorAll<HTMLElement>("[role='option']")];
const rowTexts = (root: ParentNode): string[] => rows(root).map((row) => row.textContent ?? "");
const type = (element: HTMLInputElement, value: string): void => {
  element.value = value;
  element.dispatchEvent(new InputEvent("input", { bubbles: true }));
  flushSync();
};
const key = (element: Element, name: string): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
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
const activeText = (root: ParentNode): string | undefined =>
  rows(root).find((row) => row.hasAttribute("data-highlighted"))?.textContent ?? undefined;

describe("svelte autocomplete capabilities", () => {
  it("capability(autocomplete.read-only) never opens, clears or commits", () => {
    const onOpenChange = vi.fn();
    const onChange = vi.fn();
    const { target } = render({ options: FRUITS, readOnly: true, trigger: true, defaultValue: "Apple", onOpenChange, onChange });
    const input = field(target);
    expect(input.hasAttribute("readonly")).toBe(true);
    expect(target.querySelector("[data-part='clear']")).toBeNull();
    focus(input);
    key(input, "ArrowDown");
    key(input, "Enter");
    click(target.querySelector("[data-part='trigger']")!);
    expect(input.getAttribute("aria-expanded")).toBe("false");
    expect(rows(target)).toHaveLength(0);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    expect(input.value).toBe("Apple");
  });

  it("capability(autocomplete.status) renders the status region and the empty content from the host", () => {
    const { target } = render({ options: FRUITS, status: "ready" }, SnippetsHarness);
    focus(field(target));
    expect(target.querySelector("div[role='status'][data-part='status']")?.textContent).toBe("4 for  (ready)");
    type(field(target), "zz");
    expect(target.querySelector("[data-part='empty']")?.textContent).toBe("No match for zz");
  });

  it("capability(autocomplete.status) a loading status drives the loading part", () => {
    const { target } = render({ options: FRUITS, status: "loading" }, SnippetsHarness);
    focus(field(target));
    expect(target.querySelector("[data-part='status']")?.textContent).toBe("Searching");
    expect(target.querySelector("[data-part='loading']")?.textContent).toBe("Loading");
    expect(rows(target)).toHaveLength(0);
  });

  it("capability(autocomplete.open) reports every transition and follows bind:open", () => {
    const onOpenChange = vi.fn();
    const { target } = render({ options: FRUITS, onOpenChange }, SnippetsHarness);
    focus(field(target));
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    expect(target.querySelector("output")?.textContent).toBe("true");
    key(field(target), "Escape");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(target.querySelector("output")?.textContent).toBe("false");
    expect(onOpenChange).toHaveBeenCalledTimes(2);
  });

  it("capability(autocomplete.open) defaultOpen starts open without a report", () => {
    const onOpenChange = vi.fn();
    const { target } = render({ options: FRUITS, defaultOpen: true, onOpenChange });
    expect(field(target).getAttribute("aria-expanded")).toBe("true");
    expect(rowTexts(target)).toEqual(FRUITS);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("capability(autocomplete.open) a controlled open is restored after a gesture closes it", () => {
    const onOpenChange = vi.fn();
    const { target } = render({ options: FRUITS, onOpenChange }, OpenHarness);
    const input = field(target);
    expect(input.getAttribute("aria-expanded")).toBe("true");
    key(input, "Escape");
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(input.getAttribute("aria-expanded")).toBe("true");
  });

  it("capability(autocomplete.loop) wraps the arrows at both ends", () => {
    const { target } = render({ options: FRUITS, loop: true });
    const input = field(target);
    focus(input);
    key(input, "ArrowUp");
    expect(activeText(target)).toBe("Blueberry");
    key(input, "ArrowDown");
    expect(activeText(target)).toBe("Apple");
    key(input, "ArrowUp");
    expect(activeText(target)).toBe("Blueberry");
  });

  it("capability(autocomplete.loop) stops at the ends without loop", () => {
    const { target } = render({ options: FRUITS });
    const input = field(target);
    focus(input);
    key(input, "ArrowUp");
    key(input, "ArrowDown");
    key(input, "ArrowDown");
    key(input, "ArrowDown");
    key(input, "ArrowDown");
    expect(activeText(target)).toBe("Blueberry");
  });

  it("capability(autocomplete.submit) submits a chosen suggestion but never a clear", () => {
    const onSubmit = vi.fn();
    const { target } = render({ options: FRUITS, submitOnSelect: true, onSubmit });
    const input = field(target);
    focus(input);
    key(input, "ArrowDown");
    key(input, "Enter");
    expect(onSubmit).toHaveBeenLastCalledWith("Apple");
    key(input, "ArrowDown");
    click(rows(target)[2]!);
    expect(onSubmit).toHaveBeenLastCalledWith("Banana");
    click(target.querySelector("[data-part='clear']")!);
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it("capability(autocomplete.items) renders groups and separators around the visible suggestions", () => {
    const items = [
      "Lemon",
      { type: "separator" },
      { type: "group", label: "Tree", items: ["Apple", "Apricot"] },
      { type: "group", label: "Berries", items: ["Blueberry"] },
    ];
    const { target } = render({ items, options: ["ignored"] });
    const input = field(target);
    focus(input);
    expect(rowTexts(target)).toEqual(["Lemon", "Apple", "Apricot", "Blueberry"]);
    expect(target.querySelectorAll("div[role='separator'][data-part='separator']")).toHaveLength(1);
    const groups = [...target.querySelectorAll<HTMLElement>("div[role='group'][data-part='group']")];
    expect(groups).toHaveLength(2);
    const label = target.querySelector(`#${groups[0]!.getAttribute("aria-labelledby")}`);
    expect(label?.getAttribute("data-part")).toBe("label");
    expect(label?.getAttribute("data-scope")).toBe("group");
    expect(label?.textContent).toBe("Tree");
    expect(rows(groups[0]!).map((row) => row.id)).toEqual([rows(target)[1]!.id, rows(target)[2]!.id]);
    type(input, "ap");
    expect(rowTexts(target)).toEqual(["Apple", "Apricot"]);
    expect(target.querySelectorAll("[role='group']")).toHaveLength(1);
    expect(target.querySelectorAll("[role='separator']")).toHaveLength(0);
    key(input, "ArrowDown");
    key(input, "ArrowDown");
    key(input, "Enter");
    expect(input.value).toBe("Apricot");
  });

  it("capability(autocomplete.items) emptyItems are the suggestions while the field is blank", () => {
    const recent = [{ type: "group", label: "Recent", items: ["Banana"] }];
    const { target } = render({ items: FRUITS, emptyItems: recent });
    const input = field(target);
    focus(input);
    expect(rowTexts(target)).toEqual(["Banana"]);
    expect(target.querySelector("[data-scope='group']")?.textContent).toBe("Recent");
    type(input, "ap");
    expect(rowTexts(target)).toEqual(["Apple", "Apricot"]);
  });

  it("capability(autocomplete.form) puts name, form and required on the input", () => {
    const form = document.createElement("form");
    form.id = "order";
    document.body.append(form);
    const { target } = render({ options: FRUITS, name: "fruit", form: "order", required: true, defaultValue: "Apple" });
    const input = field(target);
    expect(input.name).toBe("fruit");
    expect(input.form).toBe(form);
    expect(input.required).toBe(true);
    expect(new FormData(form).get("fruit")).toBe("Apple");
    type(input, "");
    expect(input.checkValidity()).toBe(false);
  });

  it("capability(autocomplete.highlight) reports the highlighted suggestion and its index", () => {
    const onHighlight = vi.fn();
    const { target } = render({ options: FRUITS, onHighlight });
    const input = field(target);
    focus(input);
    key(input, "ArrowDown");
    expect(onHighlight).toHaveBeenLastCalledWith("Apple", { index: 0 });
    key(input, "ArrowDown");
    expect(onHighlight).toHaveBeenLastCalledWith("Apricot", { index: 1 });
    key(input, "Escape");
    expect(onHighlight).toHaveBeenLastCalledWith(undefined, { index: -1 });
  });

  it("capability(autocomplete.controller) api() drives the primitive and focuses the input", () => {
    const onChange = vi.fn();
    const { target, app } = render({ options: FRUITS, onChange });
    const api = (app["api"] as () => AutocompleteApi)();
    api.focus();
    flushSync();
    expect(document.activeElement).toBe(field(target));
    api.open();
    flushSync();
    expect(field(target).getAttribute("aria-expanded")).toBe("true");
    api.setValue("Banana");
    flushSync();
    expect(onChange).toHaveBeenLastCalledWith("Banana");
    expect(field(target).value).toBe("Banana");
    expect(api.value()).toBe("Banana");
  });

  it("capability(autocomplete.custom-rendering) the item snippet receives the match segments", () => {
    const { target } = render({ options: FRUITS }, SnippetsHarness);
    const input = field(target);
    type(input, "ap");
    const marks = [...target.querySelectorAll("[data-test-row] mark")].map((mark) => mark.textContent);
    expect(marks).toEqual(["Ap", "Ap"]);
    expect(rowTexts(target)).toEqual(["Apple:0", "Apricot:1"]);
    key(input, "ArrowDown");
    expect(target.querySelector("[data-test-row][data-active]")?.textContent).toBe("Apple:0");
  });

  it("capability(autocomplete.custom-rendering) option icons keep rendering beside the snippet", () => {
    const { target } = render({ options: FRUITS, optionIcons: { Apple: "A" } }, SnippetsHarness);
    focus(field(target));
    expect(rows(target)[0]!.querySelector("[data-part='icon']")?.textContent).toBe("A");
  });

  it("capability(autocomplete.async) loads suggestions for the typed text through useAsyncOptions", async () => {
    vi.useFakeTimers();
    const cities = ["Paris", "Prague", "Rome"];
    const load = vi.fn((query: string) =>
      Promise.resolve(cities.filter((city) => city.toLowerCase().startsWith(query.toLowerCase()))),
    );
    const { target } = render({ load }, AsyncHarness);
    const input = field(target);
    focus(input);
    type(input, "p");
    expect(target.querySelector("[data-part='status']")?.textContent).toBe("Searching");
    expect(load).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    flushSync();
    expect(load).toHaveBeenCalledWith("p", expect.objectContaining({ page: 0 }));
    expect(rowTexts(target)).toEqual(["Paris", "Prague"]);
    expect(target.querySelector("[data-part='status']")?.textContent).toBe("2 cities");
    type(input, "pa");
    type(input, "par");
    await vi.advanceTimersByTimeAsync(200);
    flushSync();
    expect(load).toHaveBeenCalledTimes(2);
    expect(rowTexts(target)).toEqual(["Paris"]);
  });
});
