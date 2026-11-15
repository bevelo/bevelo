// The table's contract is columns, rows and attributes; what a press reports is
// the only output that is not visible in the DOM. Selection and sorting are
// controlled, so each selection test renders the host's next value before the
// next press — that is the behaviour a real host gives the component.

import { afterEach, describe, expect, it } from "vite-plus/test";
import { table } from "../src/components/table";
import type { TableColumn, TableRow, TableSort } from "../src/components/table";
import { flush } from "../src/signal";

type Instance = ReturnType<typeof table>;
type Options = NonNullable<Parameters<typeof table>[0]>;

const instances: Instance[] = [];

const COLUMNS: readonly TableColumn[] = [
  { id: "name", header: "Name", sortable: true },
  { id: "stars", header: "Stars", kind: "number", sortable: true },
  { id: "updated", header: "Updated", kind: "date" },
];

const ROWS: readonly TableRow[] = [
  { id: "button", cells: ["Button", "12", "2024-01-02"] },
  { id: "dialog", cells: ["Dialog", "3", "2024-02-11"] },
  { id: "menu", cells: ["Menu", "7", "2024-03-01"], disabled: true },
  { id: "tooltip", cells: ["Tooltip", "5", "2024-04-19"] },
];

const MANY_ROWS: readonly TableRow[] = Array.from({ length: 25 }, (_value, index) => ({
  id: "r" + index,
  cells: ["Row " + index, String(index), "2024-01-01"],
}));

const BASE: Options = { label: "Components", columns: COLUMNS, rows: ROWS };

function mount(options: Options = {}): Instance {
  const instance = table({ ...BASE, ...options });
  document.body.append(instance.element);
  instances.push(instance);
  return instance;
}

/** Replaces the props the way a host would after one of its callbacks fired. */
function update(instance: Instance, options: Options = {}): void {
  instance.update({ ...BASE, ...options });
  flush();
}

afterEach(() => {
  for (const instance of instances.splice(0)) {
    instance.dispose();
  }
  document.body.innerHTML = "";
});

function headerCells(instance: Instance): HTMLElement[] {
  return [...instance.element.querySelectorAll<HTMLElement>("thead th")];
}

function headerCell(instance: Instance, id: string): HTMLElement {
  const element = instance.element.querySelector<HTMLElement>('thead th[data-column="' + id + '"]');
  if (element === null) {
    throw new Error("the table has no column " + id);
  }
  return element;
}

function sortButton(instance: Instance, id: string): HTMLElement {
  const element = headerCell(instance, id).querySelector<HTMLElement>("button[data-sort]");
  if (element === null) {
    throw new Error("the column " + id + " is not sortable");
  }
  return element;
}

function bodyRows(instance: Instance): HTMLElement[] {
  return [...instance.element.querySelectorAll<HTMLElement>("tbody tr[data-row]")];
}

function row(instance: Instance, id: string): HTMLElement {
  const element = instance.element.querySelector<HTMLElement>('tbody tr[data-row="' + id + '"]');
  if (element === null) {
    throw new Error("the table has no row " + id);
  }
  return element;
}

function cells(instance: Instance, id: string): HTMLElement[] {
  return [...row(instance, id).querySelectorAll<HTMLElement>("td")];
}

function rowCheckbox(instance: Instance, id: string): HTMLElement {
  const element = row(instance, id).querySelector<HTMLElement>('[role="checkbox"]');
  if (element === null) {
    throw new Error("the row " + id + " has no selection checkbox");
  }
  return element;
}

function selectAllBox(instance: Instance): HTMLElement {
  const element = instance.element.querySelector<HTMLElement>(
    'thead th[data-selection] [role="checkbox"]',
  );
  if (element === null) {
    throw new Error("the table has no select-all checkbox");
  }
  return element;
}

function tabRow(instance: Instance): HTMLElement | undefined {
  return bodyRows(instance).find((element) => element.getAttribute("tabindex") === "0");
}

