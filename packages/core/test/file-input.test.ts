import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  acceptsFile,
  fileInput,
  formatFileSize,
  rejectionFor,
} from "../src/components/file-input";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof fileInput>[0] = {}) {
  const instance = fileInput(options);
  document.body.append(instance.element);
  return instance;
}

type Instance = ReturnType<typeof fileInput>;

const inputOf = (instance: Instance): HTMLInputElement =>
  instance.element.querySelector("input") as HTMLInputElement;

const pickerOf = (instance: Instance): HTMLButtonElement =>
  instance.element.querySelector('button[data-action="choose"]') as HTMLButtonElement;

const zoneOf = (instance: Instance): HTMLElement | null =>
  instance.element.querySelector("[data-dropzone]");

const listOf = (instance: Instance): HTMLUListElement | null =>
  instance.element.querySelector("[data-file-list]");

function file(name: string, content = "abc", type = "text/plain"): File {
  return new File([content], name, { type });
}

function choose(instance: Instance, files: File[]): void {
  const input = inputOf(instance);
  Object.defineProperty(input, "files", { value: files, configurable: true });
  input.dispatchEvent(new Event("change", { bubbles: true }));
  settle();
}

function drop(instance: Instance, files: File[]): void {
  const zone = zoneOf(instance);
  if (!zone) {
    throw new Error("no drop zone");
  }
  const event = new Event("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: { files } });
  zone.dispatchEvent(event);
  settle();
}

describe("file-input", () => {
  it("renders a named group, a hidden native input and a picker button", () => {
    const instance = mount({ label: "Attachments" });
    const input = inputOf(instance);
    expect(instance.element.getAttribute("role")).toBe("group");
    expect(instance.element.getAttribute("aria-label")).toBe("Attachments");
    expect(input.getAttribute("type")).toBe("file");
    expect(input.hasAttribute("hidden")).toBe(true);
    expect(input.getAttribute("aria-hidden")).toBe("true");
    expect(input.getAttribute("tabindex")).toBe("-1");
    expect(pickerOf(instance).getAttribute("aria-label")).toBe("Choose file");
    expect(instance.element.getAttribute("data-state")).toBe("empty");
  });

  it("reflects multiple in both the native input and the button name", () => {
    const instance = mount({ multiple: true });
    expect(inputOf(instance).hasAttribute("multiple")).toBe(true);
    expect(pickerOf(instance).getAttribute("aria-label")).toBe("Choose files");
    expect(instance.element.getAttribute("data-multiple")).toBe("");
  });

  it("opens the native picker from the button", () => {
    const instance = mount();
    const input = inputOf(instance);
    const spy = vi.spyOn(input, "click");
    pickerOf(instance).click();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("lists a chosen file by name and size and reports it", () => {
    const onFilesChange = vi.fn();
    const instance = mount({ onFilesChange });
    choose(instance, [file("notes.txt")]);
    expect(onFilesChange).toHaveBeenCalledTimes(1);
    const reported = onFilesChange.mock.calls[0]?.[0] as File[];
    expect(reported.map((entry) => entry.name)).toEqual(["notes.txt"]);
    const list = listOf(instance);
    expect(list).not.toBeNull();
    expect(list?.textContent).toContain("notes.txt");
    expect(list?.querySelector("[data-file-size]")?.textContent).toBe("3 B");
    expect(instance.element.getAttribute("data-state")).toBe("filled");
    expect(instance.api.files().length).toBe(1);
  });

  it("validates accept by extension, exact type and wildcard", () => {
    const onReject = vi.fn();
    const instance = mount({ accept: ".png,image/*,application/pdf", multiple: true, onReject });
    choose(instance, [
      file("avatar.png", "x", ""),
      file("photo.jpg", "x", "image/jpeg"),
      file("sheet.xlsx", "x", "application/vnd.ms-excel"),
      file("doc.pdf", "x", "application/pdf"),
    ]);
    expect(instance.api.files().map((entry) => entry.name)).toEqual(["avatar.png", "photo.jpg", "doc.pdf"]);
    expect(onReject).toHaveBeenCalledTimes(1);
    expect(onReject.mock.calls[0]?.[0].name).toBe("sheet.xlsx");
    expect(onReject.mock.calls[0]?.[1]).toBe("type");
  });

  it("rejects a file over maxSize and reports the size reason", () => {
    const onReject = vi.fn();
    const instance = mount({ maxSize: 8, onReject });
    const big = new File([new Uint8Array(9)], "big.bin", { type: "application/octet-stream" });
    choose(instance, [big]);
    expect(onReject).toHaveBeenCalledWith(big, "size");
    expect(listOf(instance)).toBeNull();
    expect(instance.api.files()).toEqual([]);
  });

  it("accepts a file exactly at maxSize", () => {
    const onReject = vi.fn();
    const instance = mount({ maxSize: 8, onReject });
    choose(instance, [new File([new Uint8Array(8)], "edge.bin")]);
    expect(onReject).not.toHaveBeenCalled();
    expect(instance.api.files().map((entry) => entry.name)).toEqual(["edge.bin"]);
  });

  it("keeps only the newest file when not multiple and accumulates when it is", () => {
    const single = mount();
    choose(single, [file("one.txt")]);
    choose(single, [file("two.txt")]);
    expect(single.api.files().map((entry) => entry.name)).toEqual(["two.txt"]);

    const multi = mount({ multiple: true });
    choose(multi, [file("one.txt")]);
    choose(multi, [file("two.txt")]);
    expect(multi.api.files().map((entry) => entry.name)).toEqual(["one.txt", "two.txt"]);
    expect(listOf(multi)?.querySelectorAll("li").length).toBe(2);
  });

  it("removes one file from the list and reports the rest", () => {
    const onFilesChange = vi.fn();
    const instance = mount({ multiple: true, onFilesChange });
    choose(instance, [file("one.txt"), file("two.txt")]);
    const remove = instance.element.querySelector(
      'button[aria-label="Remove one.txt"]',
    ) as HTMLButtonElement;
    expect(remove).not.toBeNull();
    remove.click();
    settle();
    expect(instance.api.files().map((entry) => entry.name)).toEqual(["two.txt"]);
    expect(onFilesChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ name: "two.txt" }),
    ]);
  });

  it("empties and hides the list when its last file is removed", () => {
    const instance = mount();
    choose(instance, [file("only.txt")]);
    (instance.element.querySelector('button[aria-label="Remove only.txt"]') as HTMLButtonElement).click();
    settle();
    expect(listOf(instance)).toBeNull();
    expect(instance.element.getAttribute("data-state")).toBe("empty");
    expect(instance.element.getAttribute("data-file-count")).toBe("0");
  });

  it("renders a drop zone only when asked", () => {
    const plain = mount();
    expect(zoneOf(plain)).toBeNull();
    const withZone = mount({ dropzone: true });
    expect(zoneOf(withZone)).not.toBeNull();
    expect(zoneOf(withZone)?.textContent).toContain("Drop files here");
    expect(withZone.element.getAttribute("data-dropzone")).toBe("");
  });

  it("accepts dropped files through the same validation", () => {
    const onFilesChange = vi.fn();
    const onReject = vi.fn();
    const instance = mount({ dropzone: true, accept: "image/*", onFilesChange, onReject });
    drop(instance, [file("a.png", "x", "image/png"), file("b.txt", "x", "text/plain")]);
    expect(instance.api.files().map((entry) => entry.name)).toEqual(["a.png"]);
    expect(onFilesChange).toHaveBeenCalledTimes(1);
    expect(onReject).toHaveBeenCalledWith(expect.objectContaining({ name: "b.txt" }), "type");
  });

  it("marks itself dragging during dragover and clears on dragleave and drop", () => {
    const instance = mount({ dropzone: true });
    const zone = zoneOf(instance) as HTMLElement;
    zone.dispatchEvent(new Event("dragenter", { bubbles: true, cancelable: true }));
    settle();
    expect(instance.element.getAttribute("data-dragover")).toBe("");
    expect(zone.getAttribute("data-state")).toBe("dragover");
    zone.dispatchEvent(new Event("dragleave", { bubbles: true }));
    settle();
    expect(instance.element.hasAttribute("data-dragover")).toBe(false);
    zone.dispatchEvent(new Event("dragover", { bubbles: true, cancelable: true }));
    settle();
    expect(instance.element.getAttribute("data-dragover")).toBe("");
    drop(instance, [file("a.txt")]);
    expect(instance.element.hasAttribute("data-dragover")).toBe(false);
  });

  it("prevents the browser default on drop and dragover", () => {
    const instance = mount({ dropzone: true });
    const zone = zoneOf(instance) as HTMLElement;
    const over = new Event("dragover", { bubbles: true, cancelable: true });
    zone.dispatchEvent(over);
    expect(over.defaultPrevented).toBe(true);
    const dropped = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(dropped, "dataTransfer", { value: { files: [] } });
    zone.dispatchEvent(dropped);
    expect(dropped.defaultPrevented).toBe(true);
  });

  it("refuses every interaction while disabled", () => {
    const onFilesChange = vi.fn();
    const onReject = vi.fn();
    const instance = mount({ disabled: true, dropzone: true, onFilesChange, onReject });
    expect(inputOf(instance).disabled).toBe(true);
    expect(pickerOf(instance).disabled).toBe(true);
    expect(instance.element.getAttribute("data-disabled")).toBe("");
    const clickSpy = vi.spyOn(inputOf(instance), "click");
    pickerOf(instance).click();
    choose(instance, [file("x.txt")]);
    drop(instance, [file("y.txt")]);
    instance.api.clear();
    expect(clickSpy).not.toHaveBeenCalled();
    expect(onFilesChange).not.toHaveBeenCalled();
    expect(onReject).not.toHaveBeenCalled();
    expect(instance.api.files()).toEqual([]);
  });

  it("survives host callbacks that throw", () => {
    const onFilesChange = vi.fn(() => {
      throw new Error("host bug");
    });
    const onReject = vi.fn(() => {
      throw new Error("host bug");
    });
    const instance = mount({ accept: "image/*", onFilesChange, onReject });
    expect(() => choose(instance, [file("a.txt")])).not.toThrow();
    expect(onReject).toHaveBeenCalledTimes(1);
    expect(() => choose(instance, [file("b.png", "x", "image/png")])).not.toThrow();
    expect(onFilesChange).toHaveBeenCalledTimes(1);
    expect(instance.api.files().map((entry) => entry.name)).toEqual(["b.png"]);
  });

  it("clears and opens through its api", () => {
    const instance = mount({ multiple: true, maxSize: 100 });
    choose(instance, [file("one.txt"), file("two.txt")]);
    expect(instance.api.files().length).toBe(2);
    const spy = vi.spyOn(inputOf(instance), "click");
    instance.api.open();
    expect(spy).toHaveBeenCalledTimes(1);
    instance.api.clear();
    settle();
    expect(instance.api.files()).toEqual([]);
    expect(listOf(instance)).toBeNull();
  });

  it("re-renders accept, label and disabled when props change", () => {
    const instance = mount();
    instance.update({ accept: "image/*", label: "Photos", disabled: true });
    settle();
    expect(inputOf(instance).getAttribute("accept")).toBe("image/*");
    expect(instance.element.getAttribute("aria-label")).toBe("Photos");
    expect(inputOf(instance).disabled).toBe(true);
    expect(pickerOf(instance).disabled).toBe(true);
  });

  it("stays inert after dispose", () => {
    const instance = mount({ label: "Before" });
    choose(instance, [file("kept.txt")]);
    instance.dispose();
    instance.update({ label: "After", dropzone: true, disabled: true });
    settle();
    expect(instance.element.getAttribute("aria-label")).toBe("Before");
    expect(zoneOf(instance)).toBeNull();
    expect(listOf(instance)?.textContent).toContain("kept.txt");
  });

  it("keeps its pure helpers honest", () => {
    expect(acceptsFile(file("a.png", "x", "image/png"), "image/*")).toBe(true);
    expect(acceptsFile(file("a.png", "x", ""), ".png")).toBe(true);
    expect(acceptsFile(file("a.PNG", "x", ""), ".png")).toBe(true);
    expect(acceptsFile(file("a.pdf", "x", "application/pdf"), "application/pdf")).toBe(true);
    expect(acceptsFile(file("a.txt", "x", "text/plain"), "image/*")).toBe(false);
    expect(acceptsFile(file("a.txt", "x", "text/plain"), "")).toBe(true);
    expect(rejectionFor(file("a.txt"), { accept: "", maxSize: 0 })).toBeUndefined();
    expect(rejectionFor(file("a.txt"), { accept: "image/*", maxSize: 0 })).toBe("type");
    expect(formatFileSize(0)).toBe("0 B");
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(1536)).toBe("1.5 KB");
    expect(formatFileSize(2048)).toBe("2 KB");
    expect(formatFileSize(1024 * 1024 * 3)).toBe("3 MB");
  });
});
