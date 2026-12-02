// <bevelo-tree> against what the React wrapper offers: checkboxes, async
// children, selection modes, actions, paths and the api.

import { afterEach, describe, expect, it } from "vite-plus/test";
import type { TreeItem } from "@bevelo/core";
import { UiTreeElement } from "../src/elements/tree";
import type { TreeApi, TreeLoadChildren } from "../src/elements/tree";

void UiTreeElement;

afterEach(() => {
  document.body.innerHTML = "";
});

const ITEMS: TreeItem[] = [
  { id: "fe", label: "Frontend", children: [{ id: "react", label: "React" }, { id: "vue", label: "Vue" }] },
  { id: "be", label: "Backend", children: [{ id: "db", label: "Databases", children: [{ id: "pg", label: "Postgres" }] }] },
];

type TreeElement = HTMLElement & { items?: readonly TreeItem[]; loadChildren?: TreeLoadChildren; api: TreeApi };

function mount(attrs: Record<string, string>, items?: readonly TreeItem[]): TreeElement {
  const element = document.createElement("bevelo-tree") as unknown as TreeElement;
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value);
  if (items !== undefined) element.items = items;
  document.body.append(element);
  return element;
}

const row = (id: string): HTMLElement => document.body.querySelector<HTMLElement>(`[data-id='${id}']`)!;
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe("<bevelo-tree> capabilities", () => {
  it("capability(tree.checked) renders a checkbox per row and reports the checked ids", () => {
    const element = mount({ checkboxes: "", "default-checked": "react", "default-expanded": "fe" }, ITEMS);
    const reports: unknown[] = [];
    element.addEventListener("bevelo-checked-change", (event) => reports.push((event as CustomEvent).detail));
    const box = (id: string) => row(id).querySelector<HTMLInputElement>("[data-part='checkbox']")!;
    expect(box("react").checked).toBe(true);
    expect(box("react").hasAttribute("data-checked")).toBe(true);
    box("vue").click();
    expect(reports).toEqual([["react", "vue"]]);
    expect(box("vue").checked).toBe(true);
    expect(box("vue").hasAttribute("data-checked")).toBe(true);
    expect(row("vue").getAttribute("aria-selected")).toBe("false");
  });

  it("capability(tree.loadChildren) loads a branch on open and exposes loading and failed state", async () => {
    const pending = new Map<string, { resolve: () => void; reject: (error: Error) => void }>();
    const calls: string[] = [];
    const element = mount({}, [
      { id: "users", label: "users", branch: true },
      { id: "archive", label: "archive", branch: true },
    ]);
    element.loadChildren = (id, details) => {
      calls.push(id);
      expect(details.signal).toBeInstanceOf(AbortSignal);
      return new Promise<void>((resolve, reject) => {
        pending.set(id, {
          resolve: () => {
            element.items = [
              { id: "users", label: "users", branch: true, children: [{ id: "u1", label: "user_1" }] },
              { id: "archive", label: "archive", branch: true },
            ];
            resolve();
          },
          reject,
        });
      });
    };
    expect(row("users").getAttribute("aria-expanded")).toBe("false");
    row("users").click();
    expect(calls).toEqual(["users"]);
    expect(row("users").getAttribute("aria-busy")).toBe("true");
    expect(row("users").querySelector("[data-part='indicator']")!.hasAttribute("data-loading")).toBe(true);
    pending.get("users")!.resolve();
    await settle();
    expect(row("users").hasAttribute("aria-busy")).toBe(false);
    expect(row("u1").getAttribute("aria-level")).toBe("2");
    row("archive").click();
    pending.get("archive")!.reject(new Error("network"));
    await settle();
    const indicator = row("archive").querySelector("[data-part='indicator']")!;
    expect(indicator.hasAttribute("data-failed")).toBe(true);
    expect(indicator.hasAttribute("data-loading")).toBe(false);
  });

  it("capability(tree.selection) keeps a multiple selection from default-value", () => {
    const element = mount({ mode: "multiple", "default-value": "fe" }, ITEMS);
    const selects: unknown[] = [];
    element.addEventListener("bevelo-select", (event) => selects.push((event as CustomEvent).detail));
    expect(row("fe").getAttribute("aria-selected")).toBe("true");
    row("be").click();
    expect(row("fe").getAttribute("aria-selected")).toBe("true");
    expect(row("be").getAttribute("aria-selected")).toBe("true");
    row("fe").click();
    expect(row("fe").getAttribute("aria-selected")).toBe("false");
    expect(selects).toEqual(["be", "fe"]);
  });

  it("capability(tree.onAction) reports an action without selecting in mode none", () => {
    const element = mount({ mode: "none" }, ITEMS);
    const actions: unknown[] = [];
    const selects: unknown[] = [];
    element.addEventListener("bevelo-action", (event) => actions.push((event as CustomEvent).detail));
    element.addEventListener("bevelo-select", (event) => selects.push((event as CustomEvent).detail));
    row("fe").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(actions).toEqual([["fe", { event: undefined }]]);
    expect(selects).toEqual([]);
    expect(row("fe").getAttribute("aria-selected")).toBe("false");
  });

  it("capability(tree.paths) builds the tree from path strings", () => {
    mount({ paths: "src/index.ts, src/lib/a.ts, README.md", "default-expanded": "src" });
    expect(row("src").getAttribute("aria-expanded")).toBe("true");
    expect(row("src/index.ts").textContent).toContain("index.ts");
    expect(row("src/lib").getAttribute("aria-level")).toBe("2");
    expect(row("README.md")).not.toBeNull();
  });

  it("capability(tree.controller) extends api with expandAll, collapseAll, setValue and reveal", () => {
    const element = mount({}, ITEMS);
    const changes: unknown[] = [];
    element.addEventListener("bevelo-change", (event) => changes.push((event as CustomEvent).detail));
    element.api.expandAll();
    expect(changes.at(-1)).toEqual(["fe", "be", "db"]);
    expect(row("pg")).not.toBeNull();
    element.api.collapseAll();
    expect(row("pg")).toBeNull();
    element.api.reveal("pg");
    expect(row("pg").getAttribute("tabindex")).toBe("0");
    element.api.setValue("pg");
    expect(row("pg").getAttribute("aria-selected")).toBe("true");
    expect(element.api.visibleIds()).toContain("pg");
  });
});
