// Tree on Solid against what the React wrapper offers: checkboxes, async
// children, selection modes, actions, paths and the controller.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { TreeItem } from "@bevelo/core";
import { Tree, createTreeController } from "../src/tree";

let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

function mount(view: () => ReturnType<typeof Tree>): void {
  const host = document.createElement("div");
  document.body.append(host);
  dispose = render(view, host);
}

const ITEMS: TreeItem[] = [
  { id: "fe", label: "Frontend", children: [{ id: "react", label: "React" }, { id: "vue", label: "Vue" }] },
  { id: "be", label: "Backend", children: [{ id: "db", label: "Databases", children: [{ id: "pg", label: "Postgres" }] }] },
];

const row = (id: string): HTMLElement => document.body.querySelector<HTMLElement>(`[data-id='${id}']`)!;
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe("Tree capabilities on Solid", () => {
  it("capability(tree.checked) renders a checkbox per row and reports the checked ids", () => {
    const reports: string[][] = [];
    mount(() => (
      <Tree
        items={ITEMS}
        checkboxes
        defaultChecked={["react"]}
        defaultExpanded={["fe"]}
        onCheckedChange={(ids) => reports.push(ids)}
      />
    ));
    const box = (id: string) => row(id).querySelector<HTMLInputElement>("[data-part='checkbox']")!;
    expect(box("react").checked).toBe(true);
    expect(box("react").hasAttribute("data-checked")).toBe(true);
    box("vue").click();
    expect(reports).toEqual([["react", "vue"]]);
    expect(box("vue").checked).toBe(true);
    expect(row("vue").getAttribute("aria-selected")).toBe("false");
  });

  it("capability(tree.loadChildren) loads a branch on open and exposes loading and failed state", async () => {
    const calls: string[] = [];
    const pending = new Map<string, { resolve: () => void; reject: (error: Error) => void }>();
    const [loaded, setLoaded] = createSignal<TreeItem[]>([]);
    mount(() => (
      <Tree
        items={[
          { id: "users", label: "users", branch: true, children: loaded() },
          { id: "archive", label: "archive", branch: true },
        ]}
        loadChildren={(id, details) => {
          calls.push(id);
          expect(details.signal).toBeInstanceOf(AbortSignal);
          return new Promise<void>((resolve, reject) => {
            pending.set(id, { resolve: () => (setLoaded([{ id: "u1", label: "user_1" }]), resolve()), reject });
          });
        }}
        renderIndicator={(state) => (state.loading ? "…" : state.failed ? "!" : ">")}
      />
    ));
    expect(row("users").getAttribute("aria-expanded")).toBe("false");
    row("users").click();
    expect(calls).toEqual(["users"]);
    expect(row("users").getAttribute("aria-busy")).toBe("true");
    expect(row("users").querySelector("[data-part='indicator']")!.textContent).toBe("…");
    pending.get("users")!.resolve();
    await settle();
    expect(row("users").hasAttribute("aria-busy")).toBe(false);
    expect(row("u1").getAttribute("aria-level")).toBe("2");
    row("archive").click();
    pending.get("archive")!.reject(new Error("network"));
    await settle();
    const indicator = row("archive").querySelector("[data-part='indicator']")!;
    expect(indicator.textContent).toBe("!");
    expect(indicator.hasAttribute("data-failed")).toBe(true);
  });

  it("capability(tree.selection) keeps a multiple selection from defaultValue", () => {
    const selects: string[] = [];
    mount(() => <Tree items={ITEMS} mode="multiple" defaultValue={["fe"]} onSelect={(id) => selects.push(id)} />);
    expect(row("fe").getAttribute("aria-selected")).toBe("true");
    row("be").click();
    expect(row("fe").getAttribute("aria-selected")).toBe("true");
    expect(row("be").getAttribute("aria-selected")).toBe("true");
    row("fe").click();
    expect(row("fe").getAttribute("aria-selected")).toBe("false");
    expect(selects).toEqual(["be", "fe"]);
  });

  it("capability(tree.onAction) reports an action without selecting in mode none", () => {
    const actions: unknown[][] = [];
    const selects: string[] = [];
    mount(() => (
      <Tree
        items={ITEMS}
        mode="none"
        onAction={(id, details) => actions.push([id, details])}
        onSelect={(id) => selects.push(id)}
      />
    ));
    row("fe").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(actions).toEqual([["fe", { event: undefined }]]);
    expect(selects).toEqual([]);
    expect(row("fe").getAttribute("aria-selected")).toBe("false");
  });

  it("capability(tree.paths) builds the tree from path strings", () => {
    mount(() => <Tree paths={["src/index.ts", "src/lib/a.ts", "README.md"]} defaultExpanded={["src"]} />);
    expect(row("src").getAttribute("aria-expanded")).toBe("true");
    expect(row("src/index.ts").textContent).toContain("index.ts");
    expect(row("src/lib").getAttribute("aria-level")).toBe("2");
    expect(row("README.md")).not.toBeNull();
  });

  it("capability(tree.controller) attaches expandAll, collapseAll, setValue and reveal", () => {
    const changes: string[][] = [];
    const controller = createTreeController();
    mount(() => <Tree items={ITEMS} controller={controller} onChange={(ids) => changes.push(ids)} />);
    controller.expandAll();
    expect(changes.at(-1)).toEqual(["fe", "be", "db"]);
    expect(row("pg")).not.toBeNull();
    controller.collapseAll();
    expect(row("pg")).toBeNull();
    controller.reveal("pg");
    expect(row("pg").getAttribute("tabindex")).toBe("0");
    controller.setValue("pg");
    expect(row("pg").getAttribute("aria-selected")).toBe("true");
  });
});
