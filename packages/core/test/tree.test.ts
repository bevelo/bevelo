// The tree's contract is a flat run of visible rows described by attributes, so
// each test asserts a key against the row that carries the roving tabindex, and
// a report against the callback the host listens on. Expansion is the only state
// the component owns; selection always comes from the host.

import { afterEach, describe, expect, it } from "vite-plus/test";
import { tree } from "../src/components/tree";
import type { TreeItem } from "../src/components/tree";
import { flush } from "../src/signal";

type Instance = ReturnType<typeof tree>;
type Options = NonNullable<Parameters<typeof tree>[0]>;

const instances: Instance[] = [];

const ITEMS: readonly TreeItem[] = [
  {
    id: "src",
    label: "src",
    children: [
      { id: "index", label: "index.ts" },
      { id: "util", label: "util.ts", disabled: true },
    ],
  },
  { id: "readme", label: "README.md" },
  {
    id: "docs",
    label: "docs",
    expanded: true,
    children: [{ id: "guide", label: "guide.md" }],
  },
];

function mount(options: Options = {}): Instance {
  const instance = tree({ items: ITEMS, ...options });
  document.body.append(instance.element);
  instances.push(instance);
  return instance;
}

function rows(instance: Instance): HTMLElement[] {
  return [...instance.element.querySelectorAll<HTMLElement>('[role="treeitem"]')];
}

function row(instance: Instance, id: string): HTMLElement {
  const element = instance.element.querySelector<HTMLElement>('[data-id="' + id + '"]');
  if (element === null) throw new Error("the tree has no row " + id);
  return element;
}

function tabStop(instance: Instance): HTMLElement | undefined {
  return rows(instance).find((element) => element.getAttribute("tabindex") === "0");
}

function tabId(instance: Instance): string | null {
  return tabStop(instance)?.getAttribute("data-id") ?? null;
}

function key(target: Element, name: string, init: KeyboardEventInit = {}): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init }));
  flush();
}

/** Presses a key on the row that currently carries the roving tab stop. */
function press(instance: Instance, name: string, init: KeyboardEventInit = {}): void {
  const current = tabStop(instance);
  if (current === undefined) throw new Error("the tree has no tab stop");
  key(current, name, init);
}

function click(instance: Instance, id: string): void {
  row(instance, id).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flush();
}

afterEach(() => {
  for (const instance of instances.splice(0)) {
    instance.dispose();
  }
  document.body.innerHTML = "";
});

describe("tree rendering", () => {
  it("renders a labelled tree of visible rows with their levels", () => {
    const instance = mount({ label: "Files" });
    const root = instance.element;
    expect(root.tagName).toBe("UL");
    expect(root.getAttribute("role")).toBe("tree");
    expect(root.getAttribute("aria-label")).toBe("Files");
    // src and its hidden children, README, docs and its expanded child.
    expect(rows(instance)).toHaveLength(4);
    expect(row(instance, "src").getAttribute("aria-level")).toBe("1");
    expect(row(instance, "guide").getAttribute("aria-level")).toBe("2");
    expect(row(instance, "guide").getAttribute("data-level")).toBe("2");
    expect(row(instance, "readme").textContent).toBe("README.md");
  });

  it("leaves the tree unnamed when no label is given", () => {
    const instance = mount();
    expect(instance.element.hasAttribute("aria-label")).toBe(false);
  });

  it("gives exactly one row the roving tab stop", () => {
    const instance = mount();
    expect(rows(instance).filter((element) => element.getAttribute("tabindex") === "0")).toHaveLength(1);
    expect(tabId(instance)).toBe("src");
    expect(row(instance, "readme").getAttribute("tabindex")).toBe("-1");
  });

  it("marks only rows that own a subtree as expandable", () => {
    const instance = mount();
    expect(row(instance, "src").getAttribute("aria-expanded")).toBe("false");
    expect(row(instance, "src").getAttribute("data-expanded")).toBe("false");
    expect(row(instance, "docs").getAttribute("aria-expanded")).toBe("true");
    expect(row(instance, "docs").getAttribute("data-expanded")).toBe("true");
    // A leaf has no aria-expanded: it claims no children.
    expect(row(instance, "readme").hasAttribute("aria-expanded")).toBe(false);
    expect(row(instance, "readme").hasAttribute("data-expanded")).toBe(false);
  });

  it("indents each level by the indent prop", () => {
    const instance = mount();
    expect(row(instance, "src").getAttribute("style")).toContain("padding-left: 0px");
    expect(row(instance, "guide").getAttribute("style")).toContain("padding-left: 16px");
    instance.update({ ...instance.props(), indent: 24 });
    flush();
    expect(row(instance, "guide").getAttribute("style")).toContain("padding-left: 24px");
  });
});

