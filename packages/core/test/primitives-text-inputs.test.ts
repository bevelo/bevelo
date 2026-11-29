// The four text-entry primitives on the headless kernel.
//
// The view-based component tests (input.test.ts, textarea.test.ts,
// password-input.test.ts, file-input.test.ts) stay where they are: they prove
// the DOM the legacy path still ships. These prove the kernel half — state, the
// controlled latch, the event aliases, the parts and (for file-input) the
// indexed collection — with no element anywhere.

import { describe, expect, it, vi } from "vite-plus/test";
import { inputPrimitive } from "../src/primitives/input";
import { textareaPrimitive } from "../src/primitives/textarea";
import { passwordInputPrimitive } from "../src/primitives/password-input";
import { fileInputPrimitive } from "../src/primitives/file-input";

/** An input event whose target carries a value, without a DOM element. */
function inputEvent(value: string): Event {
  return { target: { value } } as unknown as Event;
}

/** A keydown whose default can be recorded. */
function keyEvent(key: string): Event & { defaultPrevented: boolean } {
  const event: { key: string; defaultPrevented: boolean; preventDefault(): void } = {
    key,
    defaultPrevented: false,
    preventDefault() {
      event.defaultPrevented = true;
    },
  };
  return event as unknown as Event & { defaultPrevented: boolean };
}

function file(name: string, size = 3, type = "text/plain"): File {
  const content = new Uint8Array(size).fill(97);
  const created = new File([content], name, { type });
  return created;
}

describe("inputPrimitive", () => {
  it("starts from defaultValue and reports typing", () => {
    const onChange = vi.fn();
    const instance = inputPrimitive({ defaultValue: "ada", onChange });
    expect(instance.get().value).toBe("ada");
    instance.part("control")?.on.input?.(inputEvent("ada!"));
    expect(instance.get().value).toBe("ada!");
    expect(onChange).toHaveBeenLastCalledWith("ada!");
    expect(instance.api.value()).toBe("ada!");
  });

  it("latches a controlled value: reports, never writes", () => {
    const onChange = vi.fn();
    const instance = inputPrimitive({ value: "fixed", onChange });
    instance.part("control")?.on.input?.(inputEvent("fixed!"));
    expect(onChange).toHaveBeenLastCalledWith("fixed!");
    expect(instance.get().value).toBe("fixed");
    instance.update({ value: "next" });
    expect(instance.get().value).toBe("next");
  });

  it("folds onValueChange onto onChange, one call per change", () => {
    const alias = vi.fn();
    const instance = inputPrimitive({ onValueChange: alias });
    instance.part("control")?.on.input?.(inputEvent("x"));
    expect(alias).toHaveBeenCalledTimes(1);
    expect(alias).toHaveBeenCalledWith("x");
  });

  it("reports Enter and clears on Escape only when clearable", () => {
    const onEnter = vi.fn();
    const onClear = vi.fn();
    const instance = inputPrimitive({ defaultValue: "abc", onEnter, onClear });
    instance.part("control")?.on.keydown?.(keyEvent("Enter"));
    expect(onEnter).toHaveBeenCalledWith("abc");

    const notClearable = keyEvent("Escape");
    instance.part("control")?.on.keydown?.(notClearable);
    expect(notClearable.defaultPrevented).toBe(false);
    expect(onClear).not.toHaveBeenCalled();

    instance.update({ clearable: true });
    const escape = keyEvent("Escape");
    instance.part("control")?.on.keydown?.(escape);
    expect(escape.defaultPrevented).toBe(true);
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(instance.get().value).toBe("");
  });

  it("publishes the clear button only while there is something to clear", () => {
    const instance = inputPrimitive({ defaultValue: "abc", clearable: true });
    expect(instance.part("clear")?.tag).toBe("button");
    expect(instance.part("clear")?.attrs["data-clear"]).toBe("");
    expect(instance.part("clear-icon")?.tag).toBe("span");
    instance.part("clear")?.on.click?.({ preventDefault() {} } as Event);
    expect(instance.get().value).toBe("");
    expect(instance.part("clear")).toBeUndefined();
    expect(instance.part("clear-icon")).toBeUndefined();
  });

  it("mirrors the component's attributes and data-state", () => {
    const instance = inputPrimitive({
      defaultValue: "",
      type: "email",
      invalid: true,
      readOnly: true,
      required: true,
      describedBy: "err",
      label: "Contact",
      id: "email",
    });
    const control = instance.part("control");
    expect(control?.tag).toBe("input");
    expect(control?.attrs["type"]).toBe("email");
    expect(control?.attrs["data-state"]).toBe("empty");
    expect(control?.attrs["aria-invalid"]).toBe("true");
    expect(control?.attrs["aria-describedby"]).toBe("err");
    expect(control?.attrs["aria-label"]).toBe("Contact");
    expect(control?.attrs["id"]).toBe("email");
    expect(control?.attrs["data-readonly"]).toBe("");
    expect(control?.attrs["data-valid"]).toBeUndefined();
    expect(instance.part("root")?.attrs["data-part"]).toBe("input-wrapper");

    instance.part("control")?.on.input?.(inputEvent("a@b"));
    expect(instance.part("control")?.attrs["data-state"]).toBe("filled");
  });

  it("valid is suppressed while invalid", () => {
    expect(
      inputPrimitive({ valid: true, invalid: true }).part("control")?.attrs["data-valid"],
    ).toBeUndefined();
    expect(inputPrimitive({ valid: true }).part("control")?.attrs["data-valid"]).toBe("");
  });

  it("refuses a disabled or readOnly clear", () => {
    const onClear = vi.fn();
    const disabled = inputPrimitive({ defaultValue: "a", clearable: true, disabled: true, onClear });
    disabled.api.clear();
    expect(onClear).not.toHaveBeenCalled();
    expect(disabled.get().value).toBe("a");

    const readOnly = inputPrimitive({ defaultValue: "a", clearable: true, readOnly: true, onClear });
    readOnly.api.clear();
    expect(readOnly.get().value).toBe("a");
  });
});

