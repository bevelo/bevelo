// What Combobox and Listbox offer beyond their primitives on the web adapter:
// the composed <bevelo-combobox-root> over the host's own markup, the data
// path's api and container, and the listbox's read-only, orientation,
// highlight, group headings and api.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import "../src/elements";
import type { UiComboboxRootElement } from "../src/elements/combobox";

afterEach(() => {
  document.body.innerHTML = "";
  document.querySelectorAll("[data-portal]").forEach((node) => node.remove());
});

const settle = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
  flush();
};

const ROWS = `
  <div data-part="option" data-value="berlin"><span data-part="label">Berlin</span><span data-part="indicator">✓</span></div>
  <div data-part="option" data-value="bern"><span data-part="label">Bern</span><span data-part="indicator">✓</span></div>
  <div data-part="option" data-value="oslo"><span data-part="label">Oslo</span><span data-part="indicator">✓</span></div>`;

async function root(attributes: string, body: string, setup?: (element: UiComboboxRootElement) => void) {
  const host = document.createElement("div");
  host.innerHTML = `<bevelo-combobox-root ${attributes}>${body}</bevelo-combobox-root>`;
  const element = host.firstElementChild as UiComboboxRootElement;
  setup?.(element);
  document.body.append(host);
  await settle();
  const input = element.querySelector<HTMLInputElement>('[data-part="input"]')!;
  const options = (): HTMLElement[] => [...element.querySelectorAll<HTMLElement>('[data-part="option"]')].filter((row) => !row.hidden);
  const key = async (name: string): Promise<KeyboardEvent> => {
    const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
    input.dispatchEvent(event);
    await settle();
    return event;
  };
  const type = async (text: string): Promise<void> => {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
  };
  const click = async (selector: string | Element): Promise<void> => {
    const target = typeof selector === "string" ? element.querySelector<HTMLElement>(selector)! : (selector as HTMLElement);
    target.click();
    await settle();
  };
  const events = (name: string): unknown[] => {
    const seen: unknown[] = [];
    element.addEventListener(name, (event) => seen.push((event as CustomEvent).detail));
    return seen;
  };
  return { element, input, options, key, type, click, events };
}

const basic = `<input data-part="input" /><div data-part="content"><div data-part="list">${ROWS}</div></div>`;

