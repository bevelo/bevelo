// The tree-grid's contract is: one table whose body rows are the tree's
// visible rows, each carrying aria-level/aria-expanded plus a leading twisty,
// and a column grid fed by column.cell(item). Every test below asserts the
// DOM a user or a screen reader would see, or the report the host receives —
// never the internal signals — because the interesting invariants are exactly
// the ones that survive a re-render.

import { afterEach, describe, expect, it } from "vite-plus/test";
import { treeGrid } from "../src/components/tree-grid";
import type { TreeGridColumn } from "../src/components/tree-grid";
import type { TreeItem } from "../src/components/tree";
import { flush } from "../src/signal";

type Instance = ReturnType<typeof treeGrid>;
type Options = NonNullable<Parameters<typeof treeGrid>[0]>;

const instances: Instance[] = [];

const ITEMS: readonly TreeItem[] = [
  {
    id: "src",
    label: "src",
    children: [
      { id: "index", label: "index.ts" },
      { id: "util", label: "util.ts", disabled: true },
      { id: "buttons", label: "button.ts" },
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

const KINDS: Readonly<Record<string, string>> = {
  src: "folder",
  index: "file",
  util: "file",
  buttons: "file",
  readme: "file",
  docs: "folder",
  guide: "file",
};

const COLUMNS: readonly TreeGridColumn[] = [
  { id: "name", header: "Name" },
  { id: "type", header: "Type", cell: (item) => KINDS[item.id] ?? "" },
  {
    id: "size",
    header: "Size",
    kind: "number",
    align: "right",
    width: 80,
    cell: (item) => (KINDS[item.id] === "file" ? "1 KB" : "—"),
  },
];

const MANY: readonly TreeItem[] = Array.from({ length: 15 }, (_, index) => ({
  id: "n" + index,
  label: "n" + index,
}));

function mount(options: Options = {}): Instance {
  const instance = treeGrid({ columns: COLUMNS, items: ITEMS, ...options });
  document.body.append(instance.element);
  instances.push(instance);
  return instance;
}

function rows(instance: Instance): HTMLElement[] {
  return [...instance.element.querySelectorAll<HTMLElement>('tbody tr[role="row"][data-id]')];
}

function row(instance: Instance, id: string): HTMLElement {
  const element = instance.element.querySelector<HTMLElement>('[data-id="' + id + '"]');
  if (element === null) throw new Error("the tree-grid has no row " + id);
  return element;
}

function cell(instance: Instance, id: string, column: string): HTMLElement {
  const element = row(instance, id).querySelector<HTMLElement>('td[data-column="' + column + '"]');
  if (element === null) throw new Error("row " + id + " has no cell " + column);
  return element;
}

function tabStop(instance: Instance): HTMLElement | undefined {
  return rows(instance).find((element) => element.getAttribute("tabindex") === "0");
}

function tabId(instance: Instance): string | null {
  return tabStop(instance)?.getAttribute("data-id") ?? null;
}

function key(target: Element, name: string): void {
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }),
  );
  flush();
}

/** Presses a key on the row that currently carries the roving tab stop. */
function press(instance: Instance, name: string): void {
  const current = tabStop(instance);
  if (current === undefined) throw new Error("the tree-grid has no tab stop");
  key(current, name);
}

function click(instance: Instance, id: string): void {
  row(instance, id).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flush();
}

/** Clicks the twisty in a row, which must not double as a row click. */
function twisty(instance: Instance, id: string): void {
  const button = row(instance, id).querySelector<HTMLElement>("button[data-toggle]");
  if (button === null) throw new Error("row " + id + " has no twisty");
  button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flush();
}

afterEach(() => {
  for (const instance of instances.splice(0)) {
    instance.dispose();
  }
  document.body.innerHTML = "";
});