describe("textareaPrimitive", () => {
  it("publishes rows, cols and the max length only when given", () => {
    const instance = textareaPrimitive({ rows: 4 });
    const control = instance.part("control");
    expect(control?.tag).toBe("textarea");
    expect(control?.attrs["rows"]).toBe(4);
    expect(control?.attrs["cols"]).toBeUndefined();
    expect(control?.attrs["maxlength"]).toBeUndefined();

    instance.update({ cols: 30, maxLength: 10 });
    expect(instance.part("control")?.attrs["cols"]).toBe(30);
    expect(instance.part("control")?.attrs["maxlength"]).toBe(10);
  });

  it("counts the value and reports over-length", () => {
    const instance = textareaPrimitive({ defaultValue: "abc", showCount: true, maxLength: 2 });
    const counter = instance.part("counter");
    expect(counter?.attrs["aria-live"]).toBe("polite");
    expect(counter?.attrs["data-over"]).toBe("");
    expect(counter?.state).toMatchObject({ count: 3, over: true, text: "3 / 2" });
    expect(instance.part("root")?.attrs["data-count"]).toBe("");

    instance.part("control")?.on.input?.(inputEvent("ab"));
    expect(instance.part("counter")?.state).toMatchObject({ count: 2, over: false, text: "2 / 2" });
  });

  it("reports Enter without preventing the newline", () => {
    const onEnter = vi.fn();
    const instance = textareaPrimitive({ defaultValue: "one", onEnter });
    const enter = keyEvent("Enter");
    instance.part("control")?.on.keydown?.(enter);
    expect(onEnter).toHaveBeenCalledWith("one");
    expect(enter.defaultPrevented).toBe(false);
  });

  it("names the clear button from clearLabel, falling back to Clear", () => {
    const instance = textareaPrimitive({ defaultValue: "a", clearable: true });
    expect(instance.part("clear")?.attrs["aria-label"]).toBe("Clear");
    instance.update({ clearLabel: "Effacer" });
    expect(instance.part("clear")?.attrs["aria-label"]).toBe("Effacer");
    instance.update({ clearLabel: "" });
    expect(instance.part("clear")?.attrs["aria-label"]).toBe("Clear");
  });

  it("exposes resize and autoresize for the stylesheet", () => {
    const instance = textareaPrimitive({ resize: "none", autoResize: true });
    expect(instance.part("control")?.attrs["data-resize"]).toBe("none");
    expect(instance.part("control")?.attrs["data-autoresize"]).toBe("");
    expect(instance.part("root")?.attrs["data-part"]).toBe("textarea-wrapper");
  });
});