function tabId(instance: Instance): string | null {
  return tabRow(instance)?.getAttribute("data-row") ?? null;
}

function key(target: Element, name: string, init: KeyboardEventInit = {}): void {
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init }),
  );
  flush();
}

/** Presses a key on the row that currently carries the roving tab stop. */
function press(instance: Instance, name: string, init: KeyboardEventInit = {}): void {
  const current = tabRow(instance);
  if (current === undefined) {
    throw new Error("the table has no tab stop");
  }
  key(current, name, init);
}

function click(target: Element): void {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flush();
}

function dblclick(target: Element): void {
  target.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
  flush();
}

describe("table rendering", () => {
  it("renders headers and cells in columns", () => {
    const instance = mount();
    expect(instance.element.tagName).toBe("TABLE");
    expect(instance.element.getAttribute("aria-label")).toBe("Components");
    expect(headerCells(instance)).toHaveLength(3);
    expect(headerCells(instance).map((element) => element.textContent)).toEqual([
      "Name",
      "Stars",
      "Updated",
    ]);
    expect(headerCell(instance, "stars").getAttribute("scope")).toBe("col");
    expect(bodyRows(instance)).toHaveLength(4);
    const first = cells(instance, "button");
    expect(first).toHaveLength(3);
    expect(first[0]?.textContent).toBe("Button");
    expect(first[1]?.getAttribute("data-column")).toBe("stars");
    expect(first[1]?.textContent).toBe("12");
  });

  it("renders a caption and leaves the table unnamed without a label", () => {
    const instance = mount({ caption: "Components under test" });
    expect(instance.element.querySelector("caption")?.textContent).toBe("Components under test");
    expect(instance.element.getAttribute("aria-label")).toBe("Components");

    const unnamed = mount({ label: "" });
    expect(unnamed.element.hasAttribute("aria-label")).toBe(false);
  });

  it("keeps the table role for a display-only table", () => {
    const instance = mount();
    expect(instance.element.getAttribute("role")).toBe("table");
    expect(row(instance, "button").hasAttribute("aria-selected")).toBe(false);
  });

  it("becomes a grid when rows are selectable or activatable", () => {
    const selected = mount({ selection: "single" });
    expect(selected.element.getAttribute("role")).toBe("grid");
    expect(selected.element.hasAttribute("aria-multiselectable")).toBe(false);

    const multiple = mount({ selection: "multiple" });
    expect(multiple.element.getAttribute("role")).toBe("grid");
    expect(multiple.element.getAttribute("aria-multiselectable")).toBe("true");

    const activatable = mount({ onActivate: () => {} });
    expect(activatable.element.getAttribute("role")).toBe("grid");
  });

  it("renders an empty state with role=status", () => {
    const instance = mount({ rows: [] });
    const status = instance.element.querySelector<HTMLElement>('tbody [role="status"]');
    expect(status?.textContent).toBe("No rows");
    expect(status?.getAttribute("colspan")).toBe("3");
    expect(instance.element.querySelector("tbody tr[data-empty]")).not.toBeNull();
    expect(instance.element.hasAttribute("data-empty")).toBe(true);
    expect(bodyRows(instance)).toHaveLength(0);
    expect(tabRow(instance)).toBeUndefined();
  });

  it("honours a custom empty label and counts the selection column", () => {
    const instance = mount({ rows: [], selection: "multiple", emptyLabel: "Nothing here" });
    const status = instance.element.querySelector<HTMLElement>('tbody [role="status"]');
    expect(status?.textContent).toBe("Nothing here");
    expect(status?.getAttribute("colspan")).toBe("4");
  });

  it("renders a cell that is a Child[] as elements", () => {
    const columns: readonly TableColumn[] = [
      { id: "name", header: "Name" },
      { id: "stars", header: "Stars" },
    ];
    const rows: readonly TableRow[] = [
      {
        id: "button",
        cells: ["Button", [{ tag: "em", attrs: { "data-figure": "" }, children: ["12"] }]],
      },
    ];
    const instance = mount({ columns, rows });
    const cell = cells(instance, "button")[1];
    expect(cell?.querySelector("em")?.textContent).toBe("12");
    expect(cell?.querySelector("em")?.getAttribute("data-figure")).toBe("");
  });

  it("renders a column computed by its cell function", () => {
    const deleted: string[] = [];
    const columns: readonly TableColumn[] = [
      { id: "name", header: "Name" },
      {
        id: "actions",
        header: "Actions",
        kind: "actions",
        cell: (target) => [
          {
            tag: "button",
            attrs: { type: "button", "data-delete": target.id },
            on: { click: () => deleted.push(target.id) },
            children: ["Delete"],
          },
        ],
      },
    ];
    const rows: readonly TableRow[] = [{ id: "button", cells: ["Button"] }];
    const instance = mount({ columns, rows });
    const button = instance.element.querySelector<HTMLElement>('button[data-delete="button"]');
    expect(button?.textContent).toBe("Delete");
    if (button === null) {
      throw new Error("the actions cell rendered no button");
    }
    click(button);
    expect(deleted).toEqual(["button"]);
    // The press belonged to the button, not to the row: no focus steal here.
    expect(row(instance, "button").getAttribute("tabindex")).toBe("0");
  });

  it("writes the kind, alignment and width of a column", () => {
    const columns: readonly TableColumn[] = [
      { id: "stars", header: "Stars", kind: "number", width: 80 },
      { id: "note", header: "Note", align: "center", width: "20%" },
      { id: "date", header: "Date", kind: "date" },
    ];
    const instance = mount({ columns });
    const stars = headerCell(instance, "stars");
    expect(stars.getAttribute("data-kind")).toBe("number");
    expect(stars.getAttribute("data-align")).toBe("end");
    expect(stars.getAttribute("style")).toBe("width: 80px");
    const note = headerCell(instance, "note");
    expect(note.getAttribute("data-align")).toBe("center");
    expect(note.getAttribute("style")).toBe("width: 20%");
    expect(headerCell(instance, "date").getAttribute("data-align")).toBe("start");
    expect(cells(instance, "button")[0]?.getAttribute("data-kind")).toBe("number");
  });

  it("marks the header band sticky unless told otherwise", () => {
    const instance = mount();
    const head = instance.element.querySelector("thead");
    expect(head?.getAttribute("data-sticky")).toBe("");
    update(instance, { stickyHeader: false });
    expect(instance.element.querySelector("thead")?.hasAttribute("data-sticky")).toBe(false);
  });
});

