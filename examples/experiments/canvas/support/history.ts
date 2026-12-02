// An undo history over a memory document, for the example boards.
//
// The canvas package keeps no history: undo belongs to the document layer. This is the smallest
// document layer that shows how the package's write rules make undo simple. The session writes a
// whole gesture in one synchronous block on release, and a keyboard action writes in one block too,
// so every write made before the next microtask is one step. A step records the inverse of each
// write: the previous value of a field, a delete for an insert, and the element itself for a delete.
//
// It patches the document in place, so the session, the renderer and the readouts keep the one
// object they already hold.

import { readField } from "@bevelo/canvas";
import type { CanvasElement, MemoryDocument } from "@bevelo/canvas";

type Inverse<E> =
  | { readonly kind: "set"; readonly id: string; readonly field: string; readonly value: unknown }
  | { readonly kind: "delete"; readonly id: string }
  | { readonly kind: "insert"; readonly element: E };

/** What {@link attachHistory} returns. */
export interface History {
  undo(): boolean;
  redo(): boolean;
  /** Forgets every step, e.g. after a reset. */
  clear(): void;
  canUndo(): boolean;
  canRedo(): boolean;
}

/** Records every write to the document as undoable steps. */
export function attachHistory<E extends CanvasElement>(document: MemoryDocument<E>): History {
  const base = { set: document.set.bind(document), insert: document.insert.bind(document), delete: document.delete.bind(document) };
  const undone: Inverse<E>[][] = [];
  const redone: Inverse<E>[][] = [];
  let open: Inverse<E>[] | undefined;
  // While replaying a step, the writes are recorded into the opposite stack instead.
  let replaying = false;

  const record = (inverse: Inverse<E>): void => {
    if (replaying) {
      open?.push(inverse);
      return;
    }
    if (open === undefined) {
      open = [];
      undone.push(open);
      redone.length = 0;
      queueMicrotask(() => {
        open = undefined;
      });
    }
    open.push(inverse);
  };

  document.set = (id, field, value) => {
    const element = document.get(id);
    if (element !== undefined && !Object.is(readField(element, field), value)) {
      record({ kind: "set", id, field, value: readField(element, field) });
    }
    base.set(id, field, value);
  };
  document.insert = (element) => {
    base.insert(element);
    record({ kind: "delete", id: element.id });
  };
  document.delete = (id) => {
    const element = document.get(id);
    if (element !== undefined) record({ kind: "insert", element });
    base.delete(id);
  };

  /** Applies a step's inverses in reverse, collecting their own inverses as the opposite step. */
  const replay = (step: Inverse<E>[]): Inverse<E>[] => {
    const opposite: Inverse<E>[] = [];
    const saved = open;
    open = opposite;
    replaying = true;
    try {
      for (const inverse of [...step].reverse()) {
        if (inverse.kind === "set") document.set(inverse.id, inverse.field, inverse.value);
        else if (inverse.kind === "delete") document.delete(inverse.id);
        else document.insert(inverse.element);
      }
    } finally {
      replaying = false;
      open = saved;
    }
    return opposite;
  };

  return {
    undo() {
      const step = undone.pop();
      if (step === undefined) return false;
      redone.push(replay(step));
      return true;
    },
    redo() {
      const step = redone.pop();
      if (step === undefined) return false;
      undone.push(replay(step));
      return true;
    },
    clear() {
      undone.length = 0;
      redone.length = 0;
      open = undefined;
    },
    canUndo: () => undone.length > 0,
    canRedo: () => redone.length > 0,
  };
}
