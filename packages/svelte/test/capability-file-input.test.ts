// FileInput capabilities React offers beyond the primitive: the imperative api
// and custom row and part content through snippets.

import { createRawSnippet, flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { PrimitiveFileInputApi } from "@bevelo/core";
import FileInput from "../src/file-input.svelte";

const apps: Array<Record<string, unknown>> = [];
const file = (name: string): File => new File(["x"], name, { type: "text/plain" });

function mountInput(props: Record<string, unknown>): { target: HTMLDivElement; instance: Record<string, unknown> } {
  const target = document.createElement("div");
  document.body.append(target);
  const instance = mount(FileInput as never, { target, props }) as Record<string, unknown>;
  apps.push(instance);
  flushSync();
  return { target, instance };
}

afterEach(async () => {
  vi.restoreAllMocks();
  for (const app of apps.splice(0)) await unmount(app as never);
  document.body.innerHTML = "";
});

describe("FileInput capabilities", () => {
  it("capability(file-input.controller) adds, removes, clears and opens through api()", () => {
    const onChange = vi.fn();
    const { target, instance } = mountInput({ multiple: true, onChange });
    const api = (instance["api"] as () => PrimitiveFileInputApi)();
    api.add([file("a.txt"), file("b.txt")]);
    flushSync();
    expect(onChange).toHaveBeenLastCalledWith(
      [expect.objectContaining({ name: "a.txt" }), expect.objectContaining({ name: "b.txt" })],
      expect.objectContaining({ reason: "imperative" }),
    );
    expect(target.querySelectorAll("[data-part='input-item']")).toHaveLength(2);
    api.remove(0);
    flushSync();
    expect(api.files().map((entry) => entry.name)).toEqual(["b.txt"]);
    api.clear();
    flushSync();
    expect(api.files()).toEqual([]);

    const click = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    api.open();
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("capability(file-input.parts) renders each row through the item snippet and removes the clicked row", () => {
    const onChange = vi.fn();
    const item = createRawSnippet((row: () => { file: File; index: number }) => ({
      render: () => `<em>${String(row().index)}:${row().file.name}</em>`,
    }));
    const removeLabel = createRawSnippet(() => ({ render: () => `<span class="x">Drop</span>` }));
    const { target } = mountInput({
      multiple: true,
      defaultValue: [file("a.txt"), file("b.txt")],
      onChange,
      item,
      removeLabel,
      chooseFilesLabel: "Browse",
    });
    expect(target.querySelector("[data-part='input-trigger']")?.textContent).toBe("Browse");
    expect([...target.querySelectorAll("[data-part='input-item'] em")].map((node) => node.textContent)).toEqual([
      "0:a.txt",
      "1:b.txt",
    ]);
    const remove = target.querySelectorAll<HTMLElement>("[data-part='input-item-remove']")[0];
    expect(remove?.querySelector(".x")?.textContent).toBe("Drop");
    remove?.click();
    flushSync();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]?.[0].map((entry: File) => entry.name)).toEqual(["b.txt"]);
    expect(onChange.mock.calls[0]?.[1]).toEqual(expect.objectContaining({ reason: "remove-press" }));
    expect([...target.querySelectorAll("[data-part='input-item'] em")].map((node) => node.textContent)).toEqual([
      "0:b.txt",
    ]);
  });
});
