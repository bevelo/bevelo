// Composition proof: a host-rendered upload control with no primitive. The
// behavior owns validation, change/cancel policy, picker/drop/paste wiring and
// carrier synchronization; the host owns the visible list and removal markup.

import { createFileInput } from "@ui-kit/core";
import type { FileInputBinding, FileInputChangeDetails, FileInputOptions, FileInputRejection } from "@ui-kit/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

function file(name: string, type = "text/plain", size = 4): File {
  return new File([new Uint8Array(size)], name, { type });
}

function setInputFiles(input: HTMLInputElement, files: readonly File[]): void {
  const list: Record<number, File> & { length: number; item: (index: number) => File | null } = {
    length: files.length,
    item: (index) => files[index] ?? null,
  };
  files.forEach((entry, index) => {
    list[index] = entry;
  });
  Object.defineProperty(input, "files", { value: list, configurable: true });
}

function eventWithData(type: string, key: "dataTransfer" | "clipboardData", files: readonly File[]): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const list: Record<number, File> & { length: number; item: (index: number) => File | null } = {
    length: files.length,
    item: (index) => files[index] ?? null,
  };
  files.forEach((entry, index) => {
    list[index] = entry;
  });
  Object.defineProperty(event, key, { value: { files: list } });
  return event;
}

