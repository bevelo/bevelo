// FileInput capabilities React offers beyond the primitive: the imperative api
// and a composition the host places, with its own row markup.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h, nextTick, ref } from "vue";
import type { PrimitiveFileInputApi } from "@bevelo/core";
import { FileInput } from "../src/file-input";
import {
  FileInputInputInputPart,
  FileInputInputItemPart,
  FileInputInputItemRemovePart,
  FileInputInputListPart,
  FileInputInputTriggerPart,
  FileInputRootPart,
} from "../src/file-input-parts";

const file = (name: string): File => new File(["x"], name, { type: "text/plain" });

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("FileInput capabilities", () => {
  it("capability(file-input.controller) adds, removes, clears and opens through the exposed api", async () => {
    const onChange = vi.fn();
    const inputRef = ref<{ api: PrimitiveFileInputApi } | null>(null);
    const wrapper = mount(
      defineComponent({
        setup: () => () => h(FileInput, { ref: inputRef, multiple: true, onChange }),
      }),
      { attachTo: document.body },
    );
    const api = inputRef.value?.api as PrimitiveFileInputApi;
    api.add([file("a.txt"), file("b.txt")]);
    await nextTick();
    expect(onChange).toHaveBeenLastCalledWith(
      [expect.objectContaining({ name: "a.txt" }), expect.objectContaining({ name: "b.txt" })],
      expect.objectContaining({ reason: "imperative" }),
    );
    expect(wrapper.findAll("[data-part='input-item']")).toHaveLength(2);
    api.remove(0);
    await nextTick();
    expect(api.files().map((entry) => entry.name)).toEqual(["b.txt"]);
    api.clear();
    await nextTick();
    expect(api.files()).toEqual([]);

    const click = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    api.open();
    expect(click).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it("capability(file-input.parts) composes its own rows and removes the one whose button is clicked", async () => {
    const files = ref<File[]>([file("a.txt"), file("b.txt")]);
    const onChange = vi.fn((next: File[], _details: unknown) => {
      files.value = next;
    });
    const wrapper = mount(
      defineComponent({
        setup: () => () =>
          h(FileInputRootPart, { multiple: true, value: files.value, onChange }, () => [
            h(FileInputInputInputPart),
            h(FileInputInputTriggerPart, null, () => "Browse"),
            h(FileInputInputListPart, null, () =>
              files.value.map((entry, index) =>
                h(FileInputInputItemPart, { key: entry.name, index }, () => [
                  h("em", entry.name),
                  h(FileInputInputItemRemovePart, { index }, () => "Drop " + entry.name),
                ]),
              ),
            ),
          ]),
      }),
      { attachTo: document.body },
    );
    expect(wrapper.get("[data-part='input-trigger']").text()).toBe("Browse");
    expect(wrapper.findAll("[data-part='input-item'] em").map((node) => node.text())).toEqual(["a.txt", "b.txt"]);
    await wrapper.findAll("[data-part='input-item-remove']")[0]?.trigger("click");
    await nextTick();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]?.[0].map((entry: File) => entry.name)).toEqual(["b.txt"]);
    expect(onChange.mock.calls[0]?.[1]).toEqual(expect.objectContaining({ reason: "remove-press" }));
    expect(wrapper.findAll("[data-part='input-item'] em").map((node) => node.text())).toEqual(["b.txt"]);
    wrapper.unmount();
  });
});