describe("tree expansion", () => {
  it("starts from defaultExpanded and reports nothing for the initial state", () => {
    const reports: string[][] = [];
    const instance = mount({
      defaultExpanded: ["src"],
      onExpandedChange: (ids) => reports.push(ids),
    });
    expect(row(instance, "src").getAttribute("aria-expanded")).toBe("true");
    // util.ts is disabled but still a visible row.
    expect(row(instance, "util").getAttribute("aria-disabled")).toBe("true");
    expect(reports).toEqual([]);
    expect(instance.api.visibleIds()).toEqual(["src", "index", "util", "readme", "docs", "guide"]);
  });

  it("expands a collapsed parent with ArrowRight", () => {
    const reports: string[][] = [];
    const instance = mount({ onExpandedChange: (ids) => reports.push(ids) });
    expect(instance.api.visibleIds()).not.toContain("index");
    press(instance, "ArrowRight");
    expect(row(instance, "src").getAttribute("aria-expanded")).toBe("true");
    expect(instance.api.visibleIds()).toContain("index");
    expect(reports).toEqual([["docs", "src"]]);
  });

  it("collapses an expanded parent with ArrowLeft and reports it", () => {
    const reports: string[][] = [];
    const instance = mount({ onExpandedChange: (ids) => reports.push(ids) });
    press(instance, "ArrowDown");
    press(instance, "ArrowDown");
    key(row(instance, "docs"), "ArrowLeft");
    expect(row(instance, "docs").getAttribute("aria-expanded")).toBe("false");
    expect(instance.element.querySelector('[data-id="guide"]')).toBeNull();
    expect(reports).toEqual([[]]);
  });

  it("toggles a parent on click and selects it in the same press", () => {
    const selections: string[] = [];
    const instance = mount({ onSelect: (id) => selections.push(id) });
    click(instance, "src");
    expect(row(instance, "src").getAttribute("aria-expanded")).toBe("true");
    expect(selections).toEqual(["src"]);
    click(instance, "src");
    expect(row(instance, "src").getAttribute("aria-expanded")).toBe("false");
    expect(selections).toEqual(["src", "src"]);
  });

  it("lets the controlled expanded prop win over the item's own flag", () => {
    const reports: string[][] = [];
    const instance = mount({ expanded: [], onExpandedChange: (ids) => reports.push(ids) });
    expect(row(instance, "docs").getAttribute("aria-expanded")).toBe("false");
    expect(instance.element.querySelector('[data-id="guide"]')).toBeNull();
    click(instance, "docs");
    // Controlled: the host hears the request and nothing changes until it does.
    expect(reports).toEqual([["docs"]]);
    expect(row(instance, "docs").getAttribute("aria-expanded")).toBe("false");
  });
});

describe("tree roving focus", () => {
  it("moves down and up with the arrows, skipping disabled rows", () => {
    const instance = mount({ defaultExpanded: ["src"] });
    press(instance, "ArrowDown");
    expect(tabId(instance)).toBe("index");
    expect(document.activeElement).toBe(row(instance, "index"));
    press(instance, "ArrowDown");
    // util.ts is disabled: focus lands on the next usable row instead.
    expect(tabId(instance)).toBe("readme");
    press(instance, "ArrowUp");
    expect(tabId(instance)).toBe("index");
  });

  it("goes to the ends with Home and End", () => {
    const instance = mount();
    press(instance, "End");
    expect(tabId(instance)).toBe("guide");
    press(instance, "Home");
    expect(tabId(instance)).toBe("src");
    press(instance, "ArrowUp");
    expect(tabId(instance)).toBe("src");
    press(instance, "End");
    press(instance, "ArrowDown");
    expect(tabId(instance)).toBe("guide");
  });

  it("moves into a parent with ArrowRight once it is open", () => {
    const instance = mount();
    press(instance, "ArrowRight");
    expect(tabId(instance)).toBe("src");
    press(instance, "ArrowRight");
    expect(tabId(instance)).toBe("index");
  });

  it("moves out to the parent with ArrowLeft", () => {
    const instance = mount({ defaultExpanded: ["src"] });
    press(instance, "ArrowDown");
    expect(tabId(instance)).toBe("index");
    press(instance, "ArrowLeft");
    expect(tabId(instance)).toBe("src");
  });

  it("falls back to the nearest visible ancestor when the focused row is collapsed away", () => {
    const instance = mount({ defaultExpanded: ["src"] });
    press(instance, "ArrowDown");
    expect(tabId(instance)).toBe("index");
    instance.update({ ...instance.props(), expanded: [] });
    flush();
    expect(tabId(instance)).toBe("src");
    expect(row(instance, "src").getAttribute("tabindex")).toBe("0");
  });

  it("follows a new items list", () => {
    const instance = mount();
    instance.update({
      ...instance.props(),
      items: [{ id: "only", label: "only" }],
    });
    flush();
    expect(rows(instance)).toHaveLength(1);
    expect(tabId(instance)).toBe("only");
  });
});

