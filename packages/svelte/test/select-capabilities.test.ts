// Select's capabilities beyond the primitive's options, driven through the DOM.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Select from "../src/select.svelte";
import type { SelectApi } from "../src/select.svelte";
import SnippetsHarness from "./select-snippets-harness.svelte";
import AsyncHarness from "./select-async-harness.svelte";

const FRUITS = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "cherry", label: "Cherry", disabled: true },
  { value: "date", label: "Date" },
];

const apps: object[] = [];
afterEach(async () => {
  vi.useRealTimers();
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});

function render(props: Record<string, unknown>, component: unknown = Select): { target: HTMLElement; app: Record<string, unknown> } {
  const target = document.createElement("div");
  document.body.append(target);
  const app = mount(component as typeof Select, { target, props: props as never }) as unknown as Record<string, unknown>;
  apps.push(app);
  flushSync();
  return { target, app };
}

const trigger = (root: ParentNode): HTMLButtonElement => root.querySelector("button[role='combobox']") as HTMLButtonElement;
const panel = (): HTMLElement | null => document.querySelector("[data-select-panel]");
const options = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>("[role='option']")];
const click = (element: Element): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flushSync();
};
const key = (element: Element, name: string): void => {
  element.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
  flushSync();
};
const type = (element: HTMLInputElement, value: string): void => {
  element.value = value;
  element.dispatchEvent(new InputEvent("input", { bubbles: true }));
  flushSync();
};
const search = (): HTMLInputElement => document.querySelector("[data-select-panel] input") as HTMLInputElement;