describe("passwordInputPrimitive", () => {
  it("starts hidden and toggles the type, the label and aria-pressed together", () => {
    const instance = passwordInputPrimitive({ defaultValue: "secret" });
    expect(instance.part("control")?.attrs["type"]).toBe("password");
    expect(instance.part("toggle")?.attrs["aria-label"]).toBe("Show password");
    expect(instance.part("toggle")?.attrs["aria-pressed"]).toBe("false");

    instance.part("toggle")?.on.click?.(event());
    expect(instance.get().shown).toBe(true);
    expect(instance.part("control")?.attrs["type"]).toBe("text");
    expect(instance.part("toggle")?.attrs["aria-label"]).toBe("Hide password");
    expect(instance.part("toggle")?.attrs["aria-pressed"]).toBe("true");

    instance.api.hide();
    expect(instance.get().shown).toBe(false);
    instance.api.reveal();
    expect(instance.get().shown).toBe(true);
  });

  it("treats visible as creation-time only", () => {
    const instance = passwordInputPrimitive({ visible: true });
    expect(instance.get().shown).toBe(true);
    instance.update({ visible: false });
    expect(instance.get().shown).toBe(true);
  });

  it("refuses the toggle while disabled", () => {
    const instance = passwordInputPrimitive({ disabled: true });
    instance.api.toggleReveal();
    expect(instance.get().shown).toBe(false);
  });

  it("reads Caps Lock off the key event it is given", () => {
    const instance = passwordInputPrimitive({});
    const event = {
      getModifierState: (name: string) => name === "CapsLock",
    } as unknown as KeyboardEvent;
    instance.api.readCapsLock(event);
    expect(instance.get().capsLock).toBe(true);
    expect(instance.part("caps-lock")?.attrs["data-capslock"]).toBe("");
    expect(instance.part("caps-lock")?.attrs["hidden"]).toBeUndefined();
    instance.api.readCapsLock({ getModifierState: () => false } as unknown as KeyboardEvent);
    expect(instance.part("caps-lock")?.attrs["hidden"]).toBe(true);
  });

  it("scores the value and fills the strength bars by index", () => {
    const instance = passwordInputPrimitive({ defaultValue: "aaaaaaaaaaaa" });
    // length >= 8, length >= 12 (two criteria), no case mix, no digit+symbol.
    expect(instance.api.strength()).toBe(2);
    expect(instance.part("strength")?.attrs["data-strength"]).toBe(2);
    expect(instance.part("strength-level", 0)?.attrs["data-on"]).toBe("");
    expect(instance.part("strength-level", 1)?.attrs["data-on"]).toBe("");
    expect(instance.part("strength-level", 2)?.attrs["data-on"]).toBeUndefined();
    expect(instance.part("strength-level", 2)?.attrs["data-level"]).toBe(3);
    expect(instance.part("strength-level", 4)).toBeUndefined();
    expect(() => instance.part("strength-level", -1)).toThrow(/non-negative integer/u);
  });

  it("drops the strength parts when showStrength is off", () => {
    const instance = passwordInputPrimitive({ showStrength: false });
    expect(instance.part("strength")).toBeUndefined();
    expect(instance.part("strength-level", 0)).toBeUndefined();
  });

  it("builds the hint id from id, then the adapter seed", () => {
    const hostId = passwordInputPrimitive({ id: "pw" });
    expect(hostId.part("hint")?.attrs["id"]).toBe("pw-hint");
    expect(hostId.part("control")?.attrs["aria-describedby"]).toBe("pw-hint");

    const seeded = passwordInputPrimitive({ idSeed: "R1" });
    expect(seeded.part("hint")?.attrs["id"]).toBe("password-input-hint-R1");
    expect(seeded.part("control")?.attrs["aria-describedby"]).toBe("password-input-hint-R1");
  });

  it("reports typing under both names", () => {
    const onChange = vi.fn();
    const onValueChange = vi.fn();
    const instance = passwordInputPrimitive({ onChange, onValueChange });
    instance.part("control")?.on.input?.(inputEvent("hunter2"));
    // The canonical name wins when both are passed, and one gesture is one call.
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).not.toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledWith("hunter2");
  });
});

function event(): Event {
  return { preventDefault() {} } as Event;
}

