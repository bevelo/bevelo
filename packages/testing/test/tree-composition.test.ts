// Tree composition proof: a file tree with no primitive. The host owns data,
// selection and row markup; bindTree owns expansion/focus/keyboard DOM facts;
// bindTreeChecked remains an independent checking layer on the same rows.

import { bindTree, bindTreeChecked, treeCollection } from "@bevelo/core";
import type { TreeBinding } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";

interface FileNode {
  readonly id: string;
  readonly label: string;
  readonly disabled?: boolean;
  readonly expanded?: boolean;
  readonly children?: readonly FileNode[];
}

const files = (): readonly FileNode[] => [
  {
    id: "root",
    label: "Project",
    expanded: true,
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
      { id: "empty", label: "empty", children: [] },
    ],
  },
  { id: "downloads", label: "downloads" },
  { id: "locked", label: "locked", disabled: true, children: [{ id: "secret", label: "secret.txt" }] },
];

function key(target: Element, keyName: string, init: KeyboardEventInit = {}): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true, ...init }));
}

function click(target: Element, init: MouseEventInit = {}): void {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
}

function renderTree(options: {
  readonly controlledExpanded?: readonly string[];
  readonly acceptControlled?: boolean;
  readonly selected?: string;
  readonly withChecks?: boolean;
  readonly focusHooks?: boolean;
} = {}) {
  let items = files();
  let controlled = options.controlledExpanded;
  const expansionReports: string[][] = [];
  const selections: string[] = [];
  const retained: string[] = [];
  const released: string[] = [];
  const root = document.createElement("div");
  document.body.append(root);

  let tree!: TreeBinding<FileNode>;
  let checked: ReturnType<typeof bindTreeChecked<FileNode>> | undefined;

  const render = (): void => {
    root.innerHTML = "";
    for (const row of tree.rows()) {
      const element = document.createElement("div");
      element.setAttribute("role", "treeitem");
      element.setAttribute("data-id", row.id);
      if (row.expandable) {
        const toggle = document.createElement("span");
        toggle.setAttribute("data-tree-toggle", "");
        toggle.textContent = row.expanded ? "▾" : "▸";
        element.append(toggle);
      }
      if (options.withChecks === true) {
        const box = document.createElement("input");
        box.type = "checkbox";
        box.setAttribute("aria-label", `Check ${row.node.label}`);
        element.append(box);
      }
      const label = document.createElement("span");
      label.textContent = row.node.label;
      element.append(label);
      root.append(element);
    }
  };

  tree = bindTree<FileNode>(root, {
    items: () => items,
    label: "Files",
    ...(controlled === undefined ? {} : { expanded: () => controlled }),
    ...(options.selected === undefined ? {} : { selected: () => options.selected }),
    ...(options.focusHooks === true
      ? {
          retainFocused: (id: string) => {
            retained.push(id);
            return () => released.push(id);
          },
        }
      : {}),
    onExpandedChange: (ids) => {
      expansionReports.push([...ids]);
      if (controlled !== undefined && options.acceptControlled === true) {
        controlled = [...ids];
      } else if (controlled === undefined) {
        render();
        tree.refresh();
        checked?.refresh();
      }
    },
    onSelect: (id) => selections.push(id),
  });
  render();
  tree.refresh();
  if (options.withChecks === true) {
    checked = bindTreeChecked(root, { collection: () => treeCollection(items) });
    checked.refresh();
  }

  const item = (id: string): HTMLElement => {
    const element = root.querySelector<HTMLElement>(`[data-id="${id}"]`);
    if (element === null) throw new Error(`missing row ${id}`);
    return element;
  };

  return {
    root,
    tree,
    checked: () => checked,
    expansionReports,
    selections,
    retained,
    released,
    item,
    ids: () => [...root.querySelectorAll("[data-id]")].map((element) => element.getAttribute("data-id")),
    togglePart(id: string): HTMLElement {
      const part = item(id).querySelector<HTMLElement>("[data-tree-toggle]");
      if (part === null) throw new Error(`missing toggle ${id}`);
      return part;
    },
    setControlled(next: readonly string[]): void {
      controlled = next;
      render();
      tree.refresh();
      checked?.refresh();
    },
    replaceItems(next: readonly FileNode[]): void {
      items = next;
      render();
      tree.refresh();
      checked?.refresh();
    },
    renderNow(): void {
      render();
      tree.refresh();
      checked?.refresh();
    },
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("tree composition", () => {
  it("projects visible rows and writes tree semantics without owning row markup", () => {
    const { root, item, ids } = renderTree();

    expect(root.getAttribute("role")).toBe("tree");
    expect(root.getAttribute("aria-label")).toBe("Files");
    expect(ids()).toEqual(["root", "src", "docs", "empty", "downloads", "locked"]);
    expect(item("root").getAttribute("role")).toBe("treeitem");
    expect(item("src").getAttribute("aria-level")).toBe("2");
    expect(item("src").getAttribute("aria-expanded")).toBe("false");
    expect(item("empty").getAttribute("aria-expanded")).toBe("false");
    expect(item("downloads").hasAttribute("aria-expanded")).toBe(false);
    expect(item("locked").getAttribute("aria-disabled")).toBe("true");
    expect(item("root").tabIndex).toBe(0);
    expect(item("src").tabIndex).toBe(-1);
  });

  it("moves real DOM focus with vertical arrows and keeps exactly one tab stop", () => {
    const { tree, item } = renderTree();
    tree.focus("root");

    key(item("root"), "ArrowDown");
    expect(document.activeElement).toBe(item("src"));
    expect(item("root").tabIndex).toBe(-1);
    expect(item("src").tabIndex).toBe(0);

    key(item("src"), "ArrowDown");
    expect(document.activeElement).toBe(item("docs"));
    key(item("docs"), "ArrowUp");
    expect(document.activeElement).toBe(item("src"));
  });

  it("Right opens a closed branch, then enters its first child", () => {
    const { tree, item, ids } = renderTree();
    tree.focus("src");

    key(item("src"), "ArrowRight");
    expect(ids()).toEqual(["root", "src", "app", "test", "docs", "empty", "downloads", "locked"]);
    expect(document.activeElement).toBe(item("src"));
    expect(item("src").getAttribute("aria-expanded")).toBe("true");

    key(item("src"), "ArrowRight");
    expect(document.activeElement).toBe(item("app"));
  });

  it("Left closes an open branch and otherwise climbs to the parent", () => {
    const { tree, item, ids } = renderTree();
    tree.focus("src");
    key(item("src"), "ArrowRight");
    tree.focus("app");

    key(item("app"), "ArrowLeft");
    expect(document.activeElement).toBe(item("src"));

    key(item("src"), "ArrowLeft");
    expect(ids()).toEqual(["root", "src", "docs", "empty", "downloads", "locked"]);
    expect(document.activeElement).toBe(item("src"));

    key(item("src"), "ArrowLeft");
    expect(document.activeElement).toBe(item("root"));
  });

  it("Home and End land on enabled edge rows rather than disabled rows", () => {
    const { tree, item } = renderTree();
    tree.focus("root");

    key(item("root"), "End");
    expect(document.activeElement).toBe(item("downloads"));
    key(item("downloads"), "Home");
    expect(document.activeElement).toBe(item("root"));
  });

  it("Enter and Space activate the focused row without expanding it", () => {
    const { tree, item, selections, ids } = renderTree();
    tree.focus("src");

    key(item("src"), "Enter");
    key(item("src"), " ");

    expect(selections).toEqual(["src", "src"]);
    expect(ids()).toEqual(["root", "src", "docs", "empty", "downloads", "locked"]);
    expect(item("src").getAttribute("aria-expanded")).toBe("false");
  });

  it("typeahead moves focus without selecting and repeated letters cycle matches", () => {
    const { tree, item, selections } = renderTree();
    tree.focus("root");

    key(item("root"), "d");
    expect(document.activeElement).toBe(item("docs"));
    key(item("docs"), "d");
    expect(document.activeElement).toBe(item("downloads"));
    expect(selections).toEqual([]);
  });

  it("row clicks select and branch clicks also toggle, while the toggle part only expands", () => {
    const { item, togglePart, selections, ids } = renderTree();

    click(item("src"));
    expect(selections).toEqual(["src"]);
    expect(ids()).toEqual(["root", "src", "app", "test", "docs", "empty", "downloads", "locked"]);

    click(item("app"));
    expect(selections).toEqual(["src", "app"]);

    click(togglePart("src"));
    expect(selections).toEqual(["src", "app"]);
    expect(item("src").getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(item("src"));
  });

  it("controlled expansion is reported without being overwritten until the host accepts it", () => {
    const { tree, item, expansionReports, setControlled } = renderTree({
      controlledExpanded: ["root"],
    });
    tree.focus("src");

    key(item("src"), "ArrowRight");
    expect(expansionReports).toEqual([["root", "src"]]);
    expect(tree.expanded()).toEqual(["root"]);
    expect(item("src").getAttribute("aria-expanded")).toBe("false");

    setControlled(["root", "src"]);
    expect(item("app").getAttribute("aria-level")).toBe("3");
    expect(item("src").getAttribute("aria-expanded")).toBe("true");
  });

  it("uncontrolled expansion changes apply when the host accepts the report and rerenders", () => {
    const { tree, item, expansionReports } = renderTree();
    tree.focus("src");
    key(item("src"), "ArrowRight");

    expect(expansionReports).toEqual([["root", "src"]]);
    expect(tree.expanded()).toEqual(["root", "src"]);
    expect(item("app")).toBeTruthy();
  });

  it("collapsing the ancestor under the cursor falls back to the nearest visible ancestor", () => {
    const { tree, item, setControlled } = renderTree({ controlledExpanded: ["root", "src"] });
    tree.focus("app");
    expect(document.activeElement).toBe(item("app"));

    setControlled(["root"]);
    expect(tree.focusedId()).toBe("src");
    expect(item("src").tabIndex).toBe(0);
    expect(item("src").hasAttribute("data-current")).toBe(true);
  });

  it("reveal expands ancestors for a hidden search result without making the leaf a branch", () => {
    const { tree, item, ids, renderNow } = renderTree();

    expect(ids()).not.toContain("guide");
    expect(tree.reveal("guide")).toBe(true);
    renderNow();

    expect(ids()).toContain("guide");
    expect(item("guide").hasAttribute("aria-expanded")).toBe(false);
    expect(tree.expanded()).toContain("docs");
  });

  it("selected state is written from host state while activation remains a report", () => {
    const { item, selections } = renderTree({ selected: "guide" });

    expect(item("docs").getAttribute("aria-selected")).toBe("false");
    click(item("docs"));
    expect(selections).toEqual(["docs"]);
    expect(item("docs").getAttribute("aria-selected")).toBe("false");
  });

  it("composes with tree checking: Space checks without activating and arrows still move focus", () => {
    const { tree, item, checked, selections } = renderTree({ withChecks: true });
    tree.focus("src");
    key(item("src"), "ArrowRight");
    tree.focus("app");

    key(item("app"), " ");
    expect(checked()?.value()).toEqual(["app"]);
    expect(item("app").getAttribute("aria-checked")).toBe("true");
    expect(selections).toEqual([]);

    key(item("app"), "ArrowDown");
    expect(document.activeElement).toBe(item("test"));
  });

  it("moves and releases focused-row retention with focus ownership", () => {
    const view = renderTree({ focusHooks: true });
    const outside = document.createElement("button");
    document.body.append(outside);

    view.item("src").focus();
    expect(view.retained).toEqual(["src"]);
    key(view.item("src"), "ArrowDown");
    expect(view.retained).toEqual(["src", "docs"]);
    expect(view.released).toEqual(["src"]);

    outside.focus();
    expect(view.released).toEqual(["src", "docs"]);
    view.tree.dispose();
  });

  it("does not steal focus back after the user deliberately leaves the tree", () => {
    const { tree, item, renderNow } = renderTree();
    const outside = document.createElement("button");
    outside.textContent = "outside";
    document.body.append(outside);

    tree.focus("root");
    expect(document.activeElement).toBe(item("root"));
    outside.focus();
    renderNow();

    expect(document.activeElement).toBe(outside);
  });

  it("leaves caret keys and activation keys to nested editors", () => {
    const { tree, item, selections } = renderTree();
    tree.focus("docs");
    const editor = document.createElement("input");
    editor.type = "text";
    item("docs").append(editor);
    editor.focus();

    key(editor, "ArrowDown");
    key(editor, "Home");
    key(editor, " ");
    click(editor);

    expect(document.activeElement).toBe(editor);
    expect(selections).toEqual([]);
  });

  it("adopts a new data array on refresh and drops state for rows that no longer exist", () => {
    const { tree, item, replaceItems, ids } = renderTree();
    tree.focus("src");
    key(item("src"), "ArrowRight");

    replaceItems([{ id: "root", label: "Project", children: [{ id: "readme", label: "README" }] }]);
    expect(ids()).toEqual(["root", "readme"]);
    expect(item("readme").getAttribute("aria-level")).toBe("2");
    expect(tree.rows().map((row) => row.id)).toEqual(["root", "readme"]);
  });

  it("disabled trees remove the tab stop and ignore keys and clicks", () => {
    const host = renderTree();
    host.tree.dispose();
    host.root.innerHTML = "";
    const root = document.createElement("div");
    document.body.append(root);
    let rendered = false;
    const disabledTree = bindTree<FileNode>(root, {
      items: files(),
      disabled: true,
      onExpandedChange: () => {
        rendered = true;
      },
    });
    const row = document.createElement("div");
    row.setAttribute("data-id", "root");
    root.append(row);
    disabledTree.refresh();

    expect(row.tabIndex).toBe(-1);
    row.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    click(row);
    expect(rendered).toBe(false);
    expect(document.activeElement).not.toBe(row);
    disabledTree.dispose();
  });

  it("dispose removes keyboard and click ownership", () => {
    const { tree, item, selections } = renderTree();
    tree.focus("root");
    tree.dispose();

    key(item("root"), "ArrowDown");
    click(item("downloads"));

    expect(document.activeElement).toBe(item("root"));
    expect(selections).toEqual([]);
  });
});
