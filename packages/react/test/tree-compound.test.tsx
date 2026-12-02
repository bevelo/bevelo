// The compound Tree: TreeItem, TreeItemLabel, TreeGroup, TreeItemIndicator and
// TreeItemCheckbox composed by the host. Pointer and keyboard drive expansion,
// selection, checking and lazy loading; the controller expands, collapses and
// reveals rows.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  Tree,
  TreeGroup,
  TreeItem,
  TreeItemCheckbox,
  TreeItemIndicator,
  TreeItemLabel,
  createTreeController,
  treeFromPaths,
  visibleTreeRows,
  type TreeItemData,
} from "../src/tree";

let unmount: (() => void) | undefined;

function render(node: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  unmount = () => act(() => root.unmount());
  return { container, rerender: (next: ReactNode) => act(() => root.render(next)) };
}

afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
});

const data: TreeItemData[] = [
  {
    value: "frontend",
    label: "Frontend",
    children: [
      { value: "react", label: "React" },
      { value: "vue", label: "Vue", disabled: true },
      { value: "svelte", label: "Svelte" },
    ],
  },
  {
    value: "backend",
    label: "Backend",
    children: [
      { value: "node", label: "Node" },
      { value: "databases", label: "Databases", children: [{ value: "postgres", label: "Postgres" }] },
    ],
  },
  { value: "docs", label: "Docs" },
];

function Items({ items, checkbox = false }: { readonly items: readonly TreeItemData[]; readonly checkbox?: boolean }) {
  return items.map((item) => (
    <TreeItem key={item.value} value={item.value} disabled={item.disabled}>
      <TreeItemLabel>
        {checkbox && <TreeItemCheckbox aria-label={item.label} />}
        {item.label}
        {item.children && (
          <TreeItemIndicator>{(state) => (state.loading ? "…" : state.failed ? "!" : state.expanded ? "v" : ">")}</TreeItemIndicator>
        )}
      </TreeItemLabel>
      {item.children && (
        <TreeGroup>
          <Items items={item.children} checkbox={checkbox} />
        </TreeGroup>
      )}
    </TreeItem>
  ));
}

const tree = (root: ParentNode) => root.querySelector<HTMLElement>('[role="tree"]') as HTMLElement;
const row = (root: ParentNode, value: string) =>
  root.querySelector<HTMLElement>(`[role="treeitem"][data-value="${value}"]`) as HTMLElement;
const label = (root: ParentNode, value: string) =>
  row(root, value).querySelector<HTMLElement>('[data-slot="tree-label"]') as HTMLElement;
const visible = (root: ParentNode) =>
  [...root.querySelectorAll<HTMLElement>('[role="treeitem"]')].map((el) => el.dataset.value);

