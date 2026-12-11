import { describe, expect, it, vi } from "vite-plus/test";
import { createInlineEdit } from "../src/inline-edit";
import type { InlineEditCommitDetails, InlineEditEndReason, InlineEditPhase } from "../src/inline-edit";

function key(keyValue: string, init: KeyboardEventInit = {}): KeyboardEvent {
  return new KeyboardEvent("keydown", { key: keyValue, bubbles: true, cancelable: true, ...init });
}

function host(options: {
  readonly value?: string;
  readonly commit?: (id: string, text: string, details: InlineEditCommitDetails) => boolean;
  readonly escape?: "cancel" | "save";
  readonly restoreFocus?: (reason: InlineEditEndReason) => boolean;
}) {
  document.body.innerHTML = "";
  const cell = document.createElement("div");
  cell.tabIndex = 0;
  document.body.append(cell);
  cell.focus();
  const phases: InlineEditPhase[] = [];
  const edit = createInlineEdit({
    value: () => options.value ?? "alpha",
    commit: options.commit ?? (() => true),
    ...(options.escape === undefined ? {} : { escape: options.escape }),
    ...(options.restoreFocus === undefined
      ? {}
      : { restoreFocus: options.restoreFocus }),
    onChange: (phase) => phases.push(phase),
  });
  const input = document.createElement("input");
  cell.append(input);
  return { cell, edit, input, phases };
}

describe("createInlineEdit", () => {
  it("starts on Enter with the existing value and selects it", () => {
    const { edit, input } = host({});
    expect(edit.keydown(key("Enter"), "1:1")).toBe(true);
    const release = edit.bindInput(input);

    expect(edit.editing()).toBe("1:1");
    expect(input.value).toBe("alpha");
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(5);
    expect(document.activeElement).toBe(input);
    release();
  });

  it("starts on a printable key as replacement text and refuses modified keys", () => {
    const { edit, input } = host({});
    expect(edit.keydown(key("x"), "1:1")).toBe(true);
    edit.bindInput(input);
    expect(input.value).toBe("x");
    expect(input.selectionStart).toBe(1);
    edit.cancel();

    expect(edit.keydown(key("y", { ctrlKey: true }), "1:1")).toBe(false);
    expect(edit.editing()).toBeNull();
  });


  it("buffers printable keys typed before the input is bound", () => {
    const { edit, input } = host({});
    expect(edit.keydown(key("Enter"), "1:1")).toBe(true);
    expect(edit.keydown(key("a"), "1:1")).toBe(true);
    expect(edit.keydown(key("b"), "1:1")).toBe(true);
    expect(edit.keydown(key("c", { ctrlKey: true }), "1:1")).toBe(false);

    edit.bindInput(input);
    expect(input.value).toBe("alphaab");
    expect(input.selectionStart).toBe(7);
    expect(input.selectionEnd).toBe(7);
  });

  it("appends keys to a replacement draft before the input is bound", () => {
    const { edit, input } = host({});
    expect(edit.keydown(key("x"), "1:1")).toBe(true);
    expect(edit.keydown(key("y"), "1:1")).toBe(true);

    edit.bindInput(input);
    expect(input.value).toBe("xy");
    expect(input.selectionStart).toBe(2);
  });

  it("commits on Enter and closes without a request when unchanged", () => {
    const commits: string[] = [];
    const { edit, input } = host({ commit: (_id, text) => {
      commits.push(text);
      return true;
    } });
    edit.start("1:1");
    edit.bindInput(input);
    input.value = "beta";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(key("Enter"));

    expect(commits).toEqual(["beta"]);
    expect(edit.editing()).toBeNull();

    edit.start("1:1");
    edit.bindInput(input);
    input.dispatchEvent(key("Enter"));
    expect(commits).toEqual(["beta"]);
    expect(edit.editing()).toBeNull();
  });

  it("cancels on Escape by default without committing", () => {
    const commit = vi.fn(() => true);
    const { edit, input } = host({ commit });
    edit.start("1:1");
    edit.bindInput(input);
    input.value = "beta";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(key("Escape"));

    expect(commit).not.toHaveBeenCalled();
    expect(edit.editing()).toBeNull();
  });

  it("can save on Escape for hosts whose editors close without losing drafts", () => {
    const commits: string[] = [];
    const { edit, input } = host({
      escape: "save",
      commit: (_id, text) => {
        commits.push(text);
        return true;
      },
    });
    edit.start("1:1");
    edit.bindInput(input);
    input.value = "beta";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(key("Escape"));

    expect(commits).toEqual(["beta"]);
    expect(edit.editing()).toBeNull();
  });

  it("keeps a refused commit open and exposes the rejection", () => {
    const { edit, input, phases } = host({ commit: () => false });
    edit.start("1:1");
    edit.bindInput(input);
    input.value = "beta";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(key("Enter"));

    expect(edit.editing()).toBe("1:1");
    const phase = phases.at(-1);
    expect(phase?.kind).toBe("editing");
    if (phase?.kind === "editing") expect(phase.rejected).toBe(true);
  });

  it("lets the host own Tab navigation focus", () => {
    const details: InlineEditCommitDetails[] = [];
    const { edit, input } = host({
      restoreFocus: () => false,
      commit: (_id, _text, detail) => {
        details.push(detail);
        return true;
      },
    });
    edit.start("1:1");
    edit.bindInput(input);
    input.value = "beta";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(key("Tab", { shiftKey: true }));

    expect(details).toHaveLength(1);
    expect(details[0]?.reason).toBe("tab-key");
    expect(details[0]?.event).toBeInstanceOf(KeyboardEvent);
    expect((details[0]?.event as KeyboardEvent).shiftKey).toBe(true);
    expect(edit.editing()).toBeNull();
  });
});
