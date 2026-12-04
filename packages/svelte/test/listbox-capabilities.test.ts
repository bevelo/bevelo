// What Listbox offers beyond its primitive on Svelte: a read-only selection,
// the orientation marker, the highlight report, group headings, custom rows and
// the api.

import { createRawSnippet, flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Listbox from "../src/listbox.svelte";

const apps: Array<Record<string, unknown>> = [];

afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});

const FRUIT = [
  { value: "apple", label: "Apple", group: "Pome" },
  { value: "pear", label: "Pear", group: "Pome" },
  { value: "plum", label: "Plum", group: "Drupe" },
  { value: "kiwi", label: "Kiwi", disabled: true },
];

function view(props: Record<string, unknown>) {
  const target = document.createElement("div");
  document.body.append(target);
  const app = mount(Listbox, { target, props: props as never }) as Record<string, unknown>;
  apps.push(app);
  flushSync();
  return { app, root: document.querySelector<HTMLElement>('[role="listbox"]')! };
}

const key = (element: Element, name: string): void => {
  element.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
  flushSync();
};

describe("Listbox capabilities (Svelte)", () => {
  it("capability(listbox.read-only) pins the selection and marks the list read-only", () => {
    const onChange = vi.fn();
    const { root } = view({ label: "Fruit", options: FRUIT, readOnly: true, defaultValue: "pear", onChange });
    expect(root.getAttribute("aria-readonly")).toBe("true");
    document.querySelector<HTMLElement>('[role="option"]')!.click();
    flushSync();
    expect(onChange).not.toHaveBeenCalled();
    expect(document.querySelector('[role="option"][aria-selected="true"]')?.textContent).toContain("Pear");
  });

  it("capability(listbox.orientation) writes the axis on the root", () => {
    const { root } = view({ label: "Fruit", options: FRUIT, orientation: "horizontal" });
    expect(root.getAttribute("data-orientation")).toBe("horizontal");
  });

  it("capability(listbox.highlight) reports the row the keyboard moves to", () => {
    const onHighlight = vi.fn();
    const { root } = view({ label: "Fruit", options: FRUIT, onHighlight });
    key(root, "ArrowDown");
    expect(onHighlight).toHaveBeenLastCalledWith("pear", { index: 1 });
  });

  it("capability(listbox.groups) capability(listbox.items) renders group headings and custom rows with their state", () => {
    view({
      label: "Fruit",
      options: FRUIT,
      defaultValue: "plum",
      indicator: true,
      checkmark: "●",
      groupLabel: createRawSnippet((group: () => string) => ({ render: () => `<span>— ${group()}</span>` })),
      item: createRawSnippet((option: () => { label: string }, state: () => { selected: boolean }) => ({
        render: () => `<span>${option().label}${state().selected ? " (picked)" : ""}</span>`,
      })),
    });
    const headings = [...document.querySelectorAll('[role="group"] > [data-part="label"]')];
    expect(headings.map((heading) => heading.textContent)).toEqual(["— Pome", "— Drupe"]);
    expect(headings[0]!.getAttribute("aria-hidden")).toBe("true");
    const plum = document.querySelector<HTMLElement>('[role="option"][aria-selected="true"]')!;
    expect(plum.textContent).toContain("Plum (picked)");
    expect(plum.querySelector('[data-part="indicator"]')?.textContent).toBe("●");
  });

  it("capability(listbox.controller) api() selects all, clears and focuses", () => {
    const onChange = vi.fn();
    const { app } = view({ label: "Fruit", options: FRUIT, multiple: true, onChange });
    const api = (app.api as () => { selectAll(): void; clear(): void; focus(): void; values(): string[] })();
    api.selectAll();
    flushSync();
    expect(api.values()).toEqual(["apple", "pear", "plum"]);
    expect(onChange).toHaveBeenLastCalledWith(["apple", "pear", "plum"], expect.objectContaining({ reason: "imperative" }));
    api.clear();
    flushSync();
    expect(api.values()).toEqual([]);
    api.focus();
    expect(document.activeElement?.getAttribute("role")).toBe("option");
  });
});
