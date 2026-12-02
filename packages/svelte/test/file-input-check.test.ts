// The file input's picker, validation, dropzone, list, and form attributes in svelte.
import { flushSync, mount, unmount } from "svelte";
import type { Component } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import FileInput from "../src/file-input.svelte";
import BindHarness from "./form-bind-harness.svelte";

const apps: Array<Record<string, never>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});
function mountFileInput(
  props: Record<string, unknown>,
  component: Component<never> = FileInput as Component<never>,
): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(component, { target, props: props as never }) as never);
  flushSync();
  return target;
}
const nativeOf = (root: ParentNode): HTMLInputElement => root.querySelector("[data-part='input-input']") as HTMLInputElement;
const choose = (input: HTMLInputElement, files: File[]): void => {
  Object.defineProperty(input, "files", { value: files, configurable: true });
  input.dispatchEvent(new Event("change", { bubbles: true }));
  flushSync();
};
const file = (name: string, size = 10, type = "text/plain"): File => new File([new Uint8Array(size)], name, { type });
const click = (element: Element): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flushSync();
};

describe("svelte file input", () => {
  it("renders the hidden picker input, trigger, and empty root", () => {
    const view = mountFileInput({ label: "Attachments", accept: "image/*", name: "files", required: true, capture: "environment" });
    const input = nativeOf(view);
    expect(input.type).toBe("file");
    expect(input.hidden).toBe(true);
    expect(input.getAttribute("accept")).toBe("image/*");
    expect(input.name).toBe("files");
    expect(input.required).toBe(true);
    expect(input.getAttribute("capture")).toBe("environment");
    expect(view.querySelector("[data-part='input-trigger']")?.textContent).toBe("Choose file");
    expect((view.firstElementChild as HTMLElement).getAttribute("data-state")).toBe("empty");
  });

  it("adds picked files, renders their rows, and removes one", () => {
    const onChange = vi.fn();
    const view = mountFileInput({ multiple: true, onChange });
    choose(nativeOf(view), [file("a.txt", 12), file("b.txt", 2048)]);
    expect(onChange).toHaveBeenCalled();
    expect(view.querySelectorAll("[data-part='input-item']")).toHaveLength(2);
    expect(view.querySelector("[data-file-name]")?.textContent).toBe("a.txt");
    expect(view.querySelectorAll("[data-file-size]")[1]?.textContent).toBe("2 KB");
    click(view.querySelector("[data-part='input-item-remove']")!);
    expect(view.querySelectorAll("[data-part='input-item']")).toHaveLength(1);
    expect(view.querySelector("[data-file-name]")?.textContent).toBe("b.txt");
  });

  it("renders the dropzone only when enabled and tracks drag state", () => {
    const plain = mountFileInput({});
    expect(plain.querySelector("[data-part='input-dropzone']")).toBeNull();
    const view = mountFileInput({ dropzone: true });
    const zone = view.querySelector("[data-part='input-dropzone']") as HTMLElement;
    expect(zone).not.toBeNull();
    zone.dispatchEvent(new Event("dragenter", { bubbles: true, cancelable: true }));
    flushSync();
    expect(zone.getAttribute("data-state")).toBe("dragover");
    zone.dispatchEvent(new Event("dragleave", { bubbles: true }));
    flushSync();
    expect(zone.getAttribute("data-state")).toBe("idle");
  });

  it("reports rejected files without adding them", () => {
    const onReject = vi.fn();
    const view = mountFileInput({ accept: "image/*", maxSize: 5, onReject });
    choose(nativeOf(view), [file("big.txt", 20), file("ok.png", 4, "image/png")]);
    expect(onReject).toHaveBeenCalledTimes(1);
    expect(view.querySelectorAll("[data-part='input-item']")).toHaveLength(1);
    expect(view.querySelector("[data-file-name]")?.textContent).toBe("ok.png");
  });

  it("uses defaultValue and forwards form attributes", () => {
    const initial = file("initial.txt", 8);
    const view = mountFileInput({ defaultValue: [initial], form: "upload-form", multiple: true });
    expect(view.querySelector("[data-file-name]")?.textContent).toBe("initial.txt");
    expect(nativeOf(view).getAttribute("form")).toBe("upload-form");
    expect(nativeOf(view).multiple).toBe(true);
  });

  it("keeps a controlled file list", () => {
    const controlled = file("controlled.txt", 8);
    const onChange = vi.fn();
    const view = mountFileInput(
      { kind: "file-input", initial: [controlled], refuse: true, props: { multiple: true, onChange } },
      BindHarness,
    );
    choose(nativeOf(view), [file("new.txt", 8)]);
    expect(onChange).toHaveBeenCalled();
    expect(view.querySelector("[data-file-name]")?.textContent).toBe("controlled.txt");
  });
});