describe("svelte select capabilities", () => {
  it("capability(select.placement) composes side and align into the panel's placement", () => {
    const { target } = render({ label: "Fruit", options: FRUITS, side: "top", align: "start" });
    const button = trigger(target);
    button.getBoundingClientRect = () => new DOMRect(200, 400, 120, 32);
    click(button);
    expect(panel()?.getAttribute("data-placement")).toBe("top-start");
  });

  it("capability(select.query-change) reports the search field's text", () => {
    const onQueryChange = vi.fn();
    const { target } = render({ label: "Fruit", options: FRUITS, searchable: true, onQueryChange });
    click(trigger(target));
    type(search(), "ba");
    expect(onQueryChange).toHaveBeenLastCalledWith("ba");
    expect(options().map((row) => row.textContent)).toEqual(["Banana"]);
  });

  it("capability(select.highlight) reports the highlighted value and its index", () => {
    const onHighlight = vi.fn();
    const { target } = render({ label: "Fruit", options: FRUITS, onHighlight });
    click(trigger(target));
    onHighlight.mockClear();
    // Focus is on the first option while the list is open.
    key(document.activeElement as HTMLElement, "ArrowDown");
    const [value, details] = onHighlight.mock.calls.at(-1)!;
    expect(details).toEqual({ index: FRUITS.findIndex((fruit) => fruit.value === value) });
    expect(options()[details.index]?.getAttribute("data-highlighted")).toBe("");
  });

  it("capability(select.container) portals the panel into the given container", () => {
    const container = document.createElement("section");
    document.body.append(container);
    const { target } = render({ label: "Fruit", options: FRUITS, container: () => container });
    click(trigger(target));
    expect(panel()?.parentElement).toBe(container);
    expect(container.querySelectorAll("[role='option']")).toHaveLength(4);
  });

  it("capability(select.controller) api() focuses, sets and reads the value", () => {
    const onChange = vi.fn();
    const { target, app } = render({ label: "Fruit", options: FRUITS, onChange });
    const api = (app["api"] as () => SelectApi)();
    api.focus();
    expect(document.activeElement).toBe(trigger(target));
    api.setValue("banana");
    flushSync();
    expect(api.getValue()).toBe("banana");
    expect(onChange).toHaveBeenLastCalledWith("banana", expect.objectContaining({ reason: "item-press" }));
    api.setValue(null);
    flushSync();
    expect(api.getValue()).toBeUndefined();
    api.open();
    flushSync();
    expect(trigger(target).getAttribute("aria-expanded")).toBe("true");
  });

  it("capability(select.controller) setValue with an array replaces a multiple selection", () => {
    const { app } = render({ label: "Fruit", options: FRUITS, multiple: true, defaultValue: ["apple"] });
    const api = (app["api"] as () => SelectApi)();
    api.setValue(["banana", "date"]);
    flushSync();
    expect(api.getValue()).toEqual(["banana", "date"]);
  });

  it("capability(select.custom-rendering) renders rows, the trigger value and the select-all text from the host", () => {
    const { target } = render(
      { label: "Fruit", options: FRUITS, multiple: true, selectAll: true, selectAllLabel: "Every fruit", defaultValue: ["apple"] },
      SnippetsHarness,
    );
    expect(target.querySelector("[data-test-value]")?.textContent).toBe("Apple|Apple|apple");
    click(trigger(target));
    const rows = [...document.querySelectorAll("[data-test-row]")].map((row) => row.textContent);
    expect(rows).toEqual(["Apple:0:true:true:false", "Banana:1:false:false:false", "Cherry:2:false:false:true", "Date:3:false:false:false"]);
    expect(document.querySelector("[data-part='all']")?.textContent).toBe("Every fruit");
    click(options().find((row) => row.textContent?.startsWith("Banana"))!);
    expect(target.querySelector("[data-test-value]")?.textContent).toContain("|Apple,Banana|apple,banana");
  });

  it("capability(select.custom-rendering) reports a placeholder with nothing selected", () => {
    const { target } = render({ label: "Fruit", options: FRUITS, placeholder: "Pick" }, SnippetsHarness);
    expect(target.querySelector("[data-test-value]")?.textContent).toBe("none");
  });

  it("capability(select.groups) renders grouped options inside a labelled group", () => {
    const grouped = [
      { value: "apple", label: "Apple", group: "Tree" },
      { value: "pear", label: "Pear", group: "Tree" },
      { value: "grape", label: "Grape", group: "Vine" },
    ];
    const { target } = render({ label: "Fruit", options: grouped });
    click(trigger(target));
    const groups = [...document.querySelectorAll<HTMLElement>("[role='group']")];
    expect(groups).toHaveLength(2);
    const label = groups[0]!.querySelector("[data-part='label']");
    expect(label?.textContent).toBe("Tree");
    expect(groups[0]!.querySelectorAll("[role='option']")).toHaveLength(2);
    expect(groups[1]!.querySelectorAll("[role='option']")).toHaveLength(1);
  });

  it("capability(select.empty) renders the host's empty content when search filters every row", () => {
    const { target } = render({ label: "Fruit", options: FRUITS, searchable: true, status: "ready" }, SnippetsHarness);
    click(trigger(target));
    expect(document.querySelector("[data-part='empty']")).toBeNull();
    type(search(), "zz");
    expect(document.querySelector("[data-select-panel] div[data-part='empty']")?.textContent).toBe("true:0:zz:ready:false");
  });

  it("capability(select.async) loads options for the search text through useAsyncOptions", async () => {
    vi.useFakeTimers();
    const countries = [
      { value: "fr", label: "France" },
      { value: "fi", label: "Finland" },
      { value: "de", label: "Germany" },
    ];
    const load = vi.fn((query: string) =>
      Promise.resolve({ items: countries.filter((country) => country.label.toLowerCase().includes(query.toLowerCase())) }),
    );
    const { target } = render({ load }, AsyncHarness);
    click(trigger(target));
    await vi.runAllTimersAsync();
    flushSync();
    expect(load).toHaveBeenCalledWith("", expect.objectContaining({ page: 0 }));
    expect(options().map((row) => row.textContent)).toEqual(["France", "Finland", "Germany"]);
    expect(document.querySelector("[data-part='status']")?.textContent).toBe("3 shown");
    type(search(), "fr");
    expect(document.querySelector("[data-part='status']")?.textContent).toBe("Loading");
    await vi.advanceTimersByTimeAsync(150);
    flushSync();
    expect(load).toHaveBeenLastCalledWith("fr", expect.objectContaining({ page: 0 }));
    expect(options().map((row) => row.textContent)).toEqual(["France"]);
    expect(document.querySelector("[data-part='status']")?.textContent).toBe("1 shown");
  });
});
