// Tree on Vue against what the React wrapper offers: checkboxes, async
// children, selection modes, actions, paths and the imperative api.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { h, nextTick, ref } from "vue";
import type { TreeItem } from "@bevelo/core";
import { Tree } from "../src/tree";
import type { TreeApi } from "../src/tree";

afterEach(() => {
  document.body.innerHTML = "";
});

const ITEMS: TreeItem[] = [
  { id: "fe", label: "Frontend", children: [{ id: "react", label: "React" }, { id: "vue", label: "Vue" }] },
  { id: "be", label: "Backend", children: [{ id: "db", label: "Databases", children: [{ id: "pg", label: "Postgres" }] }] },
];

const row = (id: string): HTMLElement => document.body.querySelector<HTMLElement>(`[data-id='${id}']`)!;
const flush = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
  await nextTick();
};

describe("Tree capabilities on Vue", () => {
  it("capability(tree.checked) renders a checkbox per row and reports the checked ids", async () => {
    const reports: string[][] = [];
    const wrapper = mount(Tree, {
      props: {
        items: ITEMS,
        checkboxes: true,
        defaultChecked: ["react"],
        defaultExpanded: ["fe"],
        onCheckedChange: (ids: string[]) => reports.push(ids),
      },
      attachTo: document.body,
    });
    const box = (id: string) => row(id).querySelector<HTMLInputElement>("[data-part='checkbox']")!;
    expect(box("react").checked).toBe(true);
    expect(box("react").hasAttribute("data-checked")).toBe(true);
    box("vue").click();
    await nextTick();
    expect(reports).toEqual([["react", "vue"]]);
    expect(box("vue").checked).toBe(true);
    expect(row("vue").getAttribute("aria-selected")).toBe("false");
    wrapper.unmount();
  });

  it("capability(tree.loadChildren) loads a branch on open and exposes loading and failed state", async () => {
    let finish: (() => void) | undefined;
    let fail: ((reason: Error) => void) | undefined;
    const calls: string[] = [];
    const loaded = ref<TreeItem[]>([]);
    const wrapper = mount({
      setup: () => () =>
        h(
          Tree,
          {
            items: [{ id: "users", label: "users", branch: true, children: loaded.value }, { id: "archive", label: "archive", branch: true }],
            loadChildren: (id: string, details: { signal: AbortSignal }) => {
              calls.push(id);
              expect(details.signal).toBeInstanceOf(AbortSignal);
              return new Promise<void>((resolve, reject) => {
                if (id === "users") finish = () => { loaded.value = [{ id: "u1", label: "user_1" }]; resolve(); };
                else fail = reject;
              });
            },
          },
          { indicator: (scope: { loading: boolean; failed: boolean }) => (scope.loading ? "…" : scope.failed ? "!" : ">") },
        ),
    }, { attachTo: document.body });
    expect(row("users").getAttribute("aria-expanded")).toBe("false");
    row("users").click();
    await nextTick();
    expect(calls).toEqual(["users"]);
    expect(row("users").getAttribute("aria-busy")).toBe("true");
    expect(row("users").querySelector("[data-part='indicator']")!.textContent).toBe("…");
    finish?.();
    await flush();
    expect(row("users").hasAttribute("aria-busy")).toBe(false);
    expect(row("u1").getAttribute("aria-level")).toBe("2");
    row("archive").click();
    await nextTick();
    fail?.(new Error("network"));
    await flush();
    const indicator = row("archive").querySelector("[data-part='indicator']")!;
    expect(indicator.textContent).toBe("!");
    expect(indicator.hasAttribute("data-failed")).toBe(true);
    wrapper.unmount();
  });

  it("capability(tree.selection) keeps a multiple selection from defaultValue", async () => {
    const selects: string[] = [];
    const models: unknown[] = [];
    const wrapper = mount(Tree, {
      props: {
        items: ITEMS,
        mode: "multiple",
        defaultValue: ["fe"],
        onSelect: (id: string) => selects.push(id),
        "onUpdate:selected": (value: string | string[]) => models.push(value),
      },
      attachTo: document.body,
    });
    expect(row("fe").getAttribute("aria-selected")).toBe("true");
    row("be").click();
    await nextTick();
    expect(row("fe").getAttribute("aria-selected")).toBe("true");
    expect(row("be").getAttribute("aria-selected")).toBe("true");
    row("fe").click();
    await nextTick();
    expect(row("fe").getAttribute("aria-selected")).toBe("false");
    expect(selects).toEqual(["be", "fe"]);
    expect(models).toEqual([["fe", "be"], ["be"]]);
    wrapper.unmount();
  });

  it("capability(tree.onAction) reports an action without selecting in mode none", async () => {
    const actions: unknown[][] = [];
    const selects: string[] = [];
    const wrapper = mount(Tree, {
      props: {
        items: ITEMS,
        mode: "none",
        onAction: (id: string, details: unknown) => actions.push([id, details]),
        onSelect: (id: string) => selects.push(id),
      },
      attachTo: document.body,
    });
    row("fe").focus();
    row("fe").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await nextTick();
    expect(actions).toEqual([["fe", { event: undefined }]]);
    expect(selects).toEqual([]);
    expect(row("fe").getAttribute("aria-selected")).toBe("false");
    wrapper.unmount();
  });

  it("capability(tree.paths) builds the tree from path strings", () => {
    const wrapper = mount(Tree, {
      props: { paths: ["src/index.ts", "src/lib/a.ts", "README.md"], defaultExpanded: ["src"] },
      attachTo: document.body,
    });
    expect(row("src").getAttribute("aria-expanded")).toBe("true");
    expect(row("src/index.ts").textContent).toContain("index.ts");
    expect(row("src/lib").getAttribute("aria-level")).toBe("2");
    expect(row("README.md")).not.toBeNull();
    wrapper.unmount();
  });

  it("capability(tree.controller) exposes expandAll, collapseAll, setValue and reveal", async () => {
    const changes: string[][] = [];
    const wrapper = mount(Tree, {
      props: { items: ITEMS, onChange: (ids: string[]) => changes.push(ids) },
      attachTo: document.body,
    });
    const api = (wrapper.vm as unknown as { api: TreeApi }).api;
    api.expandAll();
    await nextTick();
    expect(changes.at(-1)).toEqual(["fe", "be", "db"]);
    expect(row("pg")).not.toBeNull();
    api.collapseAll();
    await nextTick();
    expect(row("pg")).toBeNull();
    api.reveal("pg");
    await nextTick();
    expect(row("pg").getAttribute("tabindex")).toBe("0");
    api.setValue("pg");
    await nextTick();
    expect(row("pg").getAttribute("aria-selected")).toBe("true");
    expect(api.visibleIds()).toContain("pg");
    wrapper.unmount();
  });
});