describe("table sorting", () => {
  it("renders a non-sortable header as a static th", () => {
    const instance = mount();
    const th = headerCell(instance, "updated");
    expect(th.querySelector("button")).toBeNull();
    expect(th.hasAttribute("aria-sort")).toBe(false);
    expect(th.hasAttribute("data-sortable")).toBe(false);
  });

  it("renders a sortable header as a button inside the th", () => {
    const instance = mount();
    const th = headerCell(instance, "name");
    expect(th.hasAttribute("data-sortable")).toBe(true);
    expect(th.getAttribute("aria-sort")).toBe("none");
    const button = sortButton(instance, "name");
    expect(button.tagName).toBe("BUTTON");
    expect(button.getAttribute("type")).toBe("button");
    expect(button.textContent).toBe("Name");
  });

  it("reflects the sorted column in aria-sort", () => {
    const instance = mount({ sortedBy: "stars", sortDirection: "asc" });
    expect(headerCell(instance, "stars").getAttribute("aria-sort")).toBe("ascending");
    expect(headerCell(instance, "name").getAttribute("aria-sort")).toBe("none");
    update(instance, { sortedBy: "stars", sortDirection: "desc" });
    expect(headerCell(instance, "stars").getAttribute("aria-sort")).toBe("descending");
    update(instance, { sortedBy: "name", sortDirection: "asc" });
    expect(headerCell(instance, "name").getAttribute("aria-sort")).toBe("ascending");
    expect(headerCell(instance, "stars").getAttribute("aria-sort")).toBe("none");
  });

  it("cycles asc, desc and none through onSortChange", () => {
    const reports: (TableSort | undefined)[] = [];
    const onSortChange = (sort: TableSort | undefined): void => {
      reports.push(sort);
    };
    const instance = mount({ onSortChange });
    click(sortButton(instance, "name"));
    expect(reports).toEqual([{ id: "name", direction: "asc" }]);

    update(instance, { sortedBy: "name", sortDirection: "asc", onSortChange });
    click(sortButton(instance, "name"));
    expect(reports[1]).toEqual({ id: "name", direction: "desc" });

    update(instance, { sortedBy: "name", sortDirection: "desc", onSortChange });
    click(sortButton(instance, "name"));
    expect(reports[2]).toBeUndefined();
    expect(reports).toHaveLength(3);
  });

  it("sorts from the keyboard with Enter and Space", () => {
    const reports: (TableSort | undefined)[] = [];
    const onSortChange = (sort: TableSort | undefined): void => {
      reports.push(sort);
    };
    const instance = mount({ onSortChange });
    key(sortButton(instance, "stars"), "Enter");
    expect(reports).toEqual([{ id: "stars", direction: "asc" }]);

    update(instance, { sortedBy: "stars", sortDirection: "asc", onSortChange });
    key(sortButton(instance, "stars"), " ");
    expect(reports[1]).toEqual({ id: "stars", direction: "desc" });
  });

  it("steps from a header button into the first row with ArrowDown", () => {
    const instance = mount();
    key(sortButton(instance, "name"), "ArrowDown");
    expect(tabId(instance)).toBe("button");
    expect(document.activeElement).toBe(row(instance, "button"));
  });
});

