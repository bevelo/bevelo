// Tree on Svelte against what the React wrapper offers: checkboxes, async
// children, selection modes, actions, paths and the imperative api.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { TreeItem } from "@bevelo/core";
import Tree, { type TreeApi } from "../src/tree.svelte";
import LazyHarness from "./tree-lazy-harness.svelte";

let app: Record<string, unknown> | undefined;
afterEach(() => {
  if (app !== undefined) {
    unmount(app);
    app = undefined;
  }
  document.body.innerHTML = "";
});

function target(): HTMLElement {
  const element = document.createElement("div");
  document.body.append(element);
  return element;
}

const ITEMS: TreeItem[] = [
  { id: "fe", label: "Frontend", children: [{ id: "react", label: "React" }, { id: "vue", label: "Vue" }] },
  { id: "be", label: "Backend", children: [{ id: "db", label: "Databases", children: [{ id: "pg", label: "Postgres" }] }] },
];

const row = (id: string): HTMLElement => document.body.querySelector<HTMLElement>(`[data-id='${id}']`)!;
const settle = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  flushSync();
};

describe("Tree capabilities on Svelte", () => {
  it("capability(tree.checked) renders a checkbox per row and reports the checked ids", () => {
    const reports: string[][] = [];
    app = mount(Tree, {
      target: target(),
      props: {
        items: ITEMS,
        checkboxes: true,
        defaultChecked: ["react"],
        defaultExpanded: ["fe"],
        onCheckedChange: (ids: string[]) => reports.push(ids),
      },
    });
    flushSync();
    const box = (id: string) => row(id).querySelector<HTMLInputElement>("[data-part='checkbox']")!;
    expect(box("react").checked).toBe(true);
    expect(box("react").hasAttribute("data-checked")).toBe(true);
    box("vue").click();
    flushSync();
    expect(reports).toEqual([["react", "vue"]]);
    expect(box("vue").checked).toBe(true);
    expect(row("vue").getAttribute("aria-selected")).toBe("false");
  });

  it("capability(tree.loadChildren) loads a branch on open and exposes loading and failed state", async () => {
    const calls: string[] = [];
    const pending = new Map<string, { resolve: () => void; reject: (error: Error) => void }>();
    app = mount(LazyHarness, { target: target(), props: { calls, settle: pending } });
    flushSync();
    expect(row("users").getAttribute("aria-expanded")).toBe("false");
    row("users").click();
    flushSync();
    expect(calls).toEqual(["users"]);
    expect(row("users").getAttribute("aria-busy")).toBe("true");
    expect(row("users").querySelector("[data-part='indicator']")!.textContent).toBe("…");
    pending.get("users")!.resolve();
    await settle();
    expect(row("users").hasAttribute("aria-busy")).toBe(false);
    expect(row("u1").getAttribute("aria-level")).toBe("2");
    row("archive").click();
    flushSync();
    pending.get("archive")!.reject(new Error("network"));
    await settle();
    const indicator = row("archive").querySelector("[data-part='indicator']")!;
    expect(indicator.textContent).toBe("!");
    expect(indicator.hasAttribute("data-failed")).toBe(true);
  });

  it("capability(tree.selection) keeps a multiple selection from defaultValue", () => {
    const selects: string[] = [];
    app = mount(Tree, {
      target: target(),
      props: { items: ITEMS, mode: "multiple", defaultValue: ["fe"], onSelect: (id: string) => selects.push(id) },
    });
    flushSync();
    expect(row("fe").getAttribute("aria-selected")).toBe("true");
    row("be").click();
    flushSync();
    expect(row("fe").getAttribute("aria-selected")).toBe("true");
    expect(row("be").getAttribute("aria-selected")).toBe("true");
    row("fe").click();
    flushSync();
    expect(row("fe").getAttribute("aria-selected")).toBe("false");
    expect(selects).toEqual(["be", "fe"]);
  });

  it("capability(tree.onAction) reports an action without selecting in mode none", () => {
    const actions: unknown[][] = [];
    const selects: string[] = [];
    app = mount(Tree, {
      target: target(),
      props: {
        items: ITEMS,
        mode: "none",
        onAction: (id: string, details: unknown) => actions.push([id, details]),
        onSelect: (id: string) => selects.push(id),
      },
    });
    flushSync();
    row("fe").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    flushSync();
    expect(actions).toEqual([["fe", { event: undefined }]]);
    expect(selects).toEqual([]);
    expect(row("fe").getAttribute("aria-selected")).toBe("false");
  });

  it("capability(tree.paths) builds the tree from path strings", () => {
    app = mount(Tree, {
      target: target(),
      props: { paths: ["src/index.ts", "src/lib/a.ts", "README.md"], defaultExpanded: ["src"] },
    });
    flushSync();
    expect(row("src").getAttribute("aria-expanded")).toBe("true");
    expect(row("src/index.ts").textContent).toContain("index.ts");
    expect(row("src/lib").getAttribute("aria-level")).toBe("2");
    expect(row("README.md")).not.toBeNull();
  });

  it("capability(tree.controller) exposes expandAll, collapseAll, setValue and reveal", () => {
    const changes: string[][] = [];
    app = mount(Tree, {
      target: target(),
      props: { items: ITEMS, onChange: (ids: string[]) => changes.push(ids) },
    });
    flushSync();
    const api = (app as unknown as { api(): TreeApi }).api();
    api.expandAll();
    flushSync();
    expect(changes.at(-1)).toEqual(["fe", "be", "db"]);
    expect(row("pg")).not.toBeNull();
    api.collapseAll();
    flushSync();
    expect(row("pg")).toBeNull();
    api.reveal("pg");
    flushSync();
    expect(row("pg").getAttribute("tabindex")).toBe("0");
    api.setValue("pg");
    flushSync();
    expect(row("pg").getAttribute("aria-selected")).toBe("true");
  });
});