describe("<bevelo-combobox-root>", () => {
  it("capability(combobox.compound) wires the input, trigger, label, clear, empty, status and value icon", async () => {
    const v = await root(
      'label="City"',
      `<label data-part="label">City</label><span data-part="value-icon" aria-hidden="true">★</span>
       <input data-part="input" /><button data-part="trigger">▾</button><button data-part="clear">×</button>
       <div data-part="content"><div data-part="list">${ROWS}</div><div data-part="empty">Nothing</div>
       <div data-part="status" data-text="{count} results"></div></div>`,
    );
    const opens = v.events("bevelo-open-change");
    expect(v.element.querySelector("label")?.htmlFor).toBe(v.input.id);
    expect(v.input.getAttribute("role")).toBe("combobox");
    await v.click('[data-part="trigger"]');
    expect(opens[0]).toEqual([true, expect.objectContaining({ reason: "imperative" })]);
    expect(v.element.querySelector<HTMLElement>('[data-part="content"]')!.hidden).toBe(false);
    expect(v.element.querySelector('[role="listbox"]')?.id).toBe(v.input.getAttribute("aria-controls"));
    expect(v.element.querySelector('[data-part="status"]')?.textContent).toBe("3 results");
    await v.type("zzz");
    expect(v.options()).toHaveLength(0);
    expect(v.element.querySelector<HTMLElement>('[data-part="empty"]')!.hidden).toBe(false);
    await v.click('[data-part="clear"]');
    expect(v.input.value).toBe("");
    expect(v.options()).toHaveLength(3);
  });

  it("capability(combobox.multiple) chips, chip removal, select-all, value text and maxSelected", async () => {
    const v = await root(
      'multiple max-selected="2" default-value="berlin" default-open',
      `<div data-part="chips"><template><span><span data-chip-label></span><button data-part="chip-remove">×</button></span></template>
         <span data-part="chips-overflow" data-text="{count} chosen"></span></div>
       <span data-part="value"></span>
       <input data-part="input" /><div data-part="content"><div data-part="select-all">Select all</div><div data-part="list">${ROWS}</div></div>`,
    );
    const changes = v.events("bevelo-change");
    expect(v.element.querySelector('[role="listbox"]')?.getAttribute("aria-multiselectable")).toBe("true");
    await v.click(v.options()[1]!);
    expect(changes.at(-1)).toEqual([["berlin", "bern"], expect.objectContaining({ reason: "item-press" })]);
    expect([...v.element.querySelectorAll("[data-chip-label]")].map((chip) => chip.textContent)).toEqual(["Berlin", "Bern"]);
    expect(v.element.querySelector('[data-part="chips-overflow"]')?.textContent).toBe("2 chosen");
    expect(v.element.querySelector('[data-part="value"]')?.textContent).toBe("Berlin, Bern");
    const oslo = v.options()[2]!;
    expect(oslo.getAttribute("aria-disabled")).toBe("true");
    await v.click(oslo);
    expect(changes).toHaveLength(1);
    await v.click('[data-part="chip-remove"]');
    expect(changes.at(-1)).toEqual([["bern"], expect.objectContaining({ reason: "chip-remove" })]);
    await v.click('[data-part="select-all"]');
    expect(changes.at(-1)).toEqual([["berlin", "bern", "oslo"], expect.objectContaining({ reason: "select-all" })]);
  });

  it("capability(combobox.custom-value) Enter with no highlighted row chooses the typed text", async () => {
    const v = await root("allow-custom-value", basic);
    const changes = v.events("bevelo-change");
    await v.type("Lisbon");
    expect((await v.key("Enter")).defaultPrevented).toBe(true);
    expect(changes[0]).toEqual(["Lisbon", expect.objectContaining({ reason: "item-press" })]);
    expect(v.input.value).toBe("Lisbon");
  });

  it("capability(combobox.create) the create row reports the typed text and shows a pending promise", async () => {
    let finish: () => void = () => {};
    const onCreate = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const v = await root(
      "default-open",
      `<input data-part="input" /><div data-part="content"><div data-part="list">${ROWS}</div>
       <div data-part="create" data-text="Add {query}"></div></div>`,
      (element) => (element.onCreate = onCreate),
    );
    const created = v.events("bevelo-create");
    const row = v.element.querySelector<HTMLElement>('[data-part="create"]')!;
    expect(row.hidden).toBe(true);
    await v.type(" Rome ");
    expect(row.hidden).toBe(false);
    expect(row.textContent).toBe("Add Rome");
    await v.click(row);
    expect(created).toEqual(["Rome"]);
    expect(onCreate).toHaveBeenCalledWith("Rome");
    expect(row.hasAttribute("aria-busy")).toBe(true);
    finish();
    await settle();
    expect(row.hasAttribute("aria-busy")).toBe(false);
  });

  it("capability(combobox.query) default-query starts the field and filters the rows", async () => {
    const v = await root('default-query="ber" default-open', basic);
    expect(v.input.value).toBe("ber");
    expect(v.options().map((row) => row.dataset.value)).toEqual(["berlin", "bern"]);
  });

  it("capability(combobox.highlight) capability(combobox.loop) the arrows report the highlight and wrap only with loop", async () => {
    const v = await root("", basic);
    const highlights = v.events("bevelo-highlight");
    await v.key("ArrowDown");
    expect(highlights.at(-1)).toEqual(["berlin", { index: 0 }]);
    expect(v.input.getAttribute("aria-activedescendant")).toBe(v.options()[0]!.id);
    expect(v.options()[0]!.hasAttribute("data-highlighted")).toBe(true);
    await v.key("ArrowUp");
    expect(highlights.at(-1)).toEqual(["oslo", { index: 2 }]);
    document.body.innerHTML = "";

    const bounded = await root('loop="false" default-open', basic);
    const stuck = bounded.events("bevelo-highlight");
    await bounded.key("ArrowDown");
    await bounded.key("ArrowUp");
    expect(stuck).toHaveLength(1);
  });

  it("capability(combobox.read-only) a read-only combobox never opens or changes", async () => {
    const v = await root('read-only default-value="oslo"', basic);
    const opens = v.events("bevelo-open-change");
    expect(v.input.readOnly).toBe(true);
    await v.key("ArrowDown");
    expect(opens).toEqual([]);
    expect(v.element.querySelector<HTMLElement>('[data-part="content"]')!.hidden).toBe(true);
  });

  it("capability(combobox.custom-items) rows are the host's markup, with state written on them and the query marked", async () => {
    const v = await root(
      'highlight-matches default-open',
      `<input data-part="input" /><div data-part="content"><div data-part="list">${ROWS.replace(
        'data-value="oslo"',
        'data-value="oslo" data-disabled',
      )}</div></div>`,
    );
    await v.click(v.options()[1]!);
    await v.type("er");
    const [berlin, bern] = v.options();
    expect(berlin!.querySelector("mark")?.textContent).toBe("er");
    expect(bern!.getAttribute("aria-selected")).toBe("true");
    expect(bern!.querySelector<HTMLElement>('[data-part="indicator"]')!.hidden).toBe(false);
    expect(berlin!.querySelector<HTMLElement>('[data-part="indicator"]')!.hidden).toBe(true);
    await v.type("");
    expect(v.options()[2]!.getAttribute("aria-disabled")).toBe("true");
  });

  it("capability(combobox.groups) groups are labelled and separated", async () => {
    const v = await root(
      "default-open",
      `<input data-part="input" /><div data-part="content"><div data-part="list">
        <div data-part="group"><div data-part="label" data-scope="group">Germany</div><div data-part="option" data-value="berlin">Berlin</div></div>
        <div data-part="separator"></div>
        <div data-part="group"><div data-part="label" data-scope="group">Norway</div><div data-part="option" data-value="oslo">Oslo</div></div>
      </div></div>`,
    );
    const groups = [...v.element.querySelectorAll<HTMLElement>('[role="group"]')];
    expect(groups).toHaveLength(2);
    expect(document.getElementById(groups[1]!.getAttribute("aria-labelledby")!)?.textContent).toBe("Norway");
    expect(v.element.querySelectorAll('[role="separator"]')).toHaveLength(1);
    await v.key("ArrowDown");
    await v.key("ArrowDown");
    expect(v.input.getAttribute("aria-activedescendant")).toBe(v.options()[1]!.id);
  });

  it("capability(combobox.controller) the composed api opens, sets, reads and focuses; the data path adds the helpers", async () => {
    const v = await root("multiple", basic);
    v.element.api.open();
    await settle();
    expect(v.element.api.isOpen()).toBe(true);
    v.element.api.setValue(["oslo", "bern"]);
    expect(v.element.api.getValue()).toEqual(["oslo", "bern"]);
    v.element.api.focus();
    expect(document.activeElement).toBe(v.input);

    const combobox = document.createElement("bevelo-combobox");
    combobox.label = "City";
    combobox.options = [{ value: "oslo", label: "Oslo" }];
    document.body.append(combobox);
    flush();
    const api = combobox.api as unknown as { setValue(value: string): void; getValue(): unknown; focus(): void };
    api.setValue("oslo");
    expect(api.getValue()).toBe("oslo");
    api.focus();
    expect(document.activeElement?.getAttribute("role")).toBe("combobox");
  });

  it("capability(combobox.container) the panel portals into the element's container", () => {
    const target = document.createElement("section");
    document.body.append(target);
    const combobox = document.createElement("bevelo-combobox");
    combobox.label = "City";
    combobox.options = [{ value: "oslo", label: "Oslo" }];
    (combobox as unknown as { container: HTMLElement }).container = target;
    combobox.defaultOpen = true;
    document.body.append(combobox);
    flush();
    expect(target.querySelector('[data-slot="combobox-content"]')).not.toBeNull();
  });
});