describe("tree-grid rendering", () => {
  it("renders a treegrid with a header row and the visible tree rows", () => {
    const instance = mount();
    expect(instance.element.tagName).toBe("TABLE");
    expect(instance.element.getAttribute("role")).toBe("treegrid");
    const headers = [...instance.element.querySelectorAll<HTMLElement>("thead th")];
    expect(headers).toHaveLength(3);
    expect(headers.every((header) => header.getAttribute("role") === "columnheader")).toBe(true);
    expect(headers.every((header) => header.getAttribute("scope") === "col")).toBe(true);
    expect(headers.map((header) => header.textContent)).toEqual(["Name", "Type", "Size"]);
    // src is closed, docs starts open from its item flag.
    expect(rows(instance).map((element) => element.getAttribute("data-id"))).toEqual([
      "src",
      "readme",
      "docs",
      "guide",
    ]);
  });

  it("renders the tree control and label in the first column and cells after it", () => {
    const instance = mount();
    expect(cell(instance, "src", "name").textContent).toBe("src");
    expect(cell(instance, "src", "type").textContent).toBe("folder");
    expect(row(instance, "src").querySelector("button[data-toggle]")).not.toBeNull();
    // A leaf has no twisty, only an aligned placeholder.
    expect(row(instance, "readme").querySelector("button[data-toggle]")).toBeNull();
    expect(row(instance, "readme").querySelector("[data-toggle-placeholder]")).not.toBeNull();
  });

  it("renders the caption and exposes the accessible name", () => {
    const instance = mount({ caption: "Project files", label: "Files" });
    expect(instance.element.querySelector("caption")?.textContent).toBe("Project files");
    expect(instance.element.getAttribute("aria-label")).toBe("Files");
  });

  it("leaves the grid unnamed when no label is given", () => {
    const instance = mount();
    expect(instance.element.hasAttribute("aria-label")).toBe(false);
  });

  it("writes aria-level and data-level for every depth", () => {
    const instance = mount({ defaultExpanded: ["src"] });
    expect(row(instance, "src").getAttribute("aria-level")).toBe("1");
    expect(row(instance, "index").getAttribute("aria-level")).toBe("2");
    expect(row(instance, "index").getAttribute("data-level")).toBe("2");
    expect(row(instance, "guide").getAttribute("aria-level")).toBe("2");
  });

  it("marks expansion only on rows that own a subtree", () => {
    const instance = mount();
    expect(row(instance, "src").getAttribute("aria-expanded")).toBe("false");
    expect(row(instance, "src").getAttribute("data-expanded")).toBe("false");
    expect(row(instance, "docs").getAttribute("aria-expanded")).toBe("true");
    expect(row(instance, "docs").getAttribute("data-expanded")).toBe("true");
    expect(row(instance, "readme").hasAttribute("aria-expanded")).toBe(false);
    expect(row(instance, "readme").hasAttribute("data-expanded")).toBe(false);
  });

  it("carries kind, alignment and width from the column onto the header", () => {
    const instance = mount();
    const size = instance.element.querySelector<HTMLElement>('th[data-column="size"]');
    expect(size?.getAttribute("data-kind")).toBe("number");
    expect(size?.getAttribute("data-align")).toBe("right");
    expect(size?.getAttribute("style")).toContain("width: 80px");
    const nameHeader = instance.element.querySelector('th[data-column="name"]');
    expect(nameHeader?.getAttribute("data-kind")).toBe("text");
    // No sorting contract: the header is static, so no aria-sort pretending.
    expect(instance.element.querySelector("th[aria-sort]")).toBeNull();
  });

  it("renders an empty state with a status role when there are no rows", () => {
    const instance = mount({ items: [], emptyLabel: "No files" });
    expect(rows(instance)).toHaveLength(0);
    const status = instance.element.querySelector<HTMLElement>('[role="status"]');
    expect(status?.textContent).toBe("No files");
    expect(status?.getAttribute("data-empty")).toBe("");
    expect(instance.element.querySelector('td[colspan="3"]')).not.toBeNull();
  });

  it("falls back to one unnamed column when the host gives none", () => {
    const instance = mount({ columns: [] });
    expect(instance.element.querySelectorAll("thead th")).toHaveLength(1);
    expect(instance.element.querySelector('th[data-column="label"]')).not.toBeNull();
  });

  it("reports the sticky header and the selection mode as attributes", () => {
    const instance = mount({ selection: "multiple" });
    expect(instance.element.getAttribute("data-sticky-header")).toBe("");
    expect(instance.element.getAttribute("aria-multiselectable")).toBe("true");
    expect(instance.element.getAttribute("data-selection")).toBe("multiple");
    instance.update({ ...instance.props(), stickyHeader: false, selection: "single" });
    flush();
    expect(instance.element.hasAttribute("data-sticky-header")).toBe(false);
    expect(instance.element.hasAttribute("aria-multiselectable")).toBe(false);
  });

  it("indents each level in the first column by the indent prop", () => {
    const instance = mount();
    const indentOf = (id: string): string | null =>
      cell(instance, id, "name").querySelector("span")?.getAttribute("style") ?? null;
    expect(indentOf("src")).toContain("padding-left: 0px");
    expect(indentOf("guide")).toContain("padding-left: 16px");
    instance.update({ ...instance.props(), indent: 24 });
    flush();
    expect(indentOf("guide")).toContain("padding-left: 24px");
  });
});

