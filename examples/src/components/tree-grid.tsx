import { useState } from "react";
import { TreeGrid } from "@bevelo/react";
import type { TreeGridColumn, TreeItem } from "@bevelo/core";
import type { ComponentDoc } from "../types";

/** A small repository, which is the shape the grid is for: a tree with facts
 * beside it that are not in the tree. */
const project: readonly TreeItem[] = [
  {
    id: "src",
    label: "src",
    children: [
      {
        id: "components",
        label: "components",
        children: [
          { id: "button.ts", label: "button.ts" },
          { id: "table.ts", label: "table.ts" },
          { id: "tree-grid.ts", label: "tree-grid.ts" },
        ],
      },
      { id: "index.ts", label: "index.ts" },
    ],
  },
  {
    id: "docs",
    label: "docs",
    children: [{ id: "guide.md", label: "guide.md" }],
  },
  { id: "package.json", label: "package.json" },
];

/** The facts the tree does not carry. A column's cell reads them by item id,
 * which is the only key the tree's data offers. */
const sizes: ReadonlyMap<string, string> = new Map([
  ["src", "—"],
  ["components", "—"],
  ["button.ts", "7.4 kB"],
  ["table.ts", "21.8 kB"],
  ["tree-grid.ts", "15.2 kB"],
  ["index.ts", "2.1 kB"],
  ["docs", "—"],
  ["guide.md", "9.6 kB"],
  ["package.json", "1.3 kB"],
]);

const columns: readonly TreeGridColumn[] = [
  // The first column is the tree itself: its cell is ignored, because the
  // expand/collapse twisty and the label are what make the row a tree row.
  { id: "name", header: "Name" },
  {
    id: "size",
    header: "Size",
    kind: "number",
    align: "right",
    width: 90,
    cell: (item) => sizes.get(item.id) ?? "",
  },
];

/** The branch that cannot be used, with one child inside it. Disability
 * inherits down the subtree, so nothing under it is focusable. */
const locked: readonly TreeItem[] = [
  {
    id: "public",
    label: "public",
    children: [
      { id: "index.html", label: "index.html" },
      { id: "robots.txt", label: "robots.txt" },
    ],
  },
  {
    id: "secret",
    label: "secret",
    expanded: true,
    disabled: true,
    children: [
      { id: "keys.txt", label: "keys.txt" },
      { id: "notes.md", label: "notes.md" },
    ],
  },
  { id: "package.json", label: "package.json" },
];

const allIds = ["src", "components", "docs"];

