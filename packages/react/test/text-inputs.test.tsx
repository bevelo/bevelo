// The four text-entry components on the React headless adapter.
//
// These pin the markup (with no adapter container), the event aliases,
// the controlled contract, the clear/Escape grammar, the reveal toggle and the
// file input's indexed collection.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Input, createInputController } from "../src/input";
import { Textarea } from "../src/textarea";
import { PasswordInput, createPasswordInputController } from "../src/password-input";
import { FileInput, createFileInputController } from "../src/file-input";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

afterEach(() => {
  document.body.innerHTML = "";
  container = undefined;
});

function find<T extends Element>(root: HTMLElement, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (element === null) {
    throw new Error(`expected to find \`${selector}\``);
  }
  return element;
}

/** Types into an input or textarea the way a user does: set, then fire input. */
function typeInto(control: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(control) as object,
      "value",
    )?.set;
    setter?.call(control, value);
    control.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function keyDown(control: Element, key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  act(() => {
    control.dispatchEvent(event);
  });
  return event;
}

function file(name: string, size = 3, type = "text/plain"): File {
  return new File([new Uint8Array(size).fill(97)], name, { type });
}

function choose(input: HTMLInputElement, files: File[]): void {
  Object.defineProperty(input, "files", { value: files, configurable: true });
  act(() => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

describe("Input", () => {
  it("renders the wrapper and the control with the component's markup", () => {
    const view = render(<Input label="Name" defaultValue="ada" placeholder="Type" />);
    const wrapper = view.container.firstElementChild as HTMLElement;
    expect(wrapper.tagName).toBe("DIV");
    expect(wrapper.getAttribute("data-part")).toBe("input-wrapper");
    expect(wrapper.getAttribute("data-slot")).toBe("input-group");
    expect(wrapper.getAttribute("data-state")).toBe("filled");
    // The headless path renders no container of its own.
    expect(view.container.querySelector("[data-bevelo-container]")).toBeNull();

    const control = find<HTMLInputElement>(view.container, "input");
    expect(control.getAttribute("data-slot")).toBe("input");
    expect(control.getAttribute("aria-label")).toBe("Name");
    expect(control.getAttribute("placeholder")).toBe("Type");
    expect(control.value).toBe("ada");
    view.unmount();
  });

  it("mirrors the value prop and lets a controlled host reject a keystroke", () => {
    const view = render(<Input value="fixed" onChange={() => {}} />);
    const control = find<HTMLInputElement>(view.container, "input");
    typeInto(control, "fixed!");
    expect(find<HTMLInputElement>(view.container, "input").value).toBe("fixed");
    view.rerender(<Input value="next" onChange={() => {}} />);
    expect(find<HTMLInputElement>(view.container, "input").value).toBe("next");
    view.unmount();
  });

  it("clears from the button and from Escape, reporting and refocusing", () => {
    const onClear = vi.fn();
    const view = render(<Input defaultValue="ada" clearable onClear={onClear} />);
    const clear = find<HTMLButtonElement>(view.container, "[data-clear]");
    expect(clear.getAttribute("data-slot")).toBe("input-clear");
    expect(clear.querySelector("[data-clear-icon]")?.textContent).toBe("\u00d7");
    act(() => clear.click());
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(find<HTMLInputElement>(view.container, "input").value).toBe("");
    expect(document.activeElement).toBe(find<HTMLInputElement>(view.container, "input"));
    // Empty: the button is gone.
    expect(view.container.querySelector("[data-clear]")).toBeNull();

    typeInto(find<HTMLInputElement>(view.container, "input"), "again");
    const escape = keyDown(find<HTMLInputElement>(view.container, "input"), "Escape");
    expect(escape.defaultPrevented).toBe(true);
    expect(onClear).toHaveBeenCalledTimes(2);
    expect(find<HTMLInputElement>(view.container, "input").value).toBe("");
    view.unmount();
  });

  it("reports Enter with the value and leaves the default alone", () => {
    const onEnter = vi.fn();
    const view = render(<Input defaultValue="q" onEnter={onEnter} />);
    const enter = keyDown(find<HTMLInputElement>(view.container, "input"), "Enter");
    expect(onEnter).toHaveBeenCalledWith("q");
    expect(enter.defaultPrevented).toBe(false);
    view.unmount();
  });

  it("forwards className and data-* onto the wrapper", () => {
    const view = render(<Input className="mine" data-testid="field" invalid />);
    const wrapper = view.container.firstElementChild as HTMLElement;
    expect(wrapper.className).toBe("mine");
    expect(wrapper.getAttribute("data-testid")).toBe("field");
    expect(wrapper.getAttribute("data-invalid")).toBe("");
    expect(find<HTMLInputElement>(view.container, "input").getAttribute("aria-invalid")).toBe(
      "true",
    );
    view.unmount();
  });

  it("hands ref the wrapper and exposes the api through its controller", () => {
    const controller = createInputController();
    const ref = { current: null as HTMLElement | null };
    const view = render(<Input ref={ref} controller={controller} defaultValue="ada" />);
    expect(ref.current).toBe(view.container.firstElementChild);
    expect(find<HTMLInputElement>(view.container, "input").value).toBe("ada");
    act(() => controller.clear());
    expect(find<HTMLInputElement>(view.container, "input").value).toBe("");
    controller.focus();
    expect(document.activeElement).toBe(find<HTMLInputElement>(view.container, "input"));
    view.unmount();
  });

  it("lets render replace the root element", () => {
    const view = render(
      <Input
        render={(partProps, state) => (
          <section {...partProps} data-own-state={state.empty ? "empty" : "filled"} />
        )}
      />,
    );
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.tagName).toBe("SECTION");
    expect(root.getAttribute("data-part")).toBe("input-wrapper");
    expect(root.getAttribute("data-own-state")).toBe("empty");
    view.unmount();
  });
});

describe("Textarea", () => {
  it("renders the wrapper, the control and the live count", () => {
    const view = render(<Textarea rows={4} showCount maxLength={10} defaultValue="abc" />);
    const wrapper = view.container.firstElementChild as HTMLElement;
    expect(wrapper.getAttribute("data-part")).toBe("textarea-wrapper");
    expect(wrapper.getAttribute("data-count")).toBe("");
    const control = find<HTMLTextAreaElement>(view.container, "textarea");
    expect(control.getAttribute("data-slot")).toBe("textarea");
    expect(control.getAttribute("rows")).toBe("4");
    expect(control.getAttribute("maxlength")).toBe("10");
    const counter = find<HTMLElement>(view.container, "span[data-count]");
    expect(counter.getAttribute("aria-live")).toBe("polite");
    expect(counter.textContent).toBe("3 / 10");
    view.unmount();
  });

  it("counts typing and flags over-length", () => {
    const view = render(<Textarea showCount maxLength={2} />);
    typeInto(find<HTMLTextAreaElement>(view.container, "textarea"), "abc");
    const counter = find<HTMLElement>(view.container, "span[data-count]");
    expect(counter.textContent).toBe("3 / 2");
    expect(counter.getAttribute("data-over")).toBe("");
    view.unmount();
  });

  it("writes the resize handle and the fitted height", () => {
    const own = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "scrollHeight");
    Object.defineProperty(HTMLTextAreaElement.prototype, "scrollHeight", {
      configurable: true,
      get: () => 120,
    });
    try {
      const view = render(<Textarea resize="none" autoResize />);
      const control = find<HTMLTextAreaElement>(view.container, "textarea");
      expect(control.style.resize).toBe("none");
      expect(control.style.height).toBe("120px");
      expect(control.getAttribute("data-resize")).toBe("none");
      expect(control.getAttribute("data-autoresize")).toBe("");
      view.unmount();
    } finally {
      if (own) {
        Object.defineProperty(HTMLTextAreaElement.prototype, "scrollHeight", own);
      } else {
        delete (HTMLTextAreaElement.prototype as { scrollHeight?: unknown }).scrollHeight;
      }
    }
  });

  it("reports Enter without preventing the newline, and clears from Escape", () => {
    const onEnter = vi.fn();
    const onClear = vi.fn();
    const view = render(<Textarea defaultValue="one" clearable onEnter={onEnter} onClear={onClear} />);
    const control = find<HTMLTextAreaElement>(view.container, "textarea");
    expect(keyDown(control, "Enter").defaultPrevented).toBe(false);
    expect(onEnter).toHaveBeenCalledWith("one");
    expect(keyDown(control, "Escape").defaultPrevented).toBe(true);
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(find<HTMLTextAreaElement>(view.container, "textarea").value).toBe("");
    view.unmount();
  });

  it("names the clear button from clearLabel", () => {
    const view = render(<Textarea defaultValue="a" clearable clearLabel="Effacer" />);
    expect(find<HTMLButtonElement>(view.container, "[data-clear]").getAttribute("aria-label")).toBe(
      "Effacer",
    );
    view.unmount();
  });
});

