// The gesture draft: writes between begin and commit are applied to reads at once and written to
// the host's document once, as the fields that ended different. A discard writes nothing.

import { describe, expect, it, vi } from "vite-plus/test";
import { createDraftDocument } from "../src/draft";
import type { DraftFields } from "../src/draft";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
import { box } from "./support/recorder";

function setup(elements: MemoryElement[] = [{ id: "a", order: "a", bounds: box(0, 0, 10, 10), colour: "red" }]) {
  const document = memoryDocument<MemoryElement>({ elements });
  const set = vi.spyOn(document, "set");
  const pending: Array<ReadonlyMap<string, DraftFields>> = [];
  const draft = createDraftDocument<MemoryElement>({
    document,
    onPending: (map) => pending.push(new Map([...map].map(([id, fields]) => [id, new Map(fields)]))),
  });
  return { document, set, draft, view: draft.document, pending };
}

describe("canvas: gesture draft", () => {
  it("passes a write straight through outside a gesture", () => {
    const { view, set, document } = setup();
    view.set("a", "x", 5);
    expect(set).toHaveBeenCalledWith("a", "x", 5);
    expect(document.get("a")?.bounds.x).toBe(5);
  });

  it("applies gesture writes to reads and holds them back from the host", () => {
    const { draft, view, set, document } = setup();
    draft.begin();
    view.set("a", "x", 5);
    view.set("a", "x", 9);
    expect(view.get("a")?.bounds).toEqual(box(9, 0, 10, 10));
    expect(document.get("a")?.bounds).toEqual(box(0, 0, 10, 10));
    expect(set).not.toHaveBeenCalled();
  });

  it("commits one write per field that ended different", () => {
    const { draft, view, set } = setup();
    draft.begin();
    for (let x = 1; x <= 20; x++) view.set("a", "x", x);
    view.set("a", "y", 3);
    view.set("a", "y", 0); // back where it started
    draft.commit();
    expect(set.mock.calls).toEqual([["a", "x", 20]]);
  });

  it("discards a gesture without a write", () => {
    const { draft, view, set, document } = setup();
    draft.begin();
    view.set("a", "x", 5);
    draft.discard();
    expect(set).not.toHaveBeenCalled();
    expect(view.get("a")?.bounds).toEqual(box(0, 0, 10, 10));
    expect(document.get("a")?.bounds).toEqual(box(0, 0, 10, 10));
  });

  it("lists an element the gesture moved into a rect the host would not list it for", () => {
    const { draft, view } = setup();
    draft.begin();
    view.set("a", "x", 500);
    expect(view.list(box(495, 0, 20, 20)).map((element) => element.id)).toEqual(["a"]);
  });

  it("keeps a remote write to a field the gesture did not touch", () => {
    const { draft, view, document } = setup();
    draft.begin();
    view.set("a", "x", 5);
    document.set("a", "width", 40); // another replica, mid-gesture
    expect(view.get("a")?.bounds).toEqual(box(5, 0, 40, 10));
    draft.commit();
    expect(document.get("a")?.bounds).toEqual(box(5, 0, 40, 10));
  });

  it("reports a gesture write as a change after it is readable", () => {
    const { draft, view } = setup();
    const seen: number[] = [];
    view.subscribe(() => seen.push(view.get("a")?.bounds.x ?? Number.NaN));
    draft.begin();
    view.set("a", "x", 7);
    expect(seen).toEqual([7]);
  });

  it("passes inserts and deletes through at once, and a delete drops the element's record", () => {
    const { draft, view, document, set } = setup();
    draft.begin();
    view.set("a", "x", 5);
    view.insert({ id: "b", order: "b", bounds: box(0, 0, 1, 1) });
    expect(document.has("b")).toBe(true);
    view.delete("a");
    draft.commit();
    expect(document.has("a")).toBe(false);
    expect(set).not.toHaveBeenCalled();
  });

  it("reports the recorded fields while a gesture runs, and an empty map when it ends", () => {
    const { draft, view, pending } = setup();
    draft.begin();
    view.set("a", "x", 5);
    draft.commit();
    expect(pending.map((map) => [...map.entries()].map(([id, fields]) => [id, [...fields]]))).toEqual([
      [["a", [["x", 5]]]],
      [],
    ]);
  });

  it("a second begin commits the gesture still open", () => {
    const { draft, view, set } = setup();
    draft.begin();
    view.set("a", "x", 5);
    draft.begin();
    expect(set.mock.calls).toEqual([["a", "x", 5]]);
    expect(draft.active()).toBe(true);
  });
});
