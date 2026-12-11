import { describe, expect, it, vi } from "vite-plus/test";
import { createInlineEdit, plaintextEditAdapter } from "../src/inline-edit";
import type {
  InlineEditCommitDetails,
  InlineEditElementAdapter,
  InlineEditEndReason,
  InlineEditNavigationDetails,
  InlineEditPhase,
} from "../src/inline-edit";

function key(keyValue: string, init: KeyboardEventInit = {}): KeyboardEvent {
  return new KeyboardEvent("keydown", { key: keyValue, bubbles: true, cancelable: true, ...init });
}

function host(options: {
  readonly value?: string;
  readonly commit?: (id: string, text: string, details: InlineEditCommitDetails) => boolean | Promise<boolean>;
  readonly escape?: "cancel" | "save";
  readonly adapter?: InlineEditElementAdapter;
  readonly navigate?: (id: string, details: InlineEditNavigationDetails) => void;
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
    ...(options.adapter === undefined ? {} : { adapter: options.adapter }),
    ...(options.navigate === undefined ? {} : { navigate: options.navigate }),
    ...(options.restoreFocus === undefined
      ? {}
      : { restoreFocus: options.restoreFocus }),
    onChange: (phase) => phases.push(phase),
  });
  const input = document.createElement("input");
  cell.append(input);
  return { cell, edit, input, phases };
}

function editableHost(options: {
  readonly value?: string;
  readonly commit?: (id: string, text: string, details: InlineEditCommitDetails) => boolean | Promise<boolean>;
  readonly escape?: "cancel" | "save";
  readonly draftUndo?: boolean;
  readonly arrowNavigation?: boolean;
  readonly navigate?: (id: string, details: InlineEditNavigationDetails) => void;
  readonly restoreFocus?: (reason: InlineEditEndReason) => boolean;
}) {
  const result = host({
    ...(options.value === undefined ? {} : { value: options.value }),
    ...(options.commit === undefined ? {} : { commit: options.commit }),
    ...(options.escape === undefined ? {} : { escape: options.escape }),
    ...(options.navigate === undefined ? {} : { navigate: options.navigate }),
    ...(options.restoreFocus === undefined ? {} : { restoreFocus: options.restoreFocus }),
    adapter: plaintextEditAdapter({
      ...(options.draftUndo === undefined ? {} : { draftUndo: options.draftUndo }),
      ...(options.arrowNavigation === undefined ? {} : { arrowNavigation: options.arrowNavigation }),
    }),
  });
  const editable = document.createElement("div");
  editable.setAttribute("contenteditable", "plaintext-only");
  result.cell.append(editable);
  return { ...result, editable };
}