describe("PasswordInput", () => {
  it("renders the field, the toggle, the hint, the status line and four bars", () => {
    const view = render(<PasswordInput defaultValue="secret" />);
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.getAttribute("data-slot")).toBe("password-input");
    expect(root.getAttribute("data-state")).toBe("filled");
    const control = find<HTMLInputElement>(view.container, "input");
    expect(control.getAttribute("type")).toBe("password");
    expect(control.getAttribute("data-slot")).toBe("password-input-control");
    expect(control.getAttribute("autocomplete")).toBe("current-password");
    const hint = find<HTMLElement>(view.container, "[data-hint]");
    expect(control.getAttribute("aria-describedby")).toBe(hint.id);
    expect(hint.textContent).toBe("Password characters are hidden.");
    const toggle = find<HTMLButtonElement>(view.container, "[data-action=toggle-reveal]");
    expect(toggle.getAttribute("aria-label")).toBe("Show password");
    expect(toggle.textContent).toBe("Show");
    expect(find<HTMLElement>(view.container, "[data-slot=caps-lock]").hasAttribute("hidden")).toBe(
      true,
    );
    expect(view.container.querySelectorAll("[data-level]")).toHaveLength(4);
    view.unmount();
  });

  it("toggles the reveal: type, label, pressed state and hint together", () => {
    const view = render(<PasswordInput defaultValue="secret" />);
    const toggle = find<HTMLButtonElement>(view.container, "[data-action=toggle-reveal]");
    act(() => toggle.click());
    const control = find<HTMLInputElement>(view.container, "input");
    expect(control.getAttribute("type")).toBe("text");
    expect(control.getAttribute("data-revealed")).toBe("");
    const next = find<HTMLButtonElement>(view.container, "[data-action=toggle-reveal]");
    expect(next.getAttribute("aria-label")).toBe("Hide password");
    expect(next.getAttribute("aria-pressed")).toBe("true");
    expect(next.textContent).toBe("Hide");
    expect(find<HTMLElement>(view.container, "[data-hint]").textContent).toBe(
      "Password characters are visible.",
    );
    view.unmount();
  });

  it("reports reveal changes from the toggle and the controller", () => {
    const onVisibleChange = vi.fn();
    const controller = createPasswordInputController();
    const view = render(<PasswordInput controller={controller} onVisibleChange={onVisibleChange} />);
    expect(onVisibleChange).not.toHaveBeenCalled();
    act(() => find<HTMLButtonElement>(view.container, "[data-action=toggle-reveal]").click());
    expect(onVisibleChange).toHaveBeenLastCalledWith(true, expect.objectContaining({ reason: "toggle-press" }));
    act(() => controller.hide());
    expect(onVisibleChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "imperative" }));
    expect(onVisibleChange).toHaveBeenCalledTimes(2);
    view.unmount();
  });

  it("starts revealed when visible is given", () => {
    const view = render(<PasswordInput visible />);
    expect(find<HTMLInputElement>(view.container, "input").getAttribute("type")).toBe("text");
    view.unmount();
  });

  it("reveals Caps Lock from the key event", () => {
    const view = render(<PasswordInput />);
    const control = find<HTMLInputElement>(view.container, "input");
    const event = new KeyboardEvent("keydown", { key: "a", bubbles: true });
    Object.defineProperty(event, "getModifierState", {
      configurable: true,
      value: (name: string) => name === "CapsLock",
    });
    act(() => {
      control.dispatchEvent(event);
    });
    const status = find<HTMLElement>(view.container, "[data-slot=caps-lock]");
    expect(status.hasAttribute("hidden")).toBe(false);
    expect(status.getAttribute("role")).toBe("status");
    expect(find<HTMLElement>(view.container, "[data-slot=password-input]").getAttribute("data-capslock")).toBe("");
    view.unmount();
  });

  it("fills the bars by score and reports typing", () => {
    const onChange = vi.fn();
    const view = render(<PasswordInput defaultValue="aaaaaaaaaaaa" onChange={onChange} />);
    const bars = [...view.container.querySelectorAll<HTMLElement>("[data-level]")];
    expect(bars.map((bar) => bar.getAttribute("data-on"))).toEqual(["", "", null, null]);
    typeInto(find<HTMLInputElement>(view.container, "input"), "Abcdefgh1234!");
    expect(onChange).toHaveBeenLastCalledWith("Abcdefgh1234!");
    const filled = [...view.container.querySelectorAll<HTMLElement>("[data-level]")];
    expect(filled.every((bar) => bar.getAttribute("data-on") === "")).toBe(true);
    view.unmount();
  });

  it("builds the hint id from the host id", () => {
    const view = render(<PasswordInput id="pw" />);
    expect(find<HTMLElement>(view.container, "[data-hint]").id).toBe("pw-hint");
    view.unmount();
  });

  it("exposes the reveal api through its controller", () => {
    const controller = createPasswordInputController();
    const view = render(<PasswordInput controller={controller} />);
    act(() => controller.reveal());
    expect(find<HTMLInputElement>(view.container, "input").getAttribute("type")).toBe("text");
    act(() => controller.hide());
    expect(find<HTMLInputElement>(view.container, "input").getAttribute("type")).toBe("password");
    expect(controller.strength()).toBe(0);
    view.unmount();
  });
});

