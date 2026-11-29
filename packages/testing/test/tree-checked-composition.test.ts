// Tenth composition proof: a file-picker tree nobody ships. The host owns the
// data, expansion and rows; createRovingFocus owns the arrows; bindTreeChecked
// owns checking. Neither behavior shares state with the other.

import { bindTreeChecked, createRovingFocus, treeCollection, treeRows } from "@ui-kit/core";
import { afterEach, describe, expect, it } from "vite-plus/test";

interface FileNode {
  readonly id: string;
  readonly label: string;
  readonly disabled?: boolean;
  readonly children?: readonly FileNode[];
}

const files = (): readonly FileNode[] => [
  {
    id: "root",
    label: "Project",
    children: [
      {
        id: "src",
        label: "src",
        children: [
          { id: "app", label: "app.ts" },
          { id: "test", label: "app.test.ts" },
        ],
      },
      { id: "docs", label: "docs", children: [{ id: "guide", label: "guide.md" }] },
    ],
  },
  { id: "locked", label: "locked", disabled: true, children: [{ id: "secret", label: "secret.txt" }] },
];

function key(target: Element, keyName: string, init: KeyboardEventInit = {}): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true, ...init }));
}

function click(target: Element, init: MouseEventInit = {}): void {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
}

function renderTree(options: {
  readonly value?: readonly string[];
  readonly onChange?: (value: readonly string[], id: string) => void;
} = {}) {
  const collection = treeCollection(files());
  const root = document.createElement("div");
  root.setAttribute("role", "tree");
  root.setAttribute("aria-label", "Files");
  document.body.append(root);

  let expanded: readonly string[] = ["root", "src", "docs", "locked"];
  const activations: string[] = [];

  const render = (): void => {
    root.innerHTML = "";
    for (const row of treeRows(collection, expanded)) {
      const element = document.createElement("div");
      element.setAttribute("role", "treeitem");
      element.setAttribute("data-id", row.id);
      element.setAttribute("aria-level", String(row.depth));
      if (row.disabled) element.setAttribute("aria-disabled", "true");
      element.tabIndex = -1;

      const box = document.createElement("input");
      box.type = "checkbox";
      box.setAttribute("aria-label", `Check ${row.node.label}`);
      const label = document.createElement("span");
      label.textContent = row.node.label;
      element.append(box, label);
      element.addEventListener("click", () => activations.push(row.id));
      root.append(element);
    }
  };
  render();

  const checked = bindTreeChecked(root, {
    collection,
    ...(options.value === undefined ? {} : { value: options.value }),
    ...(options.onChange === undefined ? {} : { onChange: options.onChange }),
  });
  const roving = createRovingFocus(root, { itemSelector: '[role="treeitem"]', orientation: "vertical" });
  roving.refresh();

  const item = (id: string): HTMLElement => {
    const element = root.querySelector<HTMLElement>(`[data-id="${id}"]`);
    if (element === null) throw new Error(`missing row ${id}`);
    return element;
  };
  const box = (id: string): HTMLInputElement => {
    const input = item(id).querySelector("input");
    if (!(input instanceof HTMLInputElement)) throw new Error(`missing checkbox ${id}`);
    return input;
  };

  return {
    root,
    checked,
    activations,
    item,
    box,
    setExpanded(next: readonly string[]) {
      expanded = next;
      render();
      checked.refresh();
      roving.refresh();
    },
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("tree-checked composition", () => {
  it("derives mixed branches from checked leaves and syncs native checkbox properties", () => {
    const { item, box } = renderTree({ value: ["app"] });

    expect(item("src").getAttribute("aria-checked")).toBe("mixed");
    expect(item("root").getAttribute("aria-checked")).toBe("mixed");
    expect(item("app").getAttribute("aria-checked")).toBe("true");
    expect(item("test").getAttribute("aria-checked")).toBe("false");
    expect(box("src").indeterminate).toBe(true);
    expect(box("src").checked).toBe(false);
    expect(box("app").checked).toBe(true);
    expect(item("src").hasAttribute("data-indeterminate")).toBe(true);
  });

  it("pressing a mixed branch completes it instead of clearing it", () => {
    const changes: string[][] = [];
    const { checked, box, item, activations } = renderTree({
      value: ["app"],
      onChange: (value) => changes.push([...value]),
    });

    click(box("src"));
    expect(checked.value()).toEqual(["app", "test"]);
    expect(changes).toEqual([["app", "test"]]);
    expect(item("src").getAttribute("aria-checked")).toBe("true");
    expect(box("src").indeterminate).toBe(false);
    expect(box("src").checked).toBe(true);
    // The checkbox press is checking only: it must not fall through as a row activation.
    expect(activations).toEqual([]);
  });

  it("pressing a fully checked branch clears every checkable leaf under it", () => {
    const { checked, box, item } = renderTree({ value: ["app", "test"] });
    click(box("src"));
    expect(checked.value()).toEqual([]);
    expect(item("src").getAttribute("aria-checked")).toBe("false");
    expect(item("root").getAttribute("aria-checked")).toBe("false");
  });

  it("unchecking one child makes a checked parent partial by derivation", () => {
    const { checked, box, item } = renderTree({ value: ["app", "test", "guide"] });
    click(box("app"));
    expect(checked.value()).toEqual(["test", "guide"]);
    expect(item("src").getAttribute("aria-checked")).toBe("mixed");
    expect(item("root").getAttribute("aria-checked")).toBe("mixed");
    expect(item("docs").getAttribute("aria-checked")).toBe("true");
  });

  it("Space on the row checks it and is consumed before row or roving handlers", () => {
    const { item, checked, activations } = renderTree();
    const row = item("docs");
    let rowSawSpace = false;
    row.addEventListener("keydown", (event) => {
      if (event.key === " ") rowSawSpace = true;
    });
    row.focus();
    key(row, " ");

    expect(checked.value()).toEqual(["guide"]);
    expect(row.getAttribute("aria-checked")).toBe("true");
    expect(rowSawSpace).toBe(false);
    expect(activations).toEqual([]);
  });

  it("Space inside a text input remains typing, while arrows still belong to roving", () => {
    const { item, checked } = renderTree();
    const row = item("app");
    const editor = document.createElement("input");
    editor.type = "text";
    row.append(editor);
    editor.focus();
    key(editor, " ");
    expect(checked.value()).toEqual([]);

    item("app").focus();
    key(item("app"), "ArrowDown");
    expect(document.activeElement).toBe(item("test"));
  });

  it("inherited disabled rows do not change the value, but their presses are still contained", () => {
    const changes: string[][] = [];
    const { box, item, checked, activations } = renderTree({
      onChange: (value) => changes.push([...value]),
    });
    click(box("secret"));
    key(item("secret"), " ");

    expect(checked.value()).toEqual([]);
    expect(changes).toEqual([]);
    expect(item("secret").getAttribute("aria-checked")).toBe("false");
    expect(activations).toEqual([]);
  });

  it("a branch id in the host value stands for its leaves until the first press", () => {
    const { checked, item, box } = renderTree({ value: ["src"] });
    expect(item("app").getAttribute("aria-checked")).toBe("true");
    expect(item("src").getAttribute("aria-checked")).toBe("true");
    click(box("app"));
    expect(checked.value()).toEqual(["test"]);
  });

  it("set() adopts host-controlled state and rewrites rows and live properties", () => {
    const { checked, item, box } = renderTree();
    checked.set(["guide"]);
    expect(item("docs").getAttribute("aria-checked")).toBe("true");
    expect(item("root").getAttribute("aria-checked")).toBe("mixed");
    expect(box("root").indeterminate).toBe(true);
    checked.set([]);
    expect(item("docs").getAttribute("aria-checked")).toBe("false");
    expect(box("root").indeterminate).toBe(false);
  });

  it("refresh adopts rows that leave and return as expansion changes", () => {
    const tree = renderTree({ value: ["app"] });
    tree.setExpanded(["root"]);
    expect(tree.root.querySelector('[data-id="app"]')).toBeNull();

    tree.setExpanded(["root", "src", "docs", "locked"]);
    expect(tree.item("app").getAttribute("aria-checked")).toBe("true");
    expect(tree.item("src").getAttribute("aria-checked")).toBe("mixed");
  });
});