function collapseCaret(node: Node, offset: number): void {
  const document = node.ownerDocument;
  if (document === null) return;
  document.getSelection()?.setBaseAndExtent(node, offset, node, offset);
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
    const event = details[0]?.event;
    expect(event).toBeInstanceOf(KeyboardEvent);
    if (event instanceof KeyboardEvent) expect(event.shiftKey).toBe(true);
    expect(edit.editing()).toBeNull();
  });

  it("reports directional navigation for an unchanged draft without committing", () => {
    const commits: string[] = [];
    const navigations: InlineEditNavigationDetails[] = [];
    const { edit, input } = host({
      commit: (_id, text) => {
        commits.push(text);
        return true;
      },
      navigate: (_id, details) => navigations.push(details),
    });
    edit.start("1:1");
    edit.bindInput(input);
    input.dispatchEvent(key("Tab", { shiftKey: true }));

    expect(commits).toHaveLength(0);
    expect(navigations).toHaveLength(1);
    expect(navigations[0]?.reason).toBe("tab-key");
    const event = navigations[0]?.event;
    expect(event).toBeInstanceOf(KeyboardEvent);
    if (event instanceof KeyboardEvent) expect(event.shiftKey).toBe(true);
    expect(edit.editing()).toBeNull();
  });

  it("binds a plaintext-only editor with its text selected", () => {
    const { edit, editable } = editableHost({});
    edit.start("1:1");
    edit.bindInput(editable);

    expect(editable.textContent).toBe("alpha");
    expect(document.activeElement).toBe(editable);
    expect(document.getSelection()?.toString()).toBe("alpha");
  });

  it("places a typed draft caret at the end of a plaintext-only editor", () => {
    const { edit, editable } = editableHost({});
    expect(edit.keydown(key("x"), "1:1")).toBe(true);
    edit.bindInput(editable);

    expect(editable.textContent).toBe("x");
    const selection = document.getSelection();
    expect(selection?.isCollapsed).toBe(true);
    expect(selection?.anchorNode).toBe(editable);
    expect(selection?.anchorOffset).toBe(1);
  });

  it("commits plaintext-only text on Enter", () => {
    const commits: string[] = [];
    const { edit, editable } = editableHost({
      commit: (_id, text) => {
        commits.push(text);
        return true;
      },
    });
    edit.start("1:1");
    edit.bindInput(editable);
    editable.textContent = "beta";
    editable.dispatchEvent(new Event("input", { bubbles: true }));
    editable.dispatchEvent(key("Enter"));

    expect(commits).toEqual(["beta"]);
    expect(edit.editing()).toBeNull();
  });

  it("reverts a draft with Mod+Z when draft undo is enabled", () => {
    const { edit, editable } = editableHost({ draftUndo: true });
    edit.start("1:1");
    edit.bindInput(editable);
    editable.textContent = "beta";
    editable.dispatchEvent(new Event("input", { bubbles: true }));

    editable.dispatchEvent(key("z", { ctrlKey: true }));
    expect(editable.textContent).toBe("alpha");
    expect(edit.editing()).toBe("1:1");
    expect(edit.phase()).toMatchObject({ draft: "alpha" });

    editable.textContent = "beta";
    editable.dispatchEvent(new Event("input", { bubbles: true }));
    editable.dispatchEvent(key("z", { ctrlKey: true, shiftKey: true }));
    expect(editable.textContent).toBe("beta");
  });

  it("keeps Shift+Enter inside a plaintext editor", () => {
    const commits: string[] = [];
    const { edit, editable } = editableHost({
      commit: (_id, text) => {
        commits.push(text);
        return true;
      },
    });
    edit.start("1:1");
    edit.bindInput(editable);
    editable.dispatchEvent(key("Enter", { shiftKey: true }));

    expect(commits).toHaveLength(0);
    expect(edit.editing()).toBe("1:1");
  });

  it("saves vertical arrows for host navigation when enabled", () => {
    const details: InlineEditCommitDetails[] = [];
    const { edit, editable } = editableHost({
      arrowNavigation: true,
      commit: (_id, _text, detail) => {
        details.push(detail);
        return true;
      },
    });
    edit.start("1:1");
    edit.bindInput(editable);
    editable.textContent = "beta";
    editable.dispatchEvent(new Event("input", { bubbles: true }));
    editable.dispatchEvent(key("ArrowUp"));

    expect(details[0]?.reason).toBe("arrow-up-key");
    expect(edit.editing()).toBeNull();

    edit.start("1:1");
    edit.bindInput(editable);
    editable.textContent = "gamma";
    editable.dispatchEvent(new Event("input", { bubbles: true }));
    editable.dispatchEvent(key("ArrowDown"));
    expect(details[1]?.reason).toBe("arrow-down-key");
  });

  it("saves horizontal arrows only at plaintext caret boundaries", () => {
    const details: InlineEditCommitDetails[] = [];
    const { edit, editable } = editableHost({
      arrowNavigation: true,
      commit: (_id, _text, detail) => {
        details.push(detail);
        return true;
      },
    });
    edit.start("1:1");
    edit.bindInput(editable);
    editable.textContent = "beta";
    editable.dispatchEvent(new Event("input", { bubbles: true }));
    const text = editable.firstChild;
    expect(text).not.toBeNull();
    if (text === null) return;
    collapseCaret(text, 2);

    editable.dispatchEvent(key("ArrowLeft"));
    expect(details).toHaveLength(0);
    expect(edit.editing()).toBe("1:1");

    collapseCaret(text, 0);
    editable.dispatchEvent(key("ArrowLeft"));
    expect(details[0]?.reason).toBe("arrow-left-key");
    expect(edit.editing()).toBeNull();

    edit.start("1:1");
    edit.bindInput(editable);
    editable.textContent = "beta";
    editable.dispatchEvent(new Event("input", { bubbles: true }));
    const nextText = editable.firstChild;
    if (nextText === null) return;
    collapseCaret(nextText, 4);
    editable.dispatchEvent(key("ArrowRight"));
    expect(details[1]?.reason).toBe("arrow-right-key");
  });

  it("leaves Mod+Z alone when draft undo is disabled", () => {
    const { edit, editable } = editableHost({});
    edit.start("1:1");
    edit.bindInput(editable);
    editable.textContent = "beta";
    editable.dispatchEvent(new Event("input", { bubbles: true }));

    const event = key("z", { ctrlKey: true });
    editable.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(editable.textContent).toBe("beta");
    expect(edit.phase()).toMatchObject({ draft: "beta" });
  });

  it("does not navigate when a changed plaintext arrow commit is refused", () => {
    const navigations: InlineEditNavigationDetails[] = [];
    const { edit, editable } = editableHost({
      arrowNavigation: true,
      commit: () => false,
      navigate: (_id, details) => navigations.push(details),
    });
    edit.start("1:1");
    edit.bindInput(editable);
    editable.textContent = "beta";
    editable.dispatchEvent(new Event("input", { bubbles: true }));
    editable.dispatchEvent(key("ArrowDown"));

    expect(navigations).toHaveLength(0);
    expect(edit.editing()).toBe("1:1");
    expect(edit.phase()).toMatchObject({ rejected: true });
  });

  it("navigates a changed plaintext arrow only after an async commit is accepted", async () => {
    const navigations: InlineEditNavigationDetails[] = [];
    let resolveCommit: ((accepted: boolean) => void) | undefined;
    const { edit, editable } = editableHost({
      arrowNavigation: true,
      commit: () => new Promise<boolean>((resolve) => {
        resolveCommit = resolve;
      }),
      navigate: (_id, details) => navigations.push(details),
    });
    edit.start("1:1");
    edit.bindInput(editable);
    editable.textContent = "beta";
    editable.dispatchEvent(new Event("input", { bubbles: true }));
    editable.dispatchEvent(key("ArrowDown", { shiftKey: false }));

    expect(navigations).toHaveLength(0);
    expect(edit.editing()).toBe("1:1");
    resolveCommit?.(true);
    await Promise.resolve();

    expect(navigations).toHaveLength(1);
    expect(navigations[0]?.reason).toBe("arrow-down-key");
    expect(edit.editing()).toBeNull();
  });

  it("leaves modified plaintext arrows to text editing", () => {
    const navigations: InlineEditNavigationDetails[] = [];
    const { edit, editable } = editableHost({
      arrowNavigation: true,
      navigate: (_id, details) => navigations.push(details),
    });
    edit.start("1:1");
    edit.bindInput(editable);
    editable.dispatchEvent(key("ArrowDown", { shiftKey: true }));
    editable.dispatchEvent(key("ArrowUp", { ctrlKey: true }));

    expect(navigations).toHaveLength(0);
    expect(edit.editing()).toBe("1:1");
  });

  it("reports unchanged plaintext arrows without committing", () => {
    const commits: string[] = [];
    const navigations: InlineEditNavigationDetails[] = [];
    const { edit, editable } = editableHost({
      arrowNavigation: true,
      commit: (_id, text) => {
        commits.push(text);
        return true;
      },
      navigate: (_id, details) => navigations.push(details),
    });
    edit.start("1:1");
    edit.bindInput(editable);
    editable.dispatchEvent(key("ArrowDown"));

    expect(commits).toHaveLength(0);
    expect(navigations[0]?.reason).toBe("arrow-down-key");
    expect(edit.editing()).toBeNull();
  });

  it("rejects an editable element that is not plaintext-only", () => {
    const { edit, cell } = editableHost({});
    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    cell.append(editable);
    edit.start("1:1");

    expect(() => edit.bindInput(editable)).toThrow(TypeError);
  });
});