describe("<bevelo-listbox> capabilities", () => {
  const FRUIT = [
    { value: "apple", label: "Apple", group: "Pome" },
    { value: "pear", label: "Pear", group: "Pome" },
    { value: "plum", label: "Plum", group: "Drupe" },
    { value: "kiwi", label: "Kiwi", disabled: true },
  ];
  const listbox = (attributes: Record<string, string> = {}) => {
    const element = document.createElement("bevelo-listbox");
    element.label = "Fruit";
    element.options = FRUIT;
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    document.body.append(element);
    flush();
    return { element, root: element.querySelector<HTMLElement>('[role="listbox"]')! };
  };
  const key = (target: Element, name: string): void => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
    flush();
  };

  it("capability(listbox.read-only) pins the selection and marks the list read-only", () => {
    const { element, root } = listbox({ "read-only": "", "default-value": "pear" });
    const changes: unknown[] = [];
    element.addEventListener("bevelo-change", (event) => changes.push(event.detail));
    expect(root.getAttribute("aria-readonly")).toBe("true");
    root.querySelector<HTMLElement>('[role="option"]')!.click();
    key(root, "ArrowDown");
    key(root, "Enter");
    expect(changes).toEqual([]);
    expect(root.querySelector('[aria-selected="true"]')?.textContent).toContain("Pear");
  });

  it("capability(listbox.orientation) writes the axis on the root", () => {
    expect(listbox({ orientation: "horizontal" }).root.getAttribute("data-orientation")).toBe("horizontal");
  });

  it("capability(listbox.highlight) reports the row the keyboard moves to", () => {
    const { element, root } = listbox();
    const seen: unknown[] = [];
    element.addEventListener("bevelo-highlight", (event) => seen.push((event as CustomEvent).detail));
    key(root, "ArrowDown");
    key(root, "ArrowDown");
    expect(seen.at(-1)).toEqual(["pear", { index: 1 }]);
  });

  it("capability(listbox.groups) capability(listbox.items) renders group headings and each row's icon, label and mark", () => {
    const { root } = listbox({ "group-labels": "", "default-value": "plum", indicator: "" });
    const headings = [...root.querySelectorAll('[role="group"] > [data-part="label"]')];
    expect(headings.map((heading) => heading.textContent)).toEqual(["Pome", "Drupe"]);
    expect(headings[0]!.getAttribute("aria-hidden")).toBe("true");
    expect(root.querySelector('[aria-selected="true"] [data-part="indicator"]')?.textContent).toBe("✓");
  });

  it("capability(listbox.controller) the api selects all, clears and focuses", () => {
    const { element } = listbox({ multiple: "" });
    const api = element.api as unknown as { selectAll(): void; clear(): void; focus(): void; values(): string[] };
    api.selectAll();
    flush();
    expect(api.values()).toEqual(["apple", "pear", "plum"]);
    api.clear();
    flush();
    expect(api.values()).toEqual([]);
    api.focus();
    expect(document.activeElement?.getAttribute("role")).toBe("listbox");
  });
});
