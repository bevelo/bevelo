import { useState } from "react";
import { Tree } from "@bevelo/react";
import type { TreeItem } from "@bevelo/core";
import type { ComponentDoc } from "../types";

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
          { id: "tree.ts", label: "tree.ts" },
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
  { id: "readme.md", label: "readme.md" },
];

const expandedIds = ["src", "components", "docs"] as const;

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
    label: "secret (disabled)",
    expanded: true,
    disabled: true,
    children: [
      { id: "keys.txt", label: "keys.txt" },
      { id: "notes.md", label: "notes.md" },
    ],
  },
  { id: "package.json", label: "package.json" },
];

export const doc: ComponentDoc = {
  name: "tree",
  title: "Tree",
  description:
    "A single-select tree of nested rows with the WAI-ARIA tree view keyboard contract and one roving tab stop. Expansion is the only state the component owns; selection is always the host's. Use it for file explorers, outlines and any nested list a keyboard must walk.",
  spec: "APG: Tree view (single-select)",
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
    { keys: "End", does: "Moves focus to the last enabled row." },
    {
      keys: "ArrowRight",
      does: "On a collapsed parent, expands it; on an expanded parent, moves to its first enabled child.",
    },
    {
      keys: "ArrowLeft",
      does: "On an expanded parent, collapses it; otherwise moves to the parent row.",
    },
    { keys: "Enter", does: "Reports the focused row through onSelect." },
    { keys: "Space", does: "Reports the focused row through onSelect." },
    {
      keys: "a-z 0-9",
      does: "Typeahead: moves focus to the next row whose label starts with that character, wrapping, without selecting it.",
    },
  ],
  notes: [
    "Selection is always the host's: onSelect reports an id and the component never changes what it renders. Expansion works the same way when expanded is passed, and keeps an internal copy only while it is not.",
    "A press on a parent row both toggles its expansion and selects it. The markup has no twisty, so the row is the only target a pointer has.",
    "disabled inherits: a disabled parent makes its whole subtree disabled, because a focusable row inside an inert branch would be worse than the parent alone.",
    "Rows are a flat list of role=treeitem elements carrying aria-level, not nested lists — that is what makes \"the next visible row\" one array position instead of a DOM walk. indent sets the left padding per level in pixels (16 by default).",
    "aria-expanded is written only on rows with children; aria-selected is written on every row, because this is a single-select tree and \"not selected\" is information.",
    "The tab stop follows the row the user moved to. When a host collapses an ancestor of that row, focus falls back to the nearest visible ancestor, then to the selected row, then to the first usable row.",
    "Typeahead has no typed buffer or timeout: each printable key matches from the row after the current one, so it finds a label by its letters but does not build up a word.",
    "The instance API exposes expandedIds(), visibleIds() and toggle(id).",
    "There is no multi-select, no drag and no per-row icon slot: a row is its label. Use Sortable for reordering and Listbox for flat multi-select.",
  ],
  examples: [
    {
      id: "tree-basic",
      title: "Basic",
      description:
        "Two branches start open. Arrows move, Right and Left expand and collapse, Enter or Space selects, and the selection is rendered by the host from onSelect.",
      render() {
        const [selected, setSelected] = useState("readme.md");
        return (
          <div className="stack">
            <Tree
              label="Project files"
              items={project}
              defaultExpanded={["src", "components"]}
              selected={selected}
              onSelect={setSelected}
            />
            <p className="muted" data-log>
              selected: {selected}
            </p>
          </div>
        );
      },
    },
    {
      id: "tree-controlled-expansion",
      title: "Controlled expansion",
      description:
        "Passing expanded hands the open set to the host, so buttons outside the tree can open every branch or close them all and the tree renders exactly that.",
      render() {
        const [expanded, setExpanded] = useState<string[]>(["src"]);
        return (
          <div className="stack">
            <div className="row">
              <button type="button" onClick={() => setExpanded([...expandedIds])}>
                Expand all
              </button>
              <button type="button" onClick={() => setExpanded([])}>
                Collapse all
              </button>
            </div>
            <Tree
              label="Project files"
              items={project}
              expanded={expanded}
              onExpandedChange={(ids) => setExpanded([...ids])}
            />
            <p className="muted" data-log>
              expanded: {expanded.length === 0 ? "none" : expanded.join(", ")}
            </p>
          </div>
        );
      },
    },
    {
      id: "tree-disabled",
      title: "Disabled",
      description:
        "A disabled tree renders its rows and the selected one but has no tab stop, no keys and no reports, so a host that needs the state visible can still show it.",
      render() {
        return (
          <div className="stack">
            <Tree
              label="Project files (read only)"
              items={project}
              defaultExpanded={["src"]}
              selected="index.ts"
              disabled
            />
            <p className="muted">Tab skips the tree and the arrows do nothing.</p>
          </div>
        );
      },
    },
    {
      id: "tree-disabled-branch",
      title: "An inert branch, and a wider indent",
      description:
        "The expanded \"secret\" row is disabled, and disabled inherits: its children are announced as disabled too and none of them is focusable. indent={24} widens the per-level padding.",
      render() {
        const [selected, setSelected] = useState("index.html");
        return (
          <div className="stack">
            <Tree
              label="Repository"
              items={locked}
              indent={24}
              selected={selected}
              onSelect={setSelected}
            />
            <p className="muted" data-log>
              selected: {selected}
            </p>
          </div>
        );
      },
    },
  ],
};