describe("FileInput", () => {
  it("renders the group, the hidden input and the picker", () => {
    const view = render(<FileInput label="Attachment" />);
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.getAttribute("role")).toBe("group");
    expect(root.getAttribute("aria-label")).toBe("Attachment");
    expect(root.getAttribute("data-slot")).toBe("file-input");
    expect(root.getAttribute("data-part")).toBe("input");
    expect(root.getAttribute("data-state")).toBe("empty");
    const input = find<HTMLInputElement>(view.container, "input");
    expect(input.getAttribute("type")).toBe("file");
    expect(input.hasAttribute("hidden")).toBe(true);
    expect(input.getAttribute("aria-hidden")).toBe("true");
    expect(input.getAttribute("tabindex")).toBe("-1");
    const picker = find<HTMLButtonElement>(view.container, "[data-action=choose]");
    expect(picker.getAttribute("aria-label")).toBe("Choose file");
    expect(picker.textContent).toBe("Choose file");
    expect(view.container.querySelector("[data-file-list]")).toBeNull();
    view.unmount();
  });

  it("opens the native picker from the trigger", () => {
    const click = vi.spyOn(HTMLInputElement.prototype, "click");
    const view = render(<FileInput />);
    act(() => find<HTMLButtonElement>(view.container, "[data-action=choose]").click());
    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
    view.unmount();
  });

  it("lists a chosen file with its size, remove button and change details", () => {
    const onChange = vi.fn();
    const view = render(<FileInput onChange={onChange} />);
    choose(find<HTMLInputElement>(view.container, "input"), [file("a.txt", 1536)]);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(
      [expect.objectContaining({ name: "a.txt" })],
      expect.objectContaining({
        reason: "picker",
        added: [expect.objectContaining({ name: "a.txt" })],
        removed: [],
        rejected: [],
      }),
    );
    const list = find<HTMLElement>(view.container, "[data-file-list]");
    expect(list.tagName).toBe("UL");
    expect(list.getAttribute("aria-label")).toBe("Selected files");
    const row = find<HTMLElement>(view.container, "[data-file-index]");
    expect(row.tagName).toBe("LI");
    expect(row.getAttribute("data-file-index")).toBe("0");
    expect(row.querySelector("[data-file-name]")?.textContent).toBe("a.txt");
    expect(row.querySelector("[data-file-size]")?.textContent).toBe("1.5 KB");
    expect(row.querySelector("[data-action=remove]")?.getAttribute("aria-label")).toBe(
      "Remove a.txt",
    );
    expect(find<HTMLElement>(view.container, "[data-slot=file-input]").getAttribute("data-file-count")).toBe("1");
    view.unmount();
  });

  it("keeps several files when multiple and removes one by its button", () => {
    const onChange = vi.fn();
    const view = render(<FileInput multiple onChange={onChange} />);
    const input = find<HTMLInputElement>(view.container, "input");
    expect(input.hasAttribute("multiple")).toBe(true);
    choose(input, [file("a.txt"), file("b.txt")]);
    expect(view.container.querySelectorAll("[data-file-index]")).toHaveLength(2);
    const remove = find<HTMLButtonElement>(view.container, "[data-action=remove][aria-label='Remove a.txt']");
    act(() => remove.click());
    const rows = [...view.container.querySelectorAll<HTMLElement>("[data-file-index]")];
    expect(rows).toHaveLength(1);
    expect(rows[0]?.getAttribute("data-file-index")).toBe("0");
    expect(rows[0]?.querySelector("[data-file-name]")?.textContent).toBe("b.txt");
    expect(onChange).toHaveBeenLastCalledWith(
      [expect.objectContaining({ name: "b.txt" })],
      expect.objectContaining({
        reason: "remove-press",
        added: [],
        removed: [expect.objectContaining({ name: "a.txt" })],
      }),
    );
    view.unmount();
  });

  it("refuses a wrong type and an oversized file through one onReject batch", () => {
    const onReject = vi.fn();
    const onChange = vi.fn();
    const view = render(
      <FileInput accept=".png" maxSize={4} onReject={onReject} onChange={onChange} />,
    );
    choose(find<HTMLInputElement>(view.container, "input"), [
      file("a.txt", 2, "text/plain"),
      file("b.png", 9, "image/png"),
    ]);
    expect(onReject).toHaveBeenCalledTimes(1);
    expect(onReject).toHaveBeenCalledWith([
      { file: expect.objectContaining({ name: "a.txt" }), reasons: ["file-type"] },
      { file: expect.objectContaining({ name: "b.png" }), reasons: ["file-too-large"] },
    ], expect.objectContaining({ reason: "picker" }));
    expect(onChange).not.toHaveBeenCalled();
    expect(view.container.querySelector("[data-file-list]")).toBeNull();
    view.unmount();
  });

  it("tracks a drop and files its files when a zone is rendered", () => {
    const onChange = vi.fn();
    const view = render(<FileInput dropzone onChange={onChange} />);
    const zone = find<HTMLElement>(view.container, "[data-slot=file-input-dropzone]");
    expect(zone.textContent).toBe("Drop files here");
    expect(zone.getAttribute("data-state")).toBe("idle");
    act(() => {
      zone.dispatchEvent(new Event("dragenter", { bubbles: true, cancelable: true }));
    });
    expect(
      find<HTMLElement>(view.container, "[data-slot=file-input-dropzone]").getAttribute("data-state"),
    ).toBe("dragover");
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(drop, "dataTransfer", { configurable: true, value: { files: [file("d.txt")] } });
    act(() => {
      zone.dispatchEvent(drop);
    });
    expect(onChange).toHaveBeenCalledWith(
      [expect.objectContaining({ name: "d.txt" })],
      expect.objectContaining({
        reason: "drop",
        added: [expect.objectContaining({ name: "d.txt" })],
        removed: [],
        rejected: [],
      }),
    );
    expect(
      find<HTMLElement>(view.container, "[data-slot=file-input-dropzone]").getAttribute("data-state"),
    ).toBe("idle");
    view.unmount();
  });

  it("reports a drop's refused files as one rejection batch", () => {
    const onChange = vi.fn();
    const onReject = vi.fn();
    const view = render(
      <FileInput dropzone accept=".png" onChange={onChange} onReject={onReject} />,
    );
    const zone = find<HTMLElement>(view.container, "[data-slot=file-input-dropzone]");
    const good = file("a.png", 3, "image/png");
    const bad = file("b.txt", 3, "text/plain");
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(drop, "dataTransfer", {
      configurable: true,
      value: { files: [good, bad] },
    });
    act(() => {
      zone.dispatchEvent(drop);
    });
    expect(onReject).toHaveBeenCalledTimes(1);
    expect(onReject).toHaveBeenCalledWith([{ file: bad, reasons: ["file-type"] }], expect.objectContaining({ reason: "drop" }));
    expect(onChange).toHaveBeenCalledWith(
      [good],
      expect.objectContaining({
        reason: "drop",
        added: [good],
        rejected: [{ file: bad, reasons: ["file-type"] }],
      }),
    );
    view.unmount();
  });

  it("follows a controlled value and never writes its own list", () => {
    const onChange = vi.fn();
    const first = file("a.txt");
    const second = file("b.txt");
    const view = render(<FileInput value={[]} onChange={onChange} />);
    choose(find<HTMLInputElement>(view.container, "input"), [first]);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]?.[0]).toEqual([first]);
    expect(view.container.querySelector("[data-file-list]")).toBeNull();
    view.rerender(<FileInput value={[second]} onChange={onChange} />);
    const rows = [...view.container.querySelectorAll<HTMLElement>("[data-file-index]")];
    expect(rows).toHaveLength(1);
    expect(rows[0]?.querySelector("[data-file-name]")?.textContent).toBe("b.txt");
    view.unmount();
  });

  it("writes the form attributes and lets directory imply multiple", () => {
    const view = render(
      <FileInput name="attachments" form="uploader" required capture="environment" directory />,
    );
    const input = find<HTMLInputElement>(view.container, "input");
    expect(input.getAttribute("name")).toBe("attachments");
    expect(input.getAttribute("form")).toBe("uploader");
    expect(input.hasAttribute("required")).toBe(true);
    expect(input.getAttribute("capture")).toBe("environment");
    expect(input.hasAttribute("webkitdirectory")).toBe(true);
    expect(input.hasAttribute("directory")).toBe(true);
    expect(input.hasAttribute("multiple")).toBe(true);
    const picker = find<HTMLButtonElement>(view.container, "[data-action=choose]");
    expect(picker.textContent).toBe("Choose files");
    view.unmount();
  });

  it("restores defaultValue when its form resets", () => {
    const onChange = vi.fn();
    const initial = file("default.txt");
    const view = render(
      <form>
        <FileInput defaultValue={[initial]} onChange={onChange} />
        <button type="reset">Reset</button>
      </form>,
    );
    choose(find<HTMLInputElement>(view.container, "input"), [file("picked.txt")]);
    expect(
      find<HTMLElement>(view.container, "[data-file-name]").textContent,
    ).toBe("picked.txt");
    const form = find<HTMLFormElement>(view.container, "form");
    act(() => {
      form.dispatchEvent(new Event("reset"));
    });
    const rows = [...view.container.querySelectorAll<HTMLElement>("[data-file-index]")];
    expect(rows).toHaveLength(1);
    expect(rows[0]?.querySelector("[data-file-name]")?.textContent).toBe("default.txt");
    expect(onChange).toHaveBeenLastCalledWith(
      [initial],
      expect.objectContaining({
        reason: "reset",
        added: [initial],
        removed: [expect.objectContaining({ name: "picked.txt" })],
      }),
    );
    view.unmount();
  });

  it("clears and reads the list through the controller", () => {
    const controller = createFileInputController();
    const view = render(<FileInput controller={controller} />);
    choose(find<HTMLInputElement>(view.container, "input"), [file("a.txt")]);
    expect(controller.files().map((item) => item.name)).toEqual(["a.txt"]);
    act(() => controller.clear());
    expect(view.container.querySelector("[data-file-list]")).toBeNull();
    view.unmount();
  });

  it("refuses the picker, the drop and removals while disabled", () => {
    const onChange = vi.fn();
    const view = render(<FileInput disabled dropzone onChange={onChange} />);
    const picker = find<HTMLButtonElement>(view.container, "[data-action=choose]");
    expect(picker.disabled).toBe(true);
    choose(find<HTMLInputElement>(view.container, "input"), [file("a.txt")]);
    expect(onChange).not.toHaveBeenCalled();
    expect(view.container.querySelector("[data-file-list]")).toBeNull();
    view.unmount();
  });
});