describe("tree-grid expansion", () => {
  it("starts from defaultExpanded and item flags without reporting", () => {
    const reports: string[][] = [];
    const instance = mount({
      defaultExpanded: ["src"],
      onExpandedChange: (ids) => reports.push(ids),
    });
    expect(row(instance, "src").getAttribute("aria-expanded")).toBe("true");
    expect(row(instance, "docs").getAttribute("aria-expanded")).toBe("true");
    expect(instance.api.visibleIds()).toEqual([
      "src",
      "index",
      "util",
      "buttons",
      "readme",
      "docs",
      "guide",
    ]);
    expect(reports).toEqual([]);
  });

  it("expands and collapses through the twisty without selecting the row", () => {
    const reports: string[][] = [];
    const selections: string[][] = [];
    const instance = mount({
      onExpandedChange: (ids) => reports.push(ids),
      onSelectionChange: (ids) => selections.push(ids),
    });
    twisty(instance, "src");
    expect(row(instance, "src").getAttribute("aria-expanded")).toBe("true");
    expect(row(instance, "index").getAttribute("aria-level")).toBe("2");
    expect(reports).toEqual([["docs", "src"]]);
    expect(selections).toEqual([]);
    twisty(instance, "src");
    expect(row(instance, "src").getAttribute("aria-expanded")).toBe("false");
    expect(instance.element.querySelector('[data-id="index"]')).toBeNull();
    expect(reports).toEqual([["docs", "src"], ["docs"]]);
  });

  it("lets the controlled expanded prop win over the item flag", () => {
    const reports: string[][] = [];
    const instance = mount({ expanded: [], onExpandedChange: (ids) => reports.push(ids) });
    expect(row(instance, "docs").getAttribute("aria-expanded")).toBe("false");
    expect(instance.element.querySelector('[data-id="guide"]')).toBeNull();
    twisty(instance, "docs");
    // Controlled: the host hears the request, the DOM waits for the prop.
    expect(reports).toEqual([["docs"]]);
    expect(row(instance, "docs").getAttribute("aria-expanded")).toBe("false");
    instance.update({ ...instance.props(), expanded: ["docs"] });
    flush();
    expect(row(instance, "docs").getAttribute("aria-expanded")).toBe("true");
    expect(row(instance, "guide")).not.toBeNull();
  });

  it("drops a collapsed branch's rows from the DOM", () => {
    const instance = mount({ defaultExpanded: ["src"] });
    expect(instance.api.visibleIds()).toContain("index");
    instance.api.toggle("src");
    flush();
    expect(instance.api.visibleIds()).not.toContain("index");
    expect(instance.element.querySelector('[data-id="buttons"]')).toBeNull();
  });

  it("toggles through the api and refuses a leaf or a disabled parent", () => {
    const reports: string[][] = [];
    const instance = mount({
      items: [
        { id: "src", label: "src", children: [{ id: "index", label: "index.ts" }] },
        {
          id: "locked",
          label: "locked",
          disabled: true,
          children: [{ id: "inner", label: "inner.ts" }],
        },
        { id: "readme", label: "README.md" },
      ],
      onExpandedChange: (ids) => reports.push(ids),
    });
    instance.api.toggle("src");
    flush();
    expect(instance.api.expandedIds()).toEqual(["src"]);
    expect(instance.api.visibleIds()).toContain("index");
    // A leaf has nothing to open; a disabled parent is announced but inert.
    instance.api.toggle("readme");
    instance.api.toggle("locked");
    expect(reports).toEqual([["src"]]);
  });
});