function press(target: Element, key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

function click(target: Element): void {
  act(() => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

describe("compound Tree", () => {
  it("renders top-level rows with levels and one tab stop", () => {
    const view = render(
      <Tree label="Stack">
        <Items items={data} />
      </Tree>,
    );
    expect(tree(view.container).getAttribute("aria-label")).toBe("Stack");
    expect(visible(view.container)).toEqual(["frontend", "backend", "docs"]);
    expect(row(view.container, "frontend").getAttribute("aria-expanded")).toBe("false");
    expect(row(view.container, "docs").hasAttribute("aria-expanded")).toBe(false);
    expect(row(view.container, "frontend").getAttribute("aria-level")).toBe("1");
    expect(row(view.container, "frontend").tabIndex).toBe(0);
    expect(row(view.container, "backend").tabIndex).toBe(-1);
  });

  it("expands and selects a branch on a label click", () => {
    const onChange = vi.fn();
    const onSelect = vi.fn();
    const view = render(
      <Tree onChange={onChange} onSelect={onSelect}>
        <Items items={data} />
      </Tree>,
    );
    click(label(view.container, "frontend"));
    expect(onChange).toHaveBeenLastCalledWith(["frontend"]);
    expect(onSelect).toHaveBeenLastCalledWith("frontend");
    expect(visible(view.container)).toEqual(["frontend", "react", "vue", "svelte", "backend", "docs"]);
    expect(row(view.container, "react").getAttribute("aria-level")).toBe("2");
    expect(row(view.container, "frontend").getAttribute("aria-selected")).toBe("true");
    expect(row(view.container, "frontend").querySelector('[data-slot="tree-indicator"]')?.textContent).toBe("v");
    expect(document.activeElement).toBe(row(view.container, "frontend"));
    click(label(view.container, "frontend"));
    expect(onChange).toHaveBeenLastCalledWith([]);
    expect(visible(view.container)).toEqual(["frontend", "backend", "docs"]);
  });

  it("ignores clicks on disabled rows", () => {
    const onSelect = vi.fn();
    const view = render(
      <Tree defaultExpanded={["frontend"]} onSelect={onSelect}>
        <Items items={data} />
      </Tree>,
    );
    expect(row(view.container, "vue").getAttribute("aria-disabled")).toBe("true");
    click(label(view.container, "vue"));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("moves through rows with arrows, Home and End, skipping disabled rows", () => {
    const view = render(
      <Tree defaultExpanded={["frontend"]}>
        <Items items={data} />
      </Tree>,
    );
    const root = tree(view.container);
    act(() => row(view.container, "frontend").focus());
    press(root, "ArrowDown");
    expect(document.activeElement).toBe(row(view.container, "react"));
    press(root, "ArrowDown");
    expect(document.activeElement).toBe(row(view.container, "svelte"));
    press(root, "ArrowUp");
    expect(document.activeElement).toBe(row(view.container, "react"));
    press(root, "End");
    expect(document.activeElement).toBe(row(view.container, "docs"));
    expect(row(view.container, "docs").tabIndex).toBe(0);
    press(root, "Home");
    expect(document.activeElement).toBe(row(view.container, "frontend"));
  });

  it("opens with ArrowRight, steps into the group, and walks back out with ArrowLeft", () => {
    const onChange = vi.fn();
    const view = render(
      <Tree onChange={onChange}>
        <Items items={data} />
      </Tree>,
    );
    const root = tree(view.container);
    act(() => row(view.container, "backend").focus());
    press(root, "ArrowRight");
    expect(onChange).toHaveBeenLastCalledWith(["backend"]);
    press(root, "ArrowRight");
    expect(document.activeElement).toBe(row(view.container, "node"));
    press(root, "ArrowLeft");
    expect(document.activeElement).toBe(row(view.container, "backend"));
    press(root, "ArrowLeft");
    expect(onChange).toHaveBeenLastCalledWith([]);
    expect(visible(view.container)).toEqual(["frontend", "backend", "docs"]);
  });

  it("selects and toggles with Enter and Space and jumps by first letter", () => {
    const onSelect = vi.fn();
    const view = render(
      <Tree onSelect={onSelect}>
        <Items items={data} />
      </Tree>,
    );
    const root = tree(view.container);
    act(() => row(view.container, "frontend").focus());
    press(root, "d");
    expect(document.activeElement).toBe(row(view.container, "docs"));
    press(root, "Enter");
    expect(onSelect).toHaveBeenLastCalledWith("docs");
    press(root, "b");
    press(root, " ");
    expect(onSelect).toHaveBeenLastCalledWith("backend");
    expect(row(view.container, "backend").getAttribute("aria-expanded")).toBe("true");
  });

  it("toggles several selections in multiple mode", () => {
    const view = render(
      <Tree mode="multiple" defaultValue={["docs"]}>
        <Items items={data} />
      </Tree>,
    );
    click(label(view.container, "backend"));
    expect(row(view.container, "backend").getAttribute("aria-selected")).toBe("true");
    expect(row(view.container, "docs").getAttribute("aria-selected")).toBe("true");
    click(label(view.container, "docs"));
    expect(row(view.container, "docs").getAttribute("aria-selected")).toBe("false");
  });

  it("reports actions without selecting in none mode", () => {
    const onAction = vi.fn();
    const view = render(
      <Tree mode="none" onAction={onAction}>
        <Items items={data} />
      </Tree>,
    );
    click(label(view.container, "docs"));
    expect(onAction).toHaveBeenCalledWith("docs", expect.objectContaining({ event: expect.anything() }));
    expect(row(view.container, "docs").getAttribute("aria-selected")).toBe("false");
  });

  it("checks rows through their checkboxes", () => {
    const onCheckedChange = vi.fn();
    const view = render(
      <Tree mode="none" defaultChecked={["react"]} defaultExpanded={["frontend"]} onCheckedChange={onCheckedChange}>
        <Items items={data} checkbox />
      </Tree>,
    );
    const react = view.container.querySelector<HTMLInputElement>('input[aria-label="React"]') as HTMLInputElement;
    const svelte = view.container.querySelector<HTMLInputElement>('input[aria-label="Svelte"]') as HTMLInputElement;
    const vue = view.container.querySelector<HTMLInputElement>('input[aria-label="Vue"]') as HTMLInputElement;
    expect(react.checked).toBe(true);
    expect(vue.disabled).toBe(true);
    click(svelte);
    expect(onCheckedChange).toHaveBeenLastCalledWith(["react", "svelte"]);
    click(react);
    expect(onCheckedChange).toHaveBeenLastCalledWith(["svelte"]);
  });

  it("shows loading and failure states while children load", async () => {
    let fail: ((reason: unknown) => void) | undefined;
    const loadChildren = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          fail = reject;
        }),
    );
    const view = render(
      <Tree loadChildren={loadChildren}>
        <Items items={data} />
      </Tree>,
    );
    click(label(view.container, "backend"));
    expect(loadChildren).toHaveBeenCalledWith("backend", expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(row(view.container, "backend").querySelector('[data-slot="tree-indicator"]')?.textContent).toBe("…");
    await act(async () => {
      fail?.(new Error("offline"));
    });
    expect(row(view.container, "backend").querySelector('[data-slot="tree-indicator"]')?.textContent).toBe("!");
  });

  it("refuses keys and clicks when disabled", () => {
    const onChange = vi.fn();
    const view = render(
      <Tree disabled onChange={onChange}>
        <Items items={data} />
      </Tree>,
    );
    expect(tree(view.container).getAttribute("aria-disabled")).toBe("true");
    press(tree(view.container), "ArrowRight");
    click(label(view.container, "frontend"));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("follows controlled expansion", () => {
    const onChange = vi.fn();
    const view = render(
      <Tree expanded={["backend", "databases"]} onChange={onChange}>
        <Items items={data} />
      </Tree>,
    );
    expect(visible(view.container)).toContain("postgres");
    click(label(view.container, "backend"));
    expect(onChange).toHaveBeenLastCalledWith(["databases"]);
    expect(visible(view.container)).toContain("postgres");
  });

  it("expands, collapses, reveals and selects through its controller", () => {
    const controller = createTreeController();
    const onChange = vi.fn();
    const onSelect = vi.fn();
    const view = render(
      <Tree items={data} controller={controller} onChange={onChange} onSelect={onSelect}>
        <Items items={data} />
      </Tree>,
    );
    act(() => controller.expandAll());
    expect(onChange).toHaveBeenLastCalledWith(["frontend", "backend", "databases"]);
    expect(visible(view.container)).toContain("postgres");
    act(() => controller.collapseAll());
    expect(visible(view.container)).toEqual(["frontend", "backend", "docs"]);
    act(() => controller.reveal("postgres"));
    expect(onChange).toHaveBeenLastCalledWith(["backend", "databases"]);
    expect(row(view.container, "postgres").tabIndex).toBe(0);
    act(() => controller.setValue("node"));
    expect(onSelect).toHaveBeenLastCalledWith("node");
    expect(row(view.container, "node").getAttribute("aria-selected")).toBe("true");
    act(() => controller.setValue(null));
    expect(row(view.container, "node").getAttribute("aria-selected")).toBe("false");
  });

  it("builds rows from paths on the data path", () => {
    const view = render(<Tree paths={["src/index.ts", "src/lib/a.ts", "README.md"]} defaultExpanded={["src"]} label="Files" />);
    const rows = [...view.container.querySelectorAll('[role="treeitem"]')].map((el) => el.textContent);
    expect(rows.some((text) => text?.includes("index.ts"))).toBe(true);
    expect(rows.some((text) => text?.includes("README.md"))).toBe(true);
  });
});

describe("tree helpers", () => {
  it("builds nested items from paths", () => {
    expect(treeFromPaths(["a/b", "a/c/", "d", ""])).toEqual([
      {
        id: "a",
        value: "a",
        label: "a",
        children: [
          { id: "a/b", value: "a/b", label: "b" },
          { id: "a/c", value: "a/c", label: "c" },
        ],
      },
      { id: "d", value: "d", label: "d" },
    ]);
  });

  it("flattens only expanded branches", () => {
    const items = [{ id: "a", children: [{ id: "b" }] }, { value: "c", children: [{ value: "d" }] }];
    expect(visibleTreeRows(items).map((item) => item.id ?? item.value)).toEqual(["a", "c"]);
    expect(visibleTreeRows(items, new Set(["c"])).map((item) => item.id ?? item.value)).toEqual(["a", "c", "d"]);
    expect(visibleTreeRows(items, ["a"]).map((item) => item.id ?? item.value)).toEqual(["a", "b", "c"]);
  });
});
