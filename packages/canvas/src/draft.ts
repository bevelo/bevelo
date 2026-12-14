// The gesture draft: tool writes during a pointer gesture stay local until the gesture ends.
//
// A drag moves its elements on every pointer move. Written straight to a collaborative document,
// each move is an operation every replica receives, keeps in its history and counts against the
// document's size, and a cancelled drag adds more operations to put the elements back. The draft
// sits between the tool layer and the host's document instead:
//
// - Between `begin` and `commit`, `set` is recorded here and not passed on. Reads (`get`, `list`)
//   return the host's elements with the recorded fields applied, so the engine paints the gesture
//   as it happens.
// - `commit` writes each recorded field whose final value differs from what the host's document
//   holds now. A drag of n elements is at most 2n writes however long it lasted, and a gesture
//   that ends where it began writes nothing.
// - `discard` drops the record. A cancelled gesture writes nothing.
// - `insert` and `delete` are passed on at once, gesture or not: they are single operations, and
//   a tool that creates an element on release has nothing to coalesce. Deleting an element drops
//   its recorded fields.
// - Outside a gesture, `set` is passed on at once.
//
// What other people see while a gesture is in progress is the host's business: `onPending` reports
// the recorded fields after every change, so a host can publish them on its presence channel and
// a collaborator can paint the same preview without a document write.
//
// @experimental — may change in any minor release.

import { notifyListeners } from "@bevelo/runtime/store";
import { intersectRects } from "./surface";
import type { Rect } from "./surface";
import { readField, withField } from "./fields";
import { compareOrder } from "./order";
import type { CanvasChange, CanvasEditableDocument, CanvasElement } from "./types";

/** The recorded fields of one element: field name to the value the gesture last wrote. */
export type DraftFields = ReadonlyMap<string, unknown>;

/** What {@link createDraftDocument} takes. */
export interface DraftDocumentOptions<T extends CanvasElement> {
  /** The host's document. The draft reads it and writes to it on commit. */
  readonly document: CanvasEditableDocument<T>;
  /** Called after every change to the recorded fields, and with an empty map when they clear. */
  readonly onPending?: (pending: ReadonlyMap<string, DraftFields>) => void;
}

/** A document view with a gesture boundary. */
export interface DraftDocument<T extends CanvasElement> {
  /** The view the engine and tools read and write. */
  readonly document: CanvasEditableDocument<T>;
  /** Starts recording. A gesture already in progress is committed first. */
  begin(): void;
  /** Ends the gesture, writing each recorded field that differs from the host's value. */
  commit(): void;
  /** Ends the gesture, dropping what it recorded. */
  discard(): void;
  /** Whether a gesture is in progress. */
  active(): boolean;
  /** The recorded fields, by element id. */
  pending(): ReadonlyMap<string, DraftFields>;
  /** Stops listening to the host's document. Terminal. */
  destroy(): void;
}

/** Creates a draft over a host document. */
export function createDraftDocument<T extends CanvasElement>(options: DraftDocumentOptions<T>): DraftDocument<T> {
  const base = options.document;
  const recorded = new Map<string, Map<string, unknown>>();
  const listeners = new Set<(change: CanvasChange) => void>();
  let recording = false;
  let destroyed = false;

  const emit = (change: CanvasChange): void => {
    if (change.ids.length === 0) return;
    notifyListeners(listeners, change);
  };

  const notifyPending = (): void => {
    options.onPending?.(recorded);
  };

  /** The host's element with the recorded fields applied. */
  const patched = (element: T): T => {
    const fields = recorded.get(element.id);
    if (fields === undefined) return element;
    let next = element;
    for (const [field, value] of fields) next = withField(next, field, value);
    return next;
  };

  // Host changes are forwarded unchanged. A removed element's record is dropped, because there is
  // nothing left to write it to.
  const unsubscribe = base.subscribe((change) => {
    if (change.kind === "remove") {
      let dropped = false;
      for (const id of change.ids) dropped = recorded.delete(id) || dropped;
      if (dropped) notifyPending();
    }
    emit(change);
  });

  /** Ends the gesture: forgets the record and tells the engine the recorded elements changed. */
  const clear = (): string[] => {
    const ids = [...recorded.keys()];
    recorded.clear();
    recording = false;
    if (ids.length > 0) notifyPending();
    return ids;
  };

  const document: CanvasEditableDocument<T> = {
    list(rect: Rect): readonly T[] {
      if (recorded.size === 0) return base.list(rect);
      const found = base.list(rect).map(patched);
      // An element the gesture moved into `rect` is not in the host's answer, which is by the
      // host's own box. It is added here; one moved out may stay, because a superset is allowed.
      const seen = new Set<string>();
      for (let i = 0; i < found.length; i += 1) seen.add(found[i]!.id);
      let added = false;
      for (const id of recorded.keys()) {
        if (seen.has(id)) continue;
        const element = base.get(id);
        if (element === undefined) continue;
        const next = patched(element);
        if (intersectRects(next.bounds, rect) !== undefined) {
          found.push(next);
          added = true;
        }
      }
      if (!added) return found;
      return found.sort(compareOrder);
    },
    get(id: string): T | undefined {
      const element = base.get(id);
      return element === undefined ? undefined : patched(element);
    },
    has(id: string): boolean {
      return base.has(id);
    },
    set(id: string, field: string, value: unknown): void {
      if (!recording) {
        base.set(id, field, value);
        return;
      }
      if (!base.has(id)) return;
      let fields = recorded.get(id);
      if (fields === undefined) {
        fields = new Map();
        recorded.set(id, fields);
      }
      if (fields.has(field) && Object.is(fields.get(field), value)) return;
      fields.set(field, value);
      notifyPending();
      emit({ kind: "change", ids: [id] });
    },
    subscribe(listener: (change: CanvasChange) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    insert(element: T): void {
      base.insert(element);
    },
    delete(id: string): void {
      if (recorded.delete(id)) notifyPending();
      base.delete(id);
    },
  };

  const commit = (): void => {
    if (!recording) return;
    // The record is copied and cleared before writing, so the host's change events read the
    // host's values and not a patch on top of them.
    const writes = [...recorded.entries()];
    const ids = clear();
    for (const [id, fields] of writes) {
      const element = base.get(id);
      if (element === undefined) continue;
      for (const [field, value] of fields) {
        if (!Object.is(readField(element, field), value)) base.set(id, field, value);
      }
    }
    // An element whose recorded fields all matched the host's had no host write and so no host
    // change event; the engine still has to repaint where the preview was.
    emit({ kind: "change", ids: ids.filter((id) => base.has(id)) });
  };

  const discard = (): void => {
    if (!recording) return;
    const ids = clear();
    emit({ kind: "change", ids: ids.filter((id) => base.has(id)) });
  };

  return {
    document,
    begin(): void {
      if (destroyed) return;
      if (recording) commit();
      recording = true;
    },
    commit,
    discard,
    active: () => recording,
    pending: () => recorded,
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      recorded.clear();
      recording = false;
      unsubscribe();
      listeners.clear();
    },
  };
}
