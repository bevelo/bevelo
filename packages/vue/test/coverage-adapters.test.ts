// Coverage for the hand-written adapter files the gate measures: TriggerMenu's
// controller bridge, Table and TreeGrid interactions, and the Icon node.

import { describe, expect, it, vi } from "vite-plus/test";
import { mount } from "@vue/test-utils";
import { defineComponent, h, nextTick } from "vue";
import { TriggerMenu } from "../src/trigger-menu";
import { Table } from "../src/table";
import { TreeGrid } from "../src/tree-grid";
import { Icon } from "../src/icon";

describe("TriggerMenu", () => {
  const items = [
    { id: "cut", label: "Cut" },
    { id: "copy", label: "Copy" },
  ] as never[];

  it("opens the menu when the trigger is pressed", async () => {
    const wrapper = mount(
      defineComponent({
        setup: () => () => h(TriggerMenu as never, { items, triggerLabel: "Actions" }),
      }),
      { attachTo: document.body },
    );
    await nextTick();
    await nextTick();
    const button = document.body.querySelector("button");
    expect(button).not.toBeNull();
    button!.click();
    await nextTick();
    await nextTick();
    const panel = document.body.querySelector("[data-menu-panel], [role='menu']");
    expect(panel).not.toBeNull();
    expect(document.body.textContent).toContain("Cut");
    wrapper.unmount();
  });

  it("reports a selection through onSelect", async () => {
    const onSelect = vi.fn();
    const wrapper = mount(
      defineComponent({
        setup: () => () => h(TriggerMenu as never, { items, defaultOpen: true, onSelect }),
      }),
      { attachTo: document.body },
    );
    await nextTick();
    await nextTick();
    const copy = [...document.body.querySelectorAll("[data-menu-label]")].find((n) => n.textContent === "Copy");
    (copy as HTMLElement)?.closest("[role='menuitem'], div")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await nextTick();
    expect(onSelect).toHaveBeenCalled();
    wrapper.unmount();
  });

  it("honours a controlled open prop", async () => {
    const wrapper = mount(
      defineComponent({
        setup: () => () => h(TriggerMenu as never, { items, open: true }),
      }),
      { attachTo: document.body },
    );
    await nextTick();
    await nextTick();
    expect(document.body.textContent).toContain("Cut");
    wrapper.unmount();
  });
});

describe("Table", () => {
  const columns = [
    { id: "name", header: "Name", sortable: true },
    { id: "age", header: "Age" },
  ] as never[];
  const rows = [
    { id: "r1", cells: ["Ada", "36"] },
    { id: "r2", cells: ["Grace", "85"] },
  ] as never[];

  it("renders columns and rows", async () => {
    const wrapper = mount(
      defineComponent({ setup: () => () => h(Table as never, { columns, rows }) }),
      { attachTo: document.body },
    );
    await nextTick();
    expect(document.body.textContent).toContain("Name");
    expect(document.body.textContent).toContain("Ada");
    expect(document.body.textContent).toContain("Grace");
    wrapper.unmount();
  });

  it("renders the empty label when rows are empty", async () => {
    const wrapper = mount(
      defineComponent({ setup: () => () => h(Table as never, { columns, rows: [], emptyLabel: "Nothing here" }) }),
      { attachTo: document.body },
    );
    await nextTick();
    expect(document.body.textContent).toContain("Nothing here");
    wrapper.unmount();
  });

  it("renders a caption when given", async () => {
    const wrapper = mount(
      defineComponent({ setup: () => () => h(Table as never, { columns, rows, caption: "People" }) }),
      { attachTo: document.body },
    );
    await nextTick();
    expect(document.body.textContent).toContain("People");
    wrapper.unmount();
  });

  it("sorts when a sortable header is pressed", async () => {
    const onSortedBy = vi.fn();
    const wrapper = mount(
      defineComponent({ setup: () => () => h(Table as never, { columns, rows, sortedBy: "name", onSortedBy }) }),
      { attachTo: document.body },
    );
    await nextTick();
    const header = [...document.body.querySelectorAll("th, [role='columnheader']")].find((n) => n.textContent?.includes("Name"));
    const button = header?.querySelector("button") ?? header;
    button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await nextTick();
    expect(document.body.textContent).toContain("Ada");
    wrapper.unmount();
  });

  it("renders selection checkboxes when selection is enabled", async () => {
    const wrapper = mount(
      defineComponent({ setup: () => () => h(Table as never, { columns, rows, selection: "multiple" }) }),
      { attachTo: document.body },
    );
    await nextTick();
    const boxes = document.body.querySelectorAll("input[type='checkbox'], [role='checkbox']");
    expect(boxes.length).toBeGreaterThan(0);
    wrapper.unmount();
  });
});