export const doc: ComponentDoc = {
  name: "tree-grid",
  title: "Tree grid",
  description:
    "A tree flattened into rows with a column grid laid over it: an expand/collapse twisty and a label in the first column, and the host's own cells beside them. Use it for a file listing with sizes or dates, an outline with owners, or any hierarchy that has facts per row.",
  spec: "APG: Tree grid",
  keyboard: [
    {
      keys: "ArrowDown",
      does: "Moves focus to the next visible enabled row, clamping at the end.",
    },
    {
      keys: "ArrowUp",
      does: "Moves focus to the previous visible enabled row, clamping at the start.",
    },
    { keys: "Home", does: "Moves focus to the first enabled row." },
    { keys: "End", does: "Moves focus to the last visible enabled row." },
    {
      keys: "PageDown",
      does: "Moves ten visible enabled rows down, clamping at the last.",
    },
    { keys: "PageUp", does: "Moves ten visible enabled rows up, clamping at the first." },
    {
      keys: "ArrowRight",
      does: "On a collapsed parent, expands it; on an expanded parent, moves to its first enabled child. Does nothing on a leaf.",
    },
    {
      keys: "ArrowLeft",
      does: "On an expanded parent, collapses it; otherwise moves to the parent row.",
    },
    {
      keys: "Enter",
      does: "On a parent, toggles its expansion; on a leaf, selects it.",
    },
    { keys: "Space", does: "Selects the focused row, or deselects it in multiple selection." },
  ],
  notes: [
    "The first column is never data: it always renders the twisty and the label, and a cell on column[0] is ignored. Columns after it take cell(item) and render an empty cell when that is absent rather than inventing a value.",
    "Expansion and selection are the host's when expanded or selected is passed, and the grid keeps its own copy otherwise. onExpandedChange and onSelectionChange are reported in both modes, so a host can log them without controlling anything.",
    "There is no sorting here. The table has sortedBy, sortDirection and onSortChange; this component's props give it none of them, so a sortable header would be a button that reports nothing. Header cells are static and carry data-kind and data-align for the host's stylesheet.",
    "The twisty is a real button with its own aria-expanded and aria-label, but tabindex=-1: the row is the tab stop, so a keyboard user visits one row per stop and opens it with ArrowRight or Enter.",
    "A disabled row is announced, is skipped by arrow keys, cannot be expanded, selected or activated, and — because disabled inherits — neither can its subtree. That is why the disabled branch is shown expanded: its children exist and are announced as unusable.",
    "disabled inherits down a subtree; a leaf's aria-expanded is omitted rather than written false, because a leaf has no children to promise.",
    "with selection=\"none\" no row carries aria-selected: nothing can be selected, so \"not selected\" is not information.",
    "Column widths are written as inline style on the th by the component itself; the example only uses the width prop, never CSS.",
    "The instance API exposes expandedIds(), visibleIds(), selectedIds() and toggle(id).",
  ],
  examples: [
    {
      id: "tree-grid-basic",
      title: "A file tree with two columns",
      description:
        "Two branches start open and the size column is filled by the host from a lookup by item id. Expansion is internal here; the selection is the host's, so the log under the grid shows what a press reports.",
      render() {
        const [selected, setSelected] = useState<readonly string[]>(["index.ts"]);
        return (
          <div className="stack">
            <TreeGrid
              label="Project files"
              columns={columns}
              items={project}
              defaultExpanded={["src", "components"]}
              selection="single"
              selected={selected}
              onSelectionChange={(ids) => setSelected(ids)}
            />
            <p className="muted" data-log>
              selected: {selected.length === 0 ? "none" : selected.join(", ")}
            </p>
          </div>
        );
      },
    },
    {
      id: "tree-grid-controlled-expansion",
      title: "Expansion controlled by the host",
      description:
        "Passing expanded hands the open set to the host, so buttons outside the grid open every branch or close them all. The grid reports what its twisties ask for and renders exactly the set it is given.",
      render() {
        const [expanded, setExpanded] = useState<readonly string[]>(["src"]);
        return (
          <div className="stack">
            <div className="row">
              <button type="button" onClick={() => setExpanded(allIds)}>
                Expand all
              </button>
              <button type="button" onClick={() => setExpanded([])}>
                Collapse all
              </button>
            </div>
            <TreeGrid
              label="Project files"
              caption="Expansion is the host's array"
              columns={columns}
              items={project}
              expanded={expanded}
              onExpandedChange={(ids) => setExpanded(ids)}
            />
            <p className="muted" data-log>
              expanded: {expanded.length === 0 ? "none" : expanded.join(", ")}
            </p>
          </div>
        );
      },
    },
    {
      id: "tree-grid-multiple-selection",
      title: "Multiple selection",
      description:
        "selection=\"multiple\" lets a row toggle in and out of the set; the grid adds aria-multiselectable and the log reads the host's array back in the order the presses made it.",
      render() {
        const [selected, setSelected] = useState<readonly string[]>([]);
        return (
          <div className="stack">
            <TreeGrid
              label="Files to publish"
              columns={columns}
              items={project}
              defaultExpanded={["src"]}
              selection="multiple"
              selected={selected}
              onSelectionChange={(ids) => setSelected(ids)}
            />
            <p className="muted" data-log>
              {selected.length} selected: {selected.length === 0 ? "none" : selected.join(", ")}
            </p>
          </div>
        );
      },
    },
    {
      id: "tree-grid-disabled-branch",
      title: "A disabled branch",
      description:
        "The expanded \"secret\" row is disabled, and disabled inherits: its children are rendered and announced but none of them can be focused, expanded or selected. Arrows step over the whole subtree; the twisty on the parent is inert too.",
      render() {
        const [selected, setSelected] = useState<readonly string[]>(["index.html"]);
        return (
          <div className="stack">
            <TreeGrid
              label="Repository contents"
              columns={columns}
              items={locked}
              selection="single"
              selected={selected}
              onSelectionChange={(ids) => setSelected(ids)}
            />
            <p className="muted" data-log>
              selected: {selected.length === 0 ? "none" : selected.join(", ")}
            </p>
          </div>
        );
      },
    },
  ],
};