describe("tree selection", () => {
  it("selects with Enter and Space and reports the id", () => {
    const selections: string[] = [];
    const instance = mount({ onSelect: (id) => selections.push(id) });
    press(instance, "Enter");
    press(instance, "ArrowDown");
    press(instance, " ");
    expect(selections).toEqual(["src", "readme"]);
  });

  it("reads the selection from the host and says so on every row", () => {
    const instance = mount({ selected: "readme" });
    expect(row(instance, "readme").getAttribute("aria-selected")).toBe("true");
    expect(row(instance, "readme").getAttribute("data-selected")).toBe("");
    expect(row(instance, "src").getAttribute("aria-selected")).toBe("false");
    expect(instance.element.querySelectorAll('[aria-selected="true"]')).toHaveLength(1);
  });

  it("ignores a press on a disabled row", () => {
    const selections: string[] = [];
    const instance = mount({
      defaultExpanded: ["src"],
      onSelect: (id) => selections.push(id),
    });
    click(instance, "util");
    expect(selections).toEqual([]);
    expect(tabId(instance)).toBe("src");
  });

  it("toggles through the api and reports the change", () => {
    const reports: string[][] = [];
    const instance = mount({ onExpandedChange: (ids) => reports.push(ids) });
    instance.api.toggle("src");
    flush();
    expect(instance.api.expandedIds()).toEqual(["docs", "src"]);
    expect(instance.api.visibleIds()).toContain("util");
    expect(reports).toEqual([["docs", "src"]]);
    instance.api.toggle("readme");
    // A leaf has nothing to expand; the api is as strict as a press would be.
    expect(reports).toHaveLength(1);
  });
});

describe("tree typeahead", () => {
  it("finds a visible row by its first letter and moves focus", () => {
    const instance = mount();
    press(instance, "r");
    expect(tabId(instance)).toBe("readme");
    press(instance, "g");
    expect(tabId(instance)).toBe("guide");
  });

  it("skips disabled and hidden rows", () => {
    const instance = mount({ defaultExpanded: ["src"] });
    // util.ts starts with "u" but is disabled; nothing matches, focus stays.
    press(instance, "u");
    expect(tabId(instance)).toBe("src");
  });
});

describe("tree disabled", () => {
  it("removes the tab stop and refuses keys and presses", () => {
    const selections: string[] = [];
    const reports: string[][] = [];
    const instance = mount({
      disabled: true,
      onSelect: (id) => selections.push(id),
      onExpandedChange: (ids) => reports.push(ids),
    });
    expect(instance.element.getAttribute("data-disabled")).toBe("");
    expect(tabStop(instance)).toBeUndefined();
    expect(row(instance, "src").getAttribute("aria-disabled")).toBe("true");
    key(instance.element, "ArrowDown");
    key(instance.element, "ArrowRight");
    click(instance, "src");
    expect(selections).toEqual([]);
    expect(reports).toEqual([]);
    expect(row(instance, "src").getAttribute("aria-expanded")).toBe("false");
  });

  it("marks a subtree under a disabled parent as disabled", () => {
    const instance = mount({
      items: [
        {
          id: "locked",
          label: "locked",
          disabled: true,
          expanded: true,
          children: [{ id: "child", label: "child" }],
        },
      ],
    });
    expect(row(instance, "child").getAttribute("aria-disabled")).toBe("true");
    expect(row(instance, "child").getAttribute("tabindex")).toBe("-1");
    expect(tabStop(instance)).toBeUndefined();
  });
});