describe("table selection", () => {
  it("renders a selection column with a select-all and per-row checkboxes", () => {
    const instance = mount({ selection: "multiple" });
    const th = instance.element.querySelector<HTMLElement>("thead th[data-selection]");
    expect(th?.getAttribute("scope")).toBe("col");
    const all = selectAllBox(instance);
    expect(all.getAttribute("aria-checked")).toBe("false");
    expect(all.getAttribute("data-state")).toBe("unchecked");
    expect(all.hasAttribute("data-indeterminate")).toBe(false);
    expect(bodyRows(instance)).toHaveLength(4);
    expect(cells(instance, "button")).toHaveLength(4);
    expect(rowCheckbox(instance, "button").getAttribute("aria-checked")).toBe("false");
    expect(rowCheckbox(instance, "button").getAttribute("data-state")).toBe("unchecked");
  });

  it("names every checkbox, so a row control is not anonymous", () => {
    const instance = mount({ selection: "multiple" });
    // The header control says what it does; each row control says which row.
    expect(selectAllBox(instance).getAttribute("aria-label")).toBe("Select all rows");
    expect(rowCheckbox(instance, "button").getAttribute("aria-label")).toBe("Select Button");
    expect(rowCheckbox(instance, "menu").getAttribute("aria-label")).toBe("Select Menu");
  });

  it("lets the host name rows itself", () => {
    const instance = mount({
      selection: "single",
      selectionLabel: (row) => "Pick " + row.id,
    });
    // The host's callback is the whole name, used verbatim.
    expect(rowCheckbox(instance, "dialog").getAttribute("aria-label")).toBe("Pick dialog");
  });

  it("falls back to the row's position when the first column is not text", () => {
    const instance = mount({
      selection: "multiple",
      columns: [
        { id: "stars", header: "Stars", kind: "number" },
        { id: "name", header: "Name" },
      ],
      rows: [
        { id: "a", cells: [[{ tag: "span", children: ["1"] }], "Alpha"] },
        { id: "b", cells: [[{ tag: "span", children: ["2"] }], "Beta"] },
      ],
    });
    // Number cells are numeric, not strings, so they cannot name a control.
    const boxes = [...instance.element.querySelectorAll("[data-row-selection]")];
    expect(boxes.map((box) => box.getAttribute("aria-label"))).toEqual([
      "Select row 1",
      "Select row 2",
    ]);
  });

  it("toggles ids in multiple mode and reports them in row order", () => {
    const reports: string[][] = [];
    const onSelectionChange = (ids: string[]): void => {
      reports.push(ids);
    };
    const instance = mount({ selection: "multiple", selected: ["dialog"], onSelectionChange });
    click(rowCheckbox(instance, "button"));
    expect(reports).toEqual([["button", "dialog"]]);

    update(instance, {
      selection: "multiple",
      selected: ["button", "dialog"],
      onSelectionChange,
    });
    click(rowCheckbox(instance, "button"));
    expect(reports[1]).toEqual(["dialog"]);
  });

  it("selects one id in single mode and does not re-report it", () => {
    const reports: string[][] = [];
    const onSelectionChange = (ids: string[]): void => {
      reports.push(ids);
    };
    const instance = mount({ selection: "single", selected: ["button"], onSelectionChange });
    click(rowCheckbox(instance, "button"));
    expect(reports).toEqual([]);
    click(rowCheckbox(instance, "dialog"));
    expect(reports).toEqual([["dialog"]]);
  });

  it("toggles with Space in multiple mode and selects with Space in single mode", () => {
    const multipleReports: string[][] = [];
    const multiple = mount({
      selection: "multiple",
      onSelectionChange: (ids) => multipleReports.push(ids),
    });
    press(multiple, " ");
    expect(multipleReports).toEqual([["button"]]);

    update(multiple, {
      selection: "multiple",
      selected: ["button"],
      onSelectionChange: (ids) => multipleReports.push(ids),
    });
    press(multiple, " ");
    expect(multipleReports[1]).toEqual([]);

    const singleReports: string[][] = [];
    const single = mount({
      selection: "single",
      selected: ["button"],
      onSelectionChange: (ids) => singleReports.push(ids),
    });
    press(single, " ");
    expect(singleReports).toEqual([]);
  });

  it("reports every enabled id from the select-all checkbox", () => {
    const reports: string[][] = [];
    const instance = mount({
      selection: "multiple",
      onSelectionChange: (ids) => reports.push(ids),
    });
    click(selectAllBox(instance));
    // menu is disabled, so it is not part of "all".
    expect(reports).toEqual([["button", "dialog", "tooltip"]]);
  });

  it("shows the select-all as mixed, checked and unchecked", () => {
    const instance = mount({ selection: "multiple", selected: ["button"] });
    const mixed = selectAllBox(instance);
    expect(mixed.getAttribute("aria-checked")).toBe("mixed");
    expect(mixed.getAttribute("data-state")).toBe("indeterminate");
    expect(mixed.hasAttribute("data-indeterminate")).toBe(true);

    update(instance, { selection: "multiple", selected: ["button", "dialog", "tooltip"] });
    const checked = selectAllBox(instance);
    expect(checked.getAttribute("aria-checked")).toBe("true");
    expect(checked.getAttribute("data-state")).toBe("checked");
    expect(checked.hasAttribute("data-indeterminate")).toBe(false);

    update(instance, { selection: "multiple", selected: [] });
    expect(selectAllBox(instance).getAttribute("aria-checked")).toBe("false");
  });

  it("clears only the enabled rows and keeps a disabled selection", () => {
    const reports: string[][] = [];
    const instance = mount({
      selection: "multiple",
      selected: ["button", "dialog", "menu", "tooltip"],
      onSelectionChange: (ids) => reports.push(ids),
    });
    click(selectAllBox(instance));
    expect(reports).toEqual([["menu"]]);

    const partial = mount({
      selection: "multiple",
      selected: ["menu"],
      onSelectionChange: (ids) => reports.push(ids),
    });
    click(selectAllBox(partial));
    expect(reports[1]).toEqual(["button", "dialog", "menu", "tooltip"]);
  });

  it("leaves disabled rows inert", () => {
    const reports: string[][] = [];
    const instance = mount({
      selection: "multiple",
      onSelectionChange: (ids) => reports.push(ids),
    });
    const menu = row(instance, "menu");
    expect(menu.getAttribute("aria-disabled")).toBe("true");
    expect(menu.hasAttribute("data-disabled")).toBe(true);
    const box = rowCheckbox(instance, "menu");
    expect(box.getAttribute("aria-disabled")).toBe("true");
    expect(box.hasAttribute("data-disabled")).toBe(true);
    click(box);
    expect(reports).toEqual([]);
  });

  it("reflects selected ids in aria-selected and data-selected", () => {
    const instance = mount({ selection: "multiple", selected: ["dialog"] });
    expect(row(instance, "dialog").getAttribute("aria-selected")).toBe("true");
    expect(row(instance, "dialog").hasAttribute("data-selected")).toBe(true);
    expect(row(instance, "button").getAttribute("aria-selected")).toBe("false");
    expect(row(instance, "button").hasAttribute("data-selected")).toBe(false);
  });

  it("selects every enabled row with Ctrl+A in multiple mode", () => {
    const reports: string[][] = [];
    const instance = mount({
      selection: "multiple",
      onSelectionChange: (ids) => reports.push(ids),
    });
    press(instance, "a", { ctrlKey: true });
    expect(reports).toEqual([["button", "dialog", "tooltip"]]);

    const single = mount({
      selection: "single",
      onSelectionChange: (ids) => reports.push(ids),
    });
    press(single, "a", { ctrlKey: true });
    expect(reports).toHaveLength(1);
  });

  it("renders select-all inert in single mode, where all means one", () => {
    const reports: string[][] = [];
    const instance = mount({
      selection: "single",
      selected: ["dialog"],
      onSelectionChange: (ids) => reports.push(ids),
    });
    const all = selectAllBox(instance);
    expect(all.getAttribute("aria-disabled")).toBe("true");
    expect(all.getAttribute("aria-checked")).toBe("false");
    click(all);
    expect(reports).toEqual([]);
  });

  it("disables select-all when no row can be selected", () => {
    const reports: string[][] = [];
    const instance = mount({
      selection: "multiple",
      rows: [{ id: "only", cells: ["Only", "1", "2024-01-01"], disabled: true }],
      onSelectionChange: (ids) => reports.push(ids),
    });
    const all = selectAllBox(instance);
    expect(all.getAttribute("aria-disabled")).toBe("true");
    expect(all.hasAttribute("data-disabled")).toBe(true);
    click(all);
    expect(reports).toEqual([]);
    expect(tabRow(instance)).toBeUndefined();
  });
});