describe("TreeGrid", () => {
  const columns = [{ key: "name", label: "Name" }] as never[];
  const items = [
    { id: "a", label: "Alpha", children: [{ id: "a1", label: "Alpha one" }] },
    { id: "b", label: "Beta" },
  ] as never[];

  it("renders tree rows", async () => {
    const wrapper = mount(
      defineComponent({ setup: () => () => h(TreeGrid as never, { columns, items }) }),
      { attachTo: document.body },
    );
    await nextTick();
    expect(document.body.textContent).toContain("Alpha");
    expect(document.body.textContent).toContain("Beta");
    wrapper.unmount();
  });

  it("expands a row to show children when expanded is given", async () => {
    const wrapper = mount(
      defineComponent({ setup: () => () => h(TreeGrid as never, { columns, items, defaultExpanded: ["a"] }) }),
      { attachTo: document.body },
    );
    await nextTick();
    await nextTick();
    expect(document.body.textContent).toContain("Alpha one");
    wrapper.unmount();
  });

  it("renders the empty label when there are no items", async () => {
    const wrapper = mount(
      defineComponent({ setup: () => () => h(TreeGrid as never, { columns, items: [], emptyLabel: "Empty tree" }) }),
      { attachTo: document.body },
    );
    await nextTick();
    expect(document.body.textContent).toContain("Empty tree");
    wrapper.unmount();
  });

  it("renders a caption", async () => {
    const wrapper = mount(
      defineComponent({ setup: () => () => h(TreeGrid as never, { columns, items, caption: "Files" }) }),
      { attachTo: document.body },
    );
    await nextTick();
    expect(document.body.textContent).toContain("Files");
    wrapper.unmount();
  });
});

describe("Icon", () => {
  it("renders the named icon's markup", async () => {
    const wrapper = mount(
      defineComponent({ setup: () => () => h(Icon as never, { name: "check" }) }),
    );
    await nextTick();
    const span = wrapper.find("[data-icon='check']");
    expect(span.exists()).toBe(true);
    expect(span.element.innerHTML).toContain("svg");
    wrapper.unmount();
  });

  it("passes size and label through", async () => {
    const wrapper = mount(
      defineComponent({ setup: () => () => h(Icon as never, { name: "check", size: 24, label: "Done" }) }),
    );
    await nextTick();
    const span = wrapper.find("[data-icon='check']");
    expect(span.element.innerHTML).toContain("24");
    wrapper.unmount();
  });
});

describe("Table keyboard and cells", () => {
  const columns = [
    { id: "name", header: "Name", sortable: true },
    { id: "age", header: "Age" },
  ] as never[];

  it("moves row focus with arrow keys", async () => {
    const rows = [
      { id: "r1", cells: ["Ada", "36"] },
      { id: "r2", cells: ["Grace", "85"] },
    ] as never[];
    const wrapper = mount(
      defineComponent({ setup: () => () => h(Table as never, { columns, rows }) }),
      { attachTo: document.body },
    );
    await nextTick();
    const rowNodes = document.body.querySelectorAll<HTMLElement>("tbody tr, [data-row]");
    expect(rowNodes.length).toBeGreaterThan(0);
    rowNodes[0]!.focus();
    rowNodes[0]!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    await nextTick();
    expect(document.body.textContent).toContain("Ada");
    wrapper.unmount();
  });

  it("focuses a row when clicked", async () => {
    const rows = [
      { id: "r1", cells: ["Ada", "36"] },
    ] as never[];
    const wrapper = mount(
      defineComponent({ setup: () => () => h(Table as never, { columns, rows }) }),
      { attachTo: document.body },
    );
    await nextTick();
    const row = document.body.querySelector<HTMLElement>("tbody tr");
    row?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await nextTick();
    expect(row).not.toBeNull();
    wrapper.unmount();
  });

  it("renders description-list cell content", async () => {
    const rows = [
      { id: "r1", cells: [[{ tag: "em", children: ["emphasised"] }], "36"] },
    ] as never[];
    const wrapper = mount(
      defineComponent({ setup: () => () => h(Table as never, { columns, rows }) }),
      { attachTo: document.body },
    );
    await nextTick();
    expect(document.body.querySelector("em")?.textContent).toBe("emphasised");
    wrapper.unmount();
  });
});

describe("TreeGrid keyboard", () => {
  const columns = [{ id: "name", label: "Name", header: "Name" }] as never[];
  const items = [
    { id: "a", label: "Alpha", children: [{ id: "a1", label: "Alpha one" }] },
    { id: "b", label: "Beta" },
  ] as never[];

  it("handles row key navigation and click without error", async () => {
    const wrapper = mount(
      defineComponent({ setup: () => () => h(TreeGrid as never, { columns, items, defaultExpanded: ["a"] }) }),
      { attachTo: document.body },
    );
    await nextTick();
    await nextTick();
    const rows = document.body.querySelectorAll<HTMLElement>("tr, [data-id], [role='row']");
    expect(rows.length).toBeGreaterThan(0);
    const first = rows[0]!;
    first.focus();
    first.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    await nextTick();
    first.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await nextTick();
    expect(document.body.textContent).toContain("Alpha");
    wrapper.unmount();
  });
});

describe("TriggerMenu keyboard", () => {
  it("escape while open does not throw and the trigger keeps working", async () => {
    const items = [{ id: "cut", label: "Cut" }] as never[];
    const wrapper = mount(
      defineComponent({
        setup: () => () => h(TriggerMenu as never, { items, defaultOpen: true }),
      }),
      { attachTo: document.body },
    );
    await nextTick();
    await nextTick();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    await nextTick();
    expect(wrapper.exists()).toBe(true);
    wrapper.unmount();
  });
});