function renderFileInput(options: FileInputOptions = {}): {
  readonly form: HTMLFormElement;
  readonly input: HTMLInputElement;
  readonly trigger: HTMLButtonElement;
  readonly zone: HTMLElement;
  readonly behavior: FileInputBinding;
  readonly changes: { files: readonly File[]; details: FileInputChangeDetails }[];
  readonly rejected: (readonly FileInputRejection[])[];
} {
  const form = document.createElement("form");
  const input = document.createElement("input");
  const trigger = document.createElement("button");
  const zone = document.createElement("div");
  form.append(input, trigger, zone);
  document.body.append(form);
  const changes: { files: readonly File[]; details: FileInputChangeDetails }[] = [];
  const rejected: (readonly FileInputRejection[])[] = [];
  const behavior = createFileInput({
    ...options,
    onChange: (files, details) => {
      changes.push({ files, details });
      options.onChange?.(files, details);
    },
    onReject: (batch) => {
      rejected.push(batch);
      options.onReject?.(batch);
    },
  });
  behavior.bindInput(input);
  behavior.bindTrigger(trigger);
  behavior.bindDropzone(zone);
  return { form, input, trigger, zone, behavior, changes, rejected };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("file-input composition", () => {
  it("writes native picker attributes without owning the visible list markup", () => {
    const { input, trigger, behavior } = renderFileInput({
      accept: ".txt,text/plain",
      multiple: true,
      name: "attachments",
      required: true,
    });

    expect(input.type).toBe("file");
    expect(input.getAttribute("accept")).toBe(".txt,text/plain");
    expect(input.hasAttribute("multiple")).toBe(true);
    expect(input.name).toBe("attachments");
    expect(input.required).toBe(true);
    expect(trigger.type).toBe("button");
    expect(behavior.files()).toEqual([]);
  });

  it("picker, drop and paste share one validation path", () => {
    const { input, zone, behavior, rejected } = renderFileInput({ accept: ".txt", multiple: true });
    const text = file("a.txt");
    const image = file("b.png", "image/png");

    setInputFiles(input, [text, image]);
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(behavior.files()).toEqual([text]);
    expect(rejected).toHaveLength(1);

    const dropped = file("drop.txt");
    zone.dispatchEvent(eventWithData("drop", "dataTransfer", [dropped]));
    expect(behavior.files()).toEqual([text, dropped]);

    const pasted = file("paste.txt");
    zone.dispatchEvent(eventWithData("paste", "clipboardData", [pasted]));
    expect(behavior.files()).toEqual([text, dropped, pasted]);
  });

  it("maxFiles counts files already held, not only the arriving batch", () => {
    const initial = file("initial.txt");
    const { input, behavior, rejected } = renderFileInput({
      defaultValue: [initial],
      multiple: true,
      maxFiles: 2,
    });
    const one = file("one.txt");
    const two = file("two.txt");

    setInputFiles(input, [one, two]);
    input.dispatchEvent(new Event("change", { bubbles: true }));

    expect(behavior.files()).toEqual([initial, one]);
    const batch = rejected[0] ?? [];
    expect(batch.map((entry) => [entry.file.name, entry.reasons])).toEqual([["two.txt", ["too-many-files"]]]);
  });

  it("single mode replaces the held file and reports the replacement as removed", () => {
    const first = file("first.txt");
    const second = file("second.txt");
    const { input, behavior, changes } = renderFileInput({ defaultValue: [first] });

    setInputFiles(input, [second]);
    input.dispatchEvent(new Event("change", { bubbles: true }));

    expect(behavior.files()).toEqual([second]);
    expect(changes[0]?.details.reason).toBe("picker");
    expect(changes[0]?.details.added).toEqual([second]);
    expect(changes[0]?.details.removed).toEqual([first]);
  });

  it("controlled value is reported but not written by the behavior", () => {
    let controlled: readonly File[] = [];
    const chosen = file("chosen.txt");
    const { input, behavior } = renderFileInput({ value: () => controlled });

    setInputFiles(input, [chosen]);
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(behavior.files()).toEqual([]);

    controlled = [chosen];
    behavior.refresh();
    expect(behavior.files()).toEqual([chosen]);
  });

  it("details.cancel refuses the uncontrolled write", () => {
    const chosen = file("chosen.txt");
    const { input, behavior } = renderFileInput({
      onChange: (_files, details) => details.cancel(),
    });

    setInputFiles(input, [chosen]);
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(behavior.files()).toEqual([]);
  });

  it("remove and clear report the files that left", () => {
    const one = file("one.txt");
    const two = file("two.txt");
    const { behavior, changes } = renderFileInput({ defaultValue: [one, two], multiple: true });

    expect(behavior.remove(0, "remove-press")).toBe(true);
    expect(behavior.files()).toEqual([two]);
    expect(changes[0]?.details.removed).toEqual([one]);

    expect(behavior.clear()).toBe(true);
    expect(behavior.files()).toEqual([]);
    expect(changes[1]?.details.removed).toEqual([two]);
  });

  it("dragging state is written on the host dropzone and drop clears it", () => {
    const dropped = file("drop.txt");
    const { zone, behavior } = renderFileInput();

    zone.dispatchEvent(new Event("dragover", { bubbles: true, cancelable: true }));
    expect(behavior.dragging()).toBe(true);
    expect(zone.getAttribute("data-state")).toBe("dragover");

    zone.dispatchEvent(eventWithData("drop", "dataTransfer", [dropped]));
    expect(behavior.dragging()).toBe(false);
    expect(zone.getAttribute("data-state")).toBe("idle");
    expect(behavior.files()).toEqual([dropped]);
  });

  it("one dragging answer is written to every bound dropzone", () => {
    const { zone, behavior } = renderFileInput();
    const second = document.createElement("div");
    document.body.append(second);
    behavior.bindDropzone(second);

    zone.dispatchEvent(new Event("dragover", { bubbles: true, cancelable: true }));
    expect(zone.getAttribute("data-state")).toBe("dragover");
    expect(second.getAttribute("data-state")).toBe("dragover");
  });

  it("disabled blocks picker and drop gestures but reset still runs", () => {
    const initial = file("initial.txt");
    const chosen = file("chosen.txt");
    let isDisabled = false;
    const { input, zone, behavior } = renderFileInput({ defaultValue: [initial], disabled: () => isDisabled });

    behavior.add([chosen]);
    expect(behavior.files()).toEqual([chosen]);
    isDisabled = true;
    behavior.refresh();
    expect(input.disabled).toBe(true);

    setInputFiles(input, [chosen]);
    input.dispatchEvent(new Event("change", { bubbles: true }));
    zone.dispatchEvent(eventWithData("drop", "dataTransfer", [chosen]));
    expect(behavior.files()).toEqual([chosen]);

    behavior.clear();
    expect(behavior.files()).toEqual([chosen]);
    behavior.reset();
    expect(behavior.files()).toEqual([initial]);
  });

  it("trigger opening goes through the bound native input", () => {
    const { input, trigger, behavior } = renderFileInput();
    const click = vi.fn();
    input.click = click;

    trigger.click();
    expect(click).toHaveBeenCalledTimes(1);

    const anchor = document.createElement("a");
    anchor.href = "#upload";
    document.body.append(anchor);
    behavior.bindTrigger(anchor);
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    anchor.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(click).toHaveBeenCalledTimes(2);
  });

  it("synchronizes the native FileList carrier when DataTransfer is available", () => {
    const chosen = file("chosen.txt");
    class MockDataTransfer {
      readonly items = {
        added: [] as File[],
        add: (entry: File) => {
          this.items.added.push(entry);
        },
      };
      get files(): Record<number, File> & { length: number; item: (index: number) => File | null } {
        const list: Record<number, File> & { length: number; item: (index: number) => File | null } = {
          length: this.items.added.length,
          item: (index) => this.items.added[index] ?? null,
        };
        this.items.added.forEach((entry, index) => {
          list[index] = entry;
        });
        return list;
      }
    }
    vi.stubGlobal("DataTransfer", MockDataTransfer);
    const { input, behavior } = renderFileInput({ multiple: true });
    let carried: readonly File[] = [];
    Object.defineProperty(input, "files", {
      configurable: true,
      get: () => {
        const list: Record<number, File> & { length: number; item: (index: number) => File | null } = {
          length: carried.length,
          item: (index) => carried[index] ?? null,
        };
        carried.forEach((entry, index) => {
          list[index] = entry;
        });
        return list;
      },
      set: (next: { length: number; item: (index: number) => File | null }) => {
        carried = Array.from({ length: next.length }, (_unused, index) => next.item(index)).filter((entry): entry is File => entry !== null);
      },
    });

    behavior.add([chosen]);
    behavior.refresh();

    expect(input.files?.length).toBe(1);
    expect(input.files?.item(0)).toBe(chosen);
  });

  it("native form reset waits a task before restoring defaultValue", () => {
    vi.useFakeTimers();
    const initial = file("initial.txt");
    const chosen = file("chosen.txt");
    const { form, input, behavior } = renderFileInput({ defaultValue: [initial] });

    setInputFiles(input, [chosen]);
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(behavior.files()).toEqual([chosen]);

    form.dispatchEvent(new Event("reset", { bubbles: true, cancelable: true }));
    expect(behavior.files()).toEqual([chosen]);
    vi.advanceTimersByTime(0);
    expect(behavior.files()).toEqual([initial]);
  });

  it("a canceled native reset leaves the current files alone", () => {
    vi.useFakeTimers();
    const initial = file("initial.txt");
    const chosen = file("chosen.txt");
    const { form, input, behavior } = renderFileInput({ defaultValue: [initial] });
    form.addEventListener("reset", (event) => event.preventDefault());

    setInputFiles(input, [chosen]);
    input.dispatchEvent(new Event("change", { bubbles: true }));
    form.dispatchEvent(new Event("reset", { bubbles: true, cancelable: true }));
    vi.advanceTimersByTime(0);

    expect(behavior.files()).toEqual([chosen]);
  });

  it("dispose removes picker, trigger and dropzone ownership", () => {
    const chosen = file("chosen.txt");
    const { input, trigger, zone, behavior } = renderFileInput();
    const click = vi.fn();
    input.click = click;
    behavior.dispose();

    setInputFiles(input, [chosen]);
    input.dispatchEvent(new Event("change", { bubbles: true }));
    trigger.click();
    zone.dispatchEvent(eventWithData("drop", "dataTransfer", [chosen]));

    expect(behavior.files()).toEqual([]);
    expect(click).not.toHaveBeenCalled();
  });
});