describe("table keyboard", () => {
  it("moves the roving tab stop with the arrows and clamps at the ends", () => {
    const instance = mount();
    expect(tabId(instance)).toBe("button");
    press(instance, "ArrowDown");
    expect(tabId(instance)).toBe("dialog");
    expect(document.activeElement).toBe(row(instance, "dialog"));
    // menu is disabled, so the next enabled row is tooltip.
    press(instance, "ArrowDown");
    expect(tabId(instance)).toBe("tooltip");
    press(instance, "ArrowDown");
    expect(tabId(instance)).toBe("tooltip");
    press(instance, "ArrowUp");
    expect(tabId(instance)).toBe("dialog");
    expect(bodyRows(instance).filter((element) => element.getAttribute("tabindex") === "0")).toHaveLength(1);
  });

  it("jumps to the first and last enabled row with Home and End", () => {
    const instance = mount();
    press(instance, "End");
    expect(tabId(instance)).toBe("tooltip");
    press(instance, "Home");
    expect(tabId(instance)).toBe("button");
  });

  it("pages ten enabled rows with PageDown and PageUp", () => {
    const instance = mount({ rows: MANY_ROWS });
    expect(tabId(instance)).toBe("r0");
    press(instance, "PageDown");
    expect(tabId(instance)).toBe("r10");
    press(instance, "PageDown");
    expect(tabId(instance)).toBe("r20");
    press(instance, "PageDown");
    expect(tabId(instance)).toBe("r24");
    press(instance, "PageUp");
    expect(tabId(instance)).toBe("r14");
  });

  it("pages ten usable rows, not ten raw slots", () => {
    // Three disabled rows sit between the first row and the rest, so a page
    // that counted raw rows would land on r10 rather than the tenth usable one.
    const rows: readonly TableRow[] = Array.from({ length: 15 }, (_value, index) => ({
      id: "r" + index,
      cells: ["Row " + index, String(index), "2024-01-01"],
      disabled: index > 0 && index < 4,
    }));
    const instance = mount({ rows });
    expect(tabId(instance)).toBe("r0");
    press(instance, "PageDown");
    expect(tabId(instance)).toBe("r13");
    press(instance, "PageUp");
    expect(tabId(instance)).toBe("r0");
  });

  it("puts Home and End on the first and last usable row", () => {
    const rows: readonly TableRow[] = [
      { id: "first", cells: ["First"], disabled: true },
      { id: "a", cells: ["A"] },
      { id: "b", cells: ["B"] },
      { id: "last", cells: ["Last"], disabled: true },
    ];
    const instance = mount({ rows });
    expect(tabId(instance)).toBe("a");
    press(instance, "End");
    expect(tabId(instance)).toBe("b");
    press(instance, "Home");
    expect(tabId(instance)).toBe("a");
    expect(bodyRows(instance).filter((element) => element.getAttribute("tabindex") === "0")).toHaveLength(1);
  });

  it("activates the focused row with Enter", () => {
    const activated: string[] = [];
    const instance = mount({ onActivate: (id) => activated.push(id) });
    press(instance, "Enter");
    expect(activated).toEqual(["button"]);
  });

  it("activates a row on double click, but not a disabled row", () => {
    const activated: string[] = [];
    const instance = mount({ onActivate: (id) => activated.push(id) });
    dblclick(row(instance, "dialog"));
    expect(activated).toEqual(["dialog"]);
    dblclick(row(instance, "menu"));
    expect(activated).toEqual(["dialog"]);
  });

  it("falls back to the first selected row when the focused row disappears", () => {
    const instance = mount({ selection: "multiple", selected: ["tooltip"] });
    expect(tabId(instance)).toBe("tooltip");
    press(instance, "ArrowUp");
    expect(tabId(instance)).toBe("dialog");
    update(instance, {
      selection: "multiple",
      selected: ["tooltip"],
      rows: ROWS.filter((entry) => entry.id !== "dialog"),
    });
    expect(tabId(instance)).toBe("tooltip");
  });
});

describe("table lifecycle", () => {
  it("re-renders rows and columns when the host changes them", () => {
    const instance = mount();
    update(instance, {
      columns: [{ id: "name", header: "Name" }],
      rows: [{ id: "button", cells: ["Button renamed"] }],
    });
    expect(headerCells(instance)).toHaveLength(1);
    expect(bodyRows(instance)).toHaveLength(1);
    expect(cells(instance, "button")[0]?.textContent).toBe("Button renamed");
  });

  it("stops reporting after dispose", () => {
    const activated: string[] = [];
    const instance = mount({ onActivate: (id) => activated.push(id) });
    const first = row(instance, "button");
    instance.dispose();
    key(first, "Enter");
    expect(activated).toEqual([]);
  });
});
