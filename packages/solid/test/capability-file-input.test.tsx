// FileInput capabilities React offers beyond the primitive: the controller and
// a composition the host places, with its own row markup.

import { createSignal, For } from "solid-js";
import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createFileInputController, FileInput } from "../src/file-input";
import {
  FileInputInputInputPart,
  FileInputInputItemPart,
  FileInputInputItemRemovePart,
  FileInputInputListPart,
  FileInputInputTriggerPart,
  FileInputRootPart,
} from "../src/file-input-parts";

let dispose: (() => void) | undefined;
const file = (name: string): File => new File(["x"], name, { type: "text/plain" });

function renderView(node: () => JSX.Element): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  vi.restoreAllMocks();
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

describe("FileInput capabilities", () => {
  it("capability(file-input.controller) adds, removes, clears and opens through the controller", () => {
    const onChange = vi.fn();
    const controller = createFileInputController();
    const root = renderView(() => <FileInput multiple onChange={onChange} controller={controller} />);
    controller.add([file("a.txt"), file("b.txt")]);
    expect(onChange).toHaveBeenLastCalledWith(
      [expect.objectContaining({ name: "a.txt" }), expect.objectContaining({ name: "b.txt" })],
      expect.objectContaining({ reason: "imperative" }),
    );
    expect(root.querySelectorAll("[data-part='input-item']")).toHaveLength(2);
    controller.remove(0);
    expect(controller.files().map((entry) => entry.name)).toEqual(["b.txt"]);
    controller.clear();
    expect(controller.files()).toEqual([]);

    const click = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    controller.open();
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("capability(file-input.parts) composes its own rows and removes the one whose button is clicked", () => {
    const [files, setFiles] = createSignal<File[]>([file("a.txt"), file("b.txt")]);
    const onChange = vi.fn((next: File[], _details: unknown) => setFiles(next));
    const root = renderView(() => (
      <FileInputRootPart multiple value={files()} onChange={onChange}>
        <FileInputInputInputPart />
        <FileInputInputTriggerPart>Browse</FileInputInputTriggerPart>
        <FileInputInputListPart>
          <For each={files()}>
            {(entry, index) => (
              <FileInputInputItemPart index={index()}>
                <em>{entry.name}</em>
                <FileInputInputItemRemovePart index={index()}>Drop</FileInputInputItemRemovePart>
              </FileInputInputItemPart>
            )}
          </For>
        </FileInputInputListPart>
      </FileInputRootPart>
    ));
    expect(root.querySelector("[data-part='input-trigger']")?.textContent).toBe("Browse");
    const names = (): Array<string | null> =>
      [...root.querySelectorAll("[data-part='input-item'] em")].map((node) => node.textContent);
    expect(names()).toEqual(["a.txt", "b.txt"]);
    root.querySelectorAll<HTMLElement>("[data-part='input-item-remove']")[0]?.click();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]?.[0].map((entry: File) => entry.name)).toEqual(["b.txt"]);
    expect(onChange.mock.calls[0]?.[1]).toEqual(expect.objectContaining({ reason: "remove-press" }));
    expect(names()).toEqual(["b.txt"]);
  });
});