describe("tree-grid keyboard", () => {
  it("moves down and up over the visible rows", () => {
    const instance = mount({ defaultExpanded: ["src"] });
    press(instance, "ArrowDown");
    expect(tabId(instance)).toBe("index");
    expect(document.activeElement).toBe(row(instance, "index"));
    press(instance, "ArrowDown");
    expect(tabId(instance)).toBe("buttons");
    press(instance, "ArrowUp");
    expect(tabId(instance)).toBe("index");
  });

  it("skips disabled rows in both directions", () => {
    const instance = mount({ defaultExpanded: ["src"] });
    press(instance, "ArrowDown");
    // util.ts sits between index and buttons; a disabled row has no tab stop.
    expect(tabId(instance)).toBe("index");
    press(instance, "ArrowDown");
    expect(tabId(instance)).toBe("buttons");
    expect(row(instance, "util").getAttribute("tabindex")).toBe("-1");
    expect(row(instance, "util").getAttribute("aria-disabled")).toBe("true");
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

  it("pages by ten rows with PageDown and PageUp", () => {
    const instance = mount({ items: MANY });
    press(instance, "PageDown");
    expect(tabId(instance)).toBe("n10");
    press(instance, "PageDown");
    expect(tabId(instance)).toBe("n14");
    press(instance, "PageUp");
    expect(tabId(instance)).toBe("n4");
  });

  it("pages ten usable rows, not ten raw slots", () => {
    // Three disabled rows sit between the first row and the rest, so a page
    // that counted raw rows would land on n10 rather than the tenth usable one.
    const items: readonly TreeItem[] = Array.from({ length: 15 }, (_value, index) => ({
      id: "n" + index,
      label: "n" + index,
      disabled: index > 0 && index < 4,
    }));
    const instance = mount({ items });
    expect(tabId(instance)).toBe("n0");
    press(instance, "PageDown");
    expect(tabId(instance)).toBe("n13");
    press(instance, "PageUp");
    expect(tabId(instance)).toBe("n0");
  });

  it("puts Home and End on the first and last usable row", () => {
    const instance = mount({
      items: [
        { id: "locked", label: "locked", disabled: true },
        { id: "open", label: "open" },
        { id: "closed", label: "closed" },
        { id: "also-locked", label: "also-locked", disabled: true },
      ],
    });
    expect(tabId(instance)).toBe("open");
    press(instance, "End");
    expect(tabId(instance)).toBe("closed");
    press(instance, "Home");
    expect(tabId(instance)).toBe("open");
    expect(
      rows(instance).filter((element) => element.getAttribute("tabindex") === "0"),
    ).toHaveLength(1);
  });

  it("opens a closed parent with ArrowRight, then moves into its first child", () => {
    const instance = mount();
    press(instance, "ArrowRight");
    expect(row(instance, "src").getAttribute("aria-expanded")).toBe("true");
    expect(tabId(instance)).toBe("src");
    press(instance, "ArrowRight");
    expect(tabId(instance)).toBe("index");
  });

  it("closes an open parent with ArrowLeft, then moves out to the parent", () => {
    const instance = mount({ defaultExpanded: ["src"] });
    press(instance, "ArrowDown");
    expect(tabId(instance)).toBe("index");
    press(instance, "ArrowLeft");
    expect(tabId(instance)).toBe("src");
    press(instance, "ArrowLeft");
    expect(row(instance, "src").getAttribute("aria-expanded")).toBe("false");
    expect(instance.element.querySelector('[data-id="index"]')).toBeNull();
  });

  it("opens a parent with Enter and chooses a leaf with Enter", () => {
    const selections: string[][] = [];
    const instance = mount({
      selection: "single",
      onSelectionChange: (ids) => selections.push(ids),
    });
    press(instance, "Enter");
    expect(row(instance, "src").getAttribute("aria-expanded")).toBe("true");
    expect(selections).toEqual([]);
    press(instance, "End");
    expect(tabId(instance)).toBe("guide");
    press(instance, "Enter");
    expect(selections).toEqual([["guide"]]);
    expect(row(instance, "guide").getAttribute("aria-selected")).toBe("true");
  });

  it("puts the tab stop on the first usable row when the first row is disabled", () => {
    const instance = mount({
      items: [
        { id: "locked", label: "locked", disabled: true },
        { id: "open", label: "open" },
      ],
    });
    expect(tabId(instance)).toBe("open");
    expect(row(instance, "locked").getAttribute("tabindex")).toBe("-1");
    const tabStops = rows(instance).filter((element) => element.getAttribute("tabindex") === "0");
    expect(tabStops).toHaveLength(1);
  });
});

describe("tree-grid selection", () => {
  it("selects and clears one row in single mode with Space", () => {
    const reports: string[][] = [];
    const instance = mount({ selection: "single", onSelectionChange: (ids) => reports.push(ids) });
    expect(instance.element.hasAttribute("aria-multiselectable")).toBe(false);
    press(instance, " ");
    expect(reports).toEqual([["src"]]);
    expect(row(instance, "src").getAttribute("aria-selected")).toBe("true");
    expect(row(instance, "src").getAttribute("data-selected")).toBe("");
    press(instance, " ");
    expect(reports).toEqual([["src"], []]);
    expect(row(instance, "src").getAttribute("aria-selected")).toBe("false");
  });

  it("toggles rows on and off in multiple mode", () => {
    const reports: string[][] = [];
    const instance = mount({
      selection: "multiple",
      onSelectionChange: (ids) => reports.push(ids),
    });
    press(instance, " ");
    press(instance, "ArrowDown");
    press(instance, " ");
    expect(reports).toEqual([["src"], ["src", "readme"]]);
    expect(row(instance, "readme").getAttribute("aria-selected")).toBe("true");
    press(instance, " ");
    expect(reports[2]).toEqual(["src"]);
    expect(row(instance, "readme").getAttribute("aria-selected")).toBe("false");
  });

  it("shows the host's selection and puts the tab stop on the first selected row", () => {
    const instance = mount({ selection: "multiple", selected: ["docs"] });
    expect(row(instance, "docs").getAttribute("aria-selected")).toBe("true");
    expect(row(instance, "docs").getAttribute("data-selected")).toBe("");
    expect(row(instance, "src").getAttribute("aria-selected")).toBe("false");
    expect(instance.element.querySelectorAll('[aria-selected="true"]')).toHaveLength(1);
    expect(tabId(instance)).toBe("docs");
  });

  it("selects a row on click and moves focus to it", () => {
    const reports: string[][] = [];
    const instance = mount({ selection: "single", onSelectionChange: (ids) => reports.push(ids) });
    click(instance, "readme");
    expect(reports).toEqual([["readme"]]);
    expect(document.activeElement).toBe(row(instance, "readme"));
    expect(row(instance, "readme").getAttribute("aria-selected")).toBe("true");
  });

  it("refuses to select a disabled row", () => {
    const reports: string[][] = [];
    const instance = mount({
      defaultExpanded: ["src"],
      selection: "single",
      onSelectionChange: (ids) => reports.push(ids),
    });
    click(instance, "util");
    expect(reports).toEqual([]);
    expect(row(instance, "util").hasAttribute("data-selected")).toBe(false);
    // A disabled row never carries the tab stop, so Space cannot reach it either.
    expect(row(instance, "util").getAttribute("tabindex")).toBe("-1");
    expect(tabId(instance)).toBe("src");
  });

  it("reports nothing when selection is none", () => {
    const reports: string[][] = [];
    const instance = mount({ onSelectionChange: (ids) => reports.push(ids) });
    press(instance, " ");
    click(instance, "src");
    expect(reports).toEqual([]);
    expect(row(instance, "src").hasAttribute("aria-selected")).toBe(false);
    expect(row(instance, "src").hasAttribute("data-selected")).toBe(false);
  });
});

describe("tree-grid updates", () => {
  it("follows a new items list", () => {
    const instance = mount();
    instance.update({ ...instance.props(), items: [{ id: "only", label: "only" }] });
    flush();
    expect(rows(instance)).toHaveLength(1);
    expect(tabId(instance)).toBe("only");
  });

  it("keeps the tab stop on the focused row after a re-render", () => {
    const instance = mount({ defaultExpanded: ["src"] });
    press(instance, "ArrowDown");
    expect(tabId(instance)).toBe("index");
    instance.update({ ...instance.props(), label: "Renamed" });
    flush();
    expect(tabId(instance)).toBe("index");
    expect(instance.element.getAttribute("aria-label")).toBe("Renamed");
  });
});
