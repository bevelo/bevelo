// Ninth composition proof: a spreadsheet-like grid nobody ships. bindGridFocus
// owns movement outside the editor, createInlineEdit owns the editing session,
// and the host owns only the cells, values and save decision.

import { bindGridFocus, createInlineEdit } from "@ui-kit/core";
import type { InlineEditBinding, InlineEditCommitDetails } from "@ui-kit/core";
import { afterEach, describe, expect, it } from "vite-plus/test";

const IDS = ["a1", "b1", "c1", "a2", "b2", "c2"] as const;
type CellId = (typeof IDS)[number];

type Commit = (id: string, text: string, details: InlineEditCommitDetails) => boolean | Promise<boolean>;

function key(target: Element, keyName: string, init: KeyboardEventInit = {}): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true, ...init }));
}

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

function renderGrid(commit?: Commit, disabled?: (id: string) => boolean): {
  readonly root: HTMLElement;
  readonly edit: InlineEditBinding;
  readonly commits: readonly { readonly id: string; readonly text: string; readonly reason: string }[];
  readonly cell: (id: CellId) => HTMLElement;
  readonly input: () => HTMLInputElement;
} {
  const root = document.createElement("div");
  root.setAttribute("role", "grid");
  root.setAttribute("aria-label", "Budget");
  const values = new Map<string, string>(IDS.map((id) => [id, `${id}-old`]));
  const cells = new Map<CellId, HTMLElement>();
  const commits: { readonly id: string; readonly text: string; readonly reason: string }[] = [];

  for (const id of IDS) {
    const cell = document.createElement("div");
    cell.setAttribute("role", "gridcell");
    cell.textContent = values.get(id) ?? "";
    cells.set(id, cell);
    root.append(cell);
  }
  document.body.append(root);

  let edit: InlineEditBinding;
  let releaseEditor: (() => void) | undefined;

  const render = (): void => {
    const phase = edit.phase();
    const editing = edit.editing();
    for (const [id, cell] of cells) {
      const input = cell.querySelector("input");
      if (editing === id) {
        cell.setAttribute("data-editing", "");
        if (phase.kind === "editing" && phase.rejected) {
          cell.setAttribute("data-rejected", "");
        } else {
          cell.removeAttribute("data-rejected");
        }
        if (input === null) {
          cell.textContent = "";
          const editor = document.createElement("input");
          editor.setAttribute("aria-label", `Edit ${id}`);
          cell.append(editor);
          releaseEditor = edit.bindInput(editor);
        }
        continue;
      }
      cell.removeAttribute("data-editing");
      cell.removeAttribute("data-rejected");
      if (input !== null) {
        releaseEditor?.();
        releaseEditor = undefined;
      }
      const text = values.get(id) ?? "";
      if (cell.textContent !== text) {
        cell.textContent = text;
      }
    }
  };

  const save: Commit = commit ?? ((id, text, details) => {
    commits.push({ id, text, reason: details.reason });
    if (text.trim() === "") return false;
    values.set(id, text);
    return true;
  });

  edit = createInlineEdit({
    value: (id) => values.get(id) ?? "",
    commit: save,
    ...(disabled === undefined ? {} : { disabled }),
    onChange: render,
  });

  for (const [id, cell] of cells) {
    cell.addEventListener("keydown", (event) => {
      edit.keydown(event, id);
    });
    cell.addEventListener("dblclick", (event) => {
      edit.dblclick(event, id);
    });
  }

  const grid = bindGridFocus(root, {
    cellSelector: '[role="gridcell"]',
    columns: () => 3,
  });
  grid.refresh();
  render();

  return {
    root,
    edit,
    commits,
    cell: (id) => {
      const cell = cells.get(id);
      if (cell === undefined) throw new Error(`missing cell ${id}`);
      return cell;
    },
    input: () => {
      const input = root.querySelector("input");
      if (!(input instanceof HTMLInputElement)) throw new Error("missing editor input");
      return input;
    },
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("inline-edit composition", () => {
  it("grid arrows move focus while no editor is open", () => {
    const { cell } = renderGrid();
    const first = cell("a1");
    first.focus();
    key(first, "ArrowRight");
    expect(document.activeElement).toBe(cell("b1"));
  });

  it("typing replaces the value, focuses the editor, and arrows stay in the editor", () => {
    const { cell, edit, input } = renderGrid();
    const first = cell("a1");
    first.focus();
    key(first, "N");

    expect(edit.editing()).toBe("a1");
    expect(input().value).toBe("N");
    expect(document.activeElement).toBe(input());
    expect(input().selectionStart).toBe(1);

    key(input(), "ArrowRight");
    expect(document.activeElement).toBe(input());
    expect(input().value).toBe("N");
  });

  it("Enter saves through the host, closes, and focus returns to the cell", async () => {
    const { cell, edit, input, commits } = renderGrid();
    const first = cell("a1");
    first.focus();
    key(first, "F2");

    input().value = "Rent";
    input().dispatchEvent(new Event("input"));
    key(input(), "Enter");

    expect(commits).toEqual([{ id: "a1", text: "Rent", reason: "enter-key" }]);
    expect(edit.editing()).toBeNull();
    expect(first.textContent).toBe("Rent");
    await flush();
    expect(document.activeElement).toBe(first);
    key(first, "ArrowRight");
    expect(document.activeElement).toBe(cell("b1"));
  });

  it("double-click starts with the existing text selected", () => {
    const { cell, edit, input } = renderGrid();
    cell("a1").dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }));

    expect(edit.editing()).toBe("a1");
    expect(input().value).toBe("a1-old");
    expect(input().selectionStart).toBe(0);
    expect(input().selectionEnd).toBe("a1-old".length);
  });

  it("a disabled cell does not edit, while the grid still owns navigation", () => {
    const { cell, edit } = renderGrid(undefined, (id) => id === "a1");
    const first = cell("a1");
    first.focus();

    key(first, "F2");
    key(first, "N");
    first.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
    expect(edit.editing()).toBeNull();
    expect(first.querySelector("input")).toBeNull();

    key(first, "ArrowRight");
    expect(document.activeElement).toBe(cell("b1"));
  });

  it("an unchanged save closes without asking the host to commit", () => {
    const { cell, edit, input, commits } = renderGrid();
    cell("a1").focus();
    key(cell("a1"), "F2");
    key(input(), "Enter");
    expect(commits).toEqual([]);
    expect(edit.editing()).toBeNull();
  });

  it("Escape cancels without saving and restores the shown value", async () => {
    const { cell, edit, input, commits } = renderGrid();
    const first = cell("a1");
    first.focus();
    key(first, "F2");
    input().value = "Discard me";
    input().dispatchEvent(new Event("input"));
    key(input(), "Escape");

    expect(commits).toEqual([]);
    expect(edit.editing()).toBeNull();
    expect(first.textContent).toBe("a1-old");
    await flush();
    expect(document.activeElement).toBe(first);
  });

  it("a refused save keeps the editor open, and typing clears the rejection", () => {
    const { cell, edit, input, commits } = renderGrid();
    cell("a1").focus();
    key(cell("a1"), "F2");
    input().value = "";
    input().dispatchEvent(new Event("input"));
    key(input(), "Enter");

    expect(commits).toEqual([{ id: "a1", text: "", reason: "enter-key" }]);
    expect(edit.editing()).toBe("a1");
    const refused = edit.phase();
    expect(refused.kind === "editing" && refused.rejected).toBe(true);
    expect(cell("a1").hasAttribute("data-rejected")).toBe(true);

    input().value = "Rent";
    input().dispatchEvent(new Event("input"));
    const correcting = edit.phase();
    expect(correcting.kind === "editing" && correcting.rejected).toBe(false);
    key(input(), "Enter");
    expect(edit.editing()).toBeNull();
    expect(cell("a1").textContent).toBe("Rent");
  });

  it("focus-out saves without pulling focus back", async () => {
    const { cell, edit, input } = renderGrid();
    cell("a1").focus();
    key(cell("a1"), "F2");
    input().value = "Rent";
    input().dispatchEvent(new Event("input"));

    input().dispatchEvent(new FocusEvent("focusout"));
    const next = cell("b1");
    next.focus();
    expect(edit.editing()).toBeNull();
    await flush();
    expect(document.activeElement).toBe(next);
  });

  it("an async focus-out save does not resurrect focus when nothing else took it", async () => {
    let resolveSave: ((accepted: boolean) => void) | undefined;
    const pending = new Promise<boolean>((resolve) => {
      resolveSave = resolve;
    });
    const { cell, edit, input } = renderGrid(() => pending);
    cell("a1").focus();
    key(cell("a1"), "F2");
    input().value = "Rent";
    input().dispatchEvent(new Event("input"));

    input().blur();
    input().dispatchEvent(new FocusEvent("focusout"));
    resolveSave?.(true);
    await flush();
    expect(edit.editing()).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it("an async commit stays open until it settles and does not duplicate the save", async () => {
    let calls = 0;
    let resolveSave: ((accepted: boolean) => void) | undefined;
    const pending = new Promise<boolean>((resolve) => {
      resolveSave = resolve;
    });
    const { cell, edit, input } = renderGrid(() => {
      calls += 1;
      return pending;
    });
    const first = cell("a1");
    first.focus();
    key(first, "F2");
    input().value = "Rent";
    input().dispatchEvent(new Event("input"));

    key(input(), "Enter");
    key(input(), "Enter");
    expect(calls).toBe(1);
    expect(edit.editing()).toBe("a1");
    expect(input().readOnly).toBe(true);

    resolveSave?.(true);
    await flush();
    expect(edit.editing()).toBeNull();
    expect(document.activeElement).toBe(first);
  });

  it("Tab saves and lets the host move focus onward without the editor stealing it back", async () => {
    let root: HTMLElement | undefined;
    const harness = renderGrid((_id, _text, details) => {
      if (details.reason === "tab-key") {
        const next = root?.querySelectorAll<HTMLElement>('[role="gridcell"]')[1];
        next?.focus();
      }
      return true;
    });
    root = harness.root;
    harness.cell("a1").focus();
    key(harness.cell("a1"), "F2");
    harness.input().value = "Rent";
    harness.input().dispatchEvent(new Event("input"));

    key(harness.input(), "Tab");
    expect(harness.edit.editing()).toBeNull();
    await flush();
    expect(document.activeElement).toBe(harness.cell("b1"));
  });

  it("an answer for a cancelled save cannot close a later edit", async () => {
    const saves: ((accepted: boolean) => void)[] = [];
    const { cell, edit, input } = renderGrid(() => new Promise<boolean>((resolve) => {
      saves.push(resolve);
    }));
    const first = cell("a1");
    first.focus();
    key(first, "F2");
    input().value = "First attempt";
    input().dispatchEvent(new Event("input"));
    key(input(), "Enter");
    key(input(), "Escape");
    await flush();

    key(first, "F2");
    input().value = "Second attempt";
    input().dispatchEvent(new Event("input"));
    key(input(), "Enter");
    saves[0]?.(true);
    await flush();
    expect(edit.editing()).toBe("a1");

    saves[1]?.(true);
    await flush();
    expect(edit.editing()).toBeNull();
  });

  it("a refused async keyboard save brings focus back to the editor", async () => {
    let resolveSave: ((accepted: boolean) => void) | undefined;
    const pending = new Promise<boolean>((resolve) => {
      resolveSave = resolve;
    });
    const { cell, input } = renderGrid(() => pending);
    cell("a1").focus();
    key(cell("a1"), "F2");
    input().value = "Rent";
    input().dispatchEvent(new Event("input"));
    key(input(), "Enter");
    expect(input().readOnly).toBe(true);

    cell("b1").focus();
    resolveSave?.(false);
    await flush();
    expect(input().readOnly).toBe(false);
    expect(document.activeElement).toBe(input());
  });
});