describe("fileInputPrimitive", () => {
  it("accepts a matching file and reports the selection", () => {
    const onChange = vi.fn();
    const instance = fileInputPrimitive({ onChange });
    instance.part("input-input")?.on.change?.({
      target: { files: [file("a.txt")], value: "C:\\fake\\a.txt" },
    } as unknown as Event);
    expect(instance.api.files().map((item) => item.name)).toEqual(["a.txt"]);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(instance.part("root")?.attrs["data-state"]).toBe("filled");
    expect(instance.part("root")?.attrs["data-file-count"]).toBe(1);
    expect(instance.part("input-list")?.tag).toBe("ul");
  });

  it("keeps one file unless multiple, and appends when it is set", () => {
    const instance = fileInputPrimitive({ multiple: true });
    instance.api.add([file("a.txt"), file("b.txt")]);
    expect(instance.api.files().map((item) => item.name)).toEqual(["a.txt", "b.txt"]);
    instance.api.add([file("c.txt")]);
    expect(instance.api.files()).toHaveLength(3);
  });

  it("replaces the selection when not multiple", () => {
    const instance = fileInputPrimitive({});
    instance.api.add([file("a.txt")]);
    instance.api.add([file("b.txt")]);
    expect(instance.api.files().map((item) => item.name)).toEqual(["b.txt"]);
  });

  it("refuses files by type and by size through one onReject batch, never throwing", () => {
    const onReject = vi.fn();
    const onChange = vi.fn();
    const instance = fileInputPrimitive({
      accept: ".png",
      maxSize: 4,
      onReject,
      onChange,
    });
    instance.api.add([file("a.txt", 2, "text/plain"), file("b.png", 9, "image/png")]);
    expect(onReject).toHaveBeenCalledTimes(1);
    expect(onReject).toHaveBeenCalledWith([
      { file: expect.objectContaining({ name: "a.txt" }), reasons: ["file-type"] },
      { file: expect.objectContaining({ name: "b.png" }), reasons: ["file-too-large"] },
    ]);
    expect(onChange).not.toHaveBeenCalled();
    expect(instance.api.files()).toEqual([]);
  });

  it("gives a file every built-in reason it fails", () => {
    const onReject = vi.fn();
    const big = new File([new Uint8Array(9)], "big.txt", { type: "text/plain" });
    const instance = fileInputPrimitive({ accept: ".png", maxSize: 4, onReject });
    instance.api.add([big]);
    expect(onReject).toHaveBeenCalledWith([
      { file: big, reasons: ["file-type", "file-too-large"] },
    ]);
  });

  it("accepts the first files up to maxFiles and refuses the rest", () => {
    const onReject = vi.fn();
    const instance = fileInputPrimitive({ multiple: true, maxFiles: 2, onReject });
    const [a, b, c] = [file("a.txt"), file("b.txt"), file("c.txt")];
    instance.api.add([a as File, b as File, c as File]);
    expect(instance.api.files().map((item) => item.name)).toEqual(["a.txt", "b.txt"]);
    expect(onReject).toHaveBeenCalledWith([{ file: c, reasons: ["too-many-files"] }]);
    // The list it already holds counts against the limit.
    instance.api.add([file("d.txt")]);
    expect(instance.api.files().map((item) => item.name)).toEqual(["a.txt", "b.txt"]);
    expect(onReject).toHaveBeenLastCalledWith([
      { file: expect.objectContaining({ name: "d.txt" }), reasons: ["too-many-files"] },
    ]);
  });

  it("refuses a file under minSize with file-too-small", () => {
    const onReject = vi.fn();
    const small = file("small.txt", 3);
    const instance = fileInputPrimitive({ minSize: 4, onReject });
    instance.api.add([small]);
    expect(onReject).toHaveBeenCalledWith([{ file: small, reasons: ["file-too-small"] }]);
    expect(instance.api.files()).toEqual([]);
  });

  it("gives validate the batch and the list, and its reason refuses the file", () => {
    const onReject = vi.fn();
    const seen: { accepted: readonly File[]; files: readonly File[] }[] = [];
    const instance = fileInputPrimitive({
      multiple: true,
      defaultValue: [file("old.txt")],
      validate: (candidate, context) => {
        seen.push({ accepted: [...context.accepted], files: [...context.files] });
        return context.files.some((other) => other.name === candidate.name) ||
          context.accepted.some((other) => other.name === candidate.name)
          ? "duplicate"
          : null;
      },
      onReject,
    });
    const first = file("new.txt");
    const second = file("new.txt");
    instance.api.add([first, second]);
    expect(instance.api.files().map((item) => item.name)).toEqual(["old.txt", "new.txt"]);
    expect(seen[0]?.accepted).toEqual([]);
    expect(seen[0]?.files.map((item) => item.name)).toEqual(["old.txt"]);
    expect(seen[1]?.accepted).toEqual([first]);
    expect(seen[1]?.files.map((item) => item.name)).toEqual(["old.txt"]);
    expect(onReject).toHaveBeenCalledWith([{ file: second, reasons: ["duplicate"] }]);
  });

  it("reports a controlled value without writing it", () => {
    const onChange = vi.fn();
    const first = file("a.txt");
    const instance = fileInputPrimitive({ value: [], onChange });
    instance.api.add([first]);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]?.[0]).toEqual([first]);
    expect(instance.api.files()).toEqual([]);
    instance.update({ value: [first] });
    expect(instance.api.files()).toEqual([first]);
  });

  it("puts added, removed and rejected on the change details", () => {
    const onChange = vi.fn();
    const instance = fileInputPrimitive({ accept: ".png", multiple: true, onChange });
    const good = file("a.png", 1, "image/png");
    const bad = file("b.txt", 1, "text/plain");
    instance.api.add([good, bad]);
    const details = onChange.mock.calls[0]?.[1] as {
      added: File[];
      removed: File[];
      rejected: { file: File; reasons: readonly string[] }[];
      reason: string;
    };
    expect(details.added).toEqual([good]);
    expect(details.removed).toEqual([]);
    expect(details.rejected).toEqual([{ file: bad, reasons: ["file-type"] }]);
    expect(details.reason).toBe("imperative");

    instance.api.remove(0);
    const removed = onChange.mock.calls[1]?.[1] as {
      added: File[];
      removed: File[];
      rejected: File[];
    };
    expect(removed.added).toEqual([]);
    expect(removed.removed).toEqual([good]);
    expect(removed.rejected).toEqual([]);
  });

  it("keeps the list when the host cancels a change", () => {
    const instance = fileInputPrimitive({
      onChange: (_files, details) => details.cancel(),
    });
    instance.api.add([file("a.txt")]);
    expect(instance.api.files()).toEqual([]);
  });

  it("resets to defaultValue, reporting reset, and honors cancel", () => {
    const onChange = vi.fn();
    const initial = file("default.txt");
    const instance = fileInputPrimitive({ defaultValue: [initial], onChange });
    instance.api.add([file("other.txt")]);
    instance.api.reset();
    expect(instance.api.files()).toEqual([initial]);
    expect(onChange).toHaveBeenLastCalledWith(
      [initial],
      expect.objectContaining({ reason: "reset" }),
    );

    const canceled = fileInputPrimitive({
      defaultValue: [initial],
      onChange: (_files, details) => {
        if (details.reason === "reset") {
          details.cancel();
        }
      },
    });
    canceled.api.add([file("other.txt")]);
    canceled.api.reset();
    expect(canceled.api.files().map((item) => item.name)).toEqual(["other.txt"]);
  });

  it("writes the form attributes and makes directory imply multiple", () => {
    const instance = fileInputPrimitive({
      name: "attachments",
      form: "uploader",
      required: true,
      capture: "environment",
      directory: true,
    });
    const input = instance.part("input-input");
    expect(input?.attrs["name"]).toBe("attachments");
    expect(input?.attrs["form"]).toBe("uploader");
    expect(input?.attrs["required"]).toBe(true);
    expect(input?.attrs["capture"]).toBe("environment");
    expect(input?.attrs["webkitdirectory"]).toBe("");
    expect(input?.attrs["directory"]).toBe("");
    expect(input?.attrs["multiple"]).toBe(true);
    expect(instance.part("input-trigger")?.attrs["aria-label"]).toBe("Choose files");
  });

  it("survives a host callback that throws", () => {
    const instance = fileInputPrimitive({
      onChange: () => {
        throw new Error("host bug");
      },
      onReject: () => {
        throw new Error("host bug");
      },
      accept: ".png",
    });
    expect(() => instance.api.add([file("a.txt")])).not.toThrow();
    expect(() => instance.api.add([file("a.png", 1, "image/png")])).not.toThrow();
    expect(instance.api.files()).toHaveLength(1);
  });

  it("removes by index, clears, and refuses both while disabled", () => {
    const instance = fileInputPrimitive({ multiple: true });
    instance.api.add([file("a.txt"), file("b.txt")]);
    instance.api.remove(0);
    expect(instance.api.files().map((item) => item.name)).toEqual(["b.txt"]);
    instance.api.clear();
    expect(instance.api.files()).toEqual([]);

    const disabled = fileInputPrimitive({ disabled: true });
    disabled.api.add([file("a.txt")]);
    expect(disabled.api.files()).toEqual([]);
  });

  it("exposes the collection parts by index and hides rows past the end", () => {
    const instance = fileInputPrimitive({ multiple: true });
    instance.api.add([file("a.txt", 1536), file("b.txt", 2048)]);
    expect(instance.part("input-item", 0)?.attrs["data-file-index"]).toBe(0);
    expect(instance.part("input-item", 1)?.attrs["data-file-index"]).toBe(1);
    expect(instance.part("input-item", 2)).toBeUndefined();
    expect(instance.part("file-name", 0)?.state).toMatchObject({ name: "a.txt" });
    expect(instance.part("file-size", 0)?.state).toMatchObject({ size: "1.5 KB" });
    expect(instance.part("file-size", 1)?.state).toMatchObject({ size: "2 KB" });
    expect(instance.part("input-item-remove", 1)?.attrs["aria-label"]).toBe("Remove b.txt");
    instance.part("input-item-remove", 1)?.on.click?.(event());
    expect(instance.api.files().map((item) => item.name)).toEqual(["a.txt"]);
  });

  it("tracks the drag state and files a drop", () => {
    const instance = fileInputPrimitive({ dropzone: true });
    expect(instance.part("input-dropzone")?.attrs["data-state"]).toBe("idle");
    instance.part("input-dropzone")?.on.dragenter?.({
      preventDefault() {},
      dataTransfer: { files: [] },
    } as unknown as Event);
    expect(instance.get().dragging).toBe(true);
    expect(instance.part("root")?.attrs["data-dragover"]).toBe("");
    expect(instance.part("input-dropzone")?.attrs["data-state"]).toBe("dragover");
    instance.part("input-dropzone")?.on.drop?.({
      preventDefault() {},
      dataTransfer: { files: [file("d.txt")] },
    } as unknown as Event);
    expect(instance.get().dragging).toBe(false);
    expect(instance.api.files().map((item) => item.name)).toEqual(["d.txt"]);
    expect(instance.part("input-dropzone")?.attrs["data-state"]).toBe("idle");
    expect(fileInputPrimitive({}).part("input-dropzone")).toBeUndefined();
  });

  it("names the picker and its group, and disables both", () => {
    const single = fileInputPrimitive({ label: "Attachment" });
    expect(single.part("root")?.attrs["role"]).toBe("group");
    expect(single.part("root")?.attrs["aria-label"]).toBe("Attachment");
    expect(single.part("root")?.attrs["data-part"]).toBe("input");
    expect(single.part("input")?.attrs["data-part"]).toBe("input");
    expect(single.part("input-trigger")?.attrs["aria-label"]).toBe("Choose file");
    expect(single.part("input-trigger")?.state).toMatchObject({ label: "Choose file" });

    const many = fileInputPrimitive({ multiple: true, disabled: true });
    expect(many.part("input-trigger")?.attrs["aria-label"]).toBe("Choose files");
    expect(many.part("input-trigger")?.attrs["disabled"]).toBe(true);
    expect(many.part("root")?.attrs["data-disabled"]).toBe("");
    expect(many.part("root")?.attrs["data-multiple"]).toBe("");
  });

  it("folds onFilesChange onto onChange", () => {
    const alias = vi.fn();
    const instance = fileInputPrimitive({ onFilesChange: alias });
    instance.api.add([file("a.txt")]);
    expect(alias).toHaveBeenCalledTimes(1);
    expect(alias).toHaveBeenCalledWith(
      [expect.objectContaining({ name: "a.txt" })],
      expect.objectContaining({ reason: "imperative" }),
    );
  });
});
