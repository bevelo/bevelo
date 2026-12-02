// Conformance suite for @bevelo/canvas.
//
// docs/specs/SPEC-conformance.md: any implementation — this package's memory adapter, or an
// adapter over a real document — is swappable when it passes these tests. Each test pins a
// documented contract line from `src/types.ts`, and none reads an internal helper.
//
// The suite takes a factory rather than an instance so an adapter can be handed in with its
// own element shape and its own way of seeding data:
//
//   runCanvasConformance((seed) => myAdapter(seed))
//
// A case numbered in a comment (`§3 rule 1`) names the rule in `CanvasDocument`'s doc comment
// it pins, so a contract that changes can find every test that depended on it.

import { describe, expect, it } from "vite-plus/test";
import type { Rect } from "../src/surface";
import type { CanvasChange, CanvasDocument, CanvasEditableDocument, CanvasElement } from "../src/types";

/**
 * The element shape the suite builds: the engine's three fields plus one it writes through
 * `set`, to prove that a write touches exactly one field.
 *
 * The index signature is what lets an adapter declared over `MemoryElement` accept these:
 * an interface with only named fields cannot be stored in a type that allows any field.
 */
export interface SuiteElement extends CanvasElement {
  readonly label?: string;
  readonly [field: string]: unknown;
}

/**
 * What an implementation hands the suite: a document, and a way to add an element to it.
 *
 * `T` is the adapter's own element type and defaults to {@link SuiteElement}, the shape this
 * suite seeds. An adapter whose element type is wider (the memory adapter's is) narrows to it
 * with one type argument: the suite only ever asks for the fields it names.
 */
export interface CanvasApi<T extends SuiteElement = SuiteElement> {
  /** An empty document. */
  readonly empty: () => CanvasDocument<T>;
  /** An empty document that queues changes until `flush()`. */
  readonly deferred: () => { readonly document: CanvasDocument<T>; readonly flush: () => void };
  /** Adds an element so `list`/`get` can see it, reporting `add` if `report` is true. */
  readonly seed: (document: CanvasDocument<T>, element: T, report: boolean) => void;
  /** Removes an element, reporting `remove`. */
  readonly remove: (document: CanvasDocument<T>, id: string) => void;
}

const box = (x: number, y: number, width = 10, height = 10): Rect => ({ x, y, width, height });

/** An element whose bounds are a box at (x, y). */
function element(id: string, order: string, x = 0, y = 0, width = 10, height = 10): SuiteElement {
  return { id, order, bounds: box(x, y, width, height) };
}

export function runCanvasConformance(api: CanvasApi<SuiteElement>): void {
  describe("canvas: the document port", () => {
    // §3 rule 1: list intersects with a half-open right/bottom edge.
    it("returns elements that intersect, and not ones that only touch", () => {
      const document = api.empty();
      api.seed(document, element("inside", "a", 5, 5), false);
      api.seed(document, element("touching-right", "b", 20, 0), false);
      api.seed(document, element("touching-bottom", "c", 0, 20), false);

      const found = document.list(box(0, 0, 20, 20));
      const ids = found.map((entry) => entry.id);
      // The element at (5,5) overlaps. The two at 20 sit exactly on the window's right and
      // bottom edges: half-open means they are outside, which is the rule `containsPoint`
      // and `intersectRects` already use.
      expect(ids).toContain("inside");
      expect(ids).not.toContain("touching-right");
      expect(ids).not.toContain("touching-bottom");
    });

    // §3 rule 1: a rect that covers everything returns everything.
    it("is superset-tolerant: a rect covering everything returns everything", () => {
      const document = api.empty();
      for (let index = 0; index < 20; index += 1) {
        api.seed(document, element("e" + String(index), String(index).padStart(3, "0"), index * 100, index * 100), false);
      }
      expect(document.list(box(-10_000, -10_000, 20_000, 20_000))).toHaveLength(20);
    });

    // §2 and §3 rule 3: ascending by `order`, as a string, across key lengths.
    it("orders by the order key as a string, including keys of different lengths", () => {
      const document = api.empty();
      // "V" < "V0" < "V1" — a proper prefix sorts first, which is position order for a
      // fractional index and the case a numeric order would get wrong.
      api.seed(document, element("c", "V1"), false);
      api.seed(document, element("a", "V"), false);
      api.seed(document, element("b", "V0"), false);
      expect(document.list(box(0, 0, 100, 100)).map((entry) => entry.id)).toEqual(["a", "b", "c"]);
    });

    // §2: bounds has positive area, so every returned element has one.
    it("every returned element has a positive box", () => {
      const document = api.empty();
      api.seed(document, element("ok", "a", 0, 0, 10, 10), false);
      const found = document.list(box(0, 0, 100, 100));
      for (const entry of found) {
        expect(entry.bounds.width).toBeGreaterThan(0);
        expect(entry.bounds.height).toBeGreaterThan(0);
      }
    });

    // §3 rule 3: get and has agree, after a set and after a delete.
    it("get and has agree, before and after a write and a delete", () => {
      const document = api.empty();
      api.seed(document, element("one", "a"), false);
      expect(document.get("one")).toBeDefined();
      expect(document.has("one")).toBe(true);

      document.set("one", "label", "hello");
      expect(document.get("one")?.label).toBe("hello");
      expect(document.has("one")).toBe(true);

      api.remove(document, "one");
      expect(document.get("one")).toBeUndefined();
      expect(document.has("one")).toBe(false);
    });

    // §3 rule 4: set writes exactly one field.
    it("set leaves every other field untouched", () => {
      const document = api.empty();
      api.seed(document, { ...element("one", "a", 3, 4), label: "before" }, false);
      const before = document.get("one");

      document.set("one", "label", "after");
      const after = document.get("one");
      expect(after?.label).toBe("after");
      expect(after?.id).toBe(before?.id);
      expect(after?.order).toBe(before?.order);
      expect(after?.bounds).toEqual(before?.bounds);
    });

    // A geometry field writes one component of bounds, so a concurrent move and resize both survive.
    it.each(["x", "y", "width", "height"] as const)("a %s write changes only that component of bounds", (field) => {
      const document = api.empty();
      api.seed(document, element("one", "a", 3, 4, 10, 20), false);
      const before = document.get("one")?.bounds;
      document.set("one", field, 99);
      const after = document.get("one")?.bounds;
      expect(after).toEqual({ ...before, [field]: 99 });
    });

    it("a move and a resize of one element, written field by field, both land", () => {
      const document = api.empty();
      api.seed(document, element("one", "a", 0, 0, 10, 10), false);
      document.set("one", "x", 5);
      document.set("one", "width", 40);
      document.set("one", "y", 6);
      document.set("one", "height", 30);
      expect(document.get("one")?.bounds).toEqual(box(5, 6, 40, 30));
    });

    // §3 rule 5: a listener reads the new value in the callback.
    it("fires subscribe after the change is readable", () => {
      const document = api.empty();
      api.seed(document, { ...element("one", "a"), label: "before" }, false);

      let seen: unknown;
      document.subscribe((change: CanvasChange) => {
        if (change.kind !== "change") return;
        seen = document.get(change.ids[0] ?? "")?.label;
      });
      document.set("one", "label", "after");
      expect(seen).toBe("after");
    });

    // §3 rule 6: unsubscribe stops delivery.
    it("stops delivering after unsubscribe", () => {
      const document = api.empty();
      api.seed(document, element("one", "a"), false);
      const seen: CanvasChange[] = [];
      const stop = document.subscribe((change) => seen.push(change));
      document.set("one", "label", "first");
      expect(seen).toHaveLength(1);

      stop();
      document.set("one", "label", "second");
      expect(seen).toHaveLength(1);
    });

    // §3 rule 6: subscribe fires for the host's own writes, which the engine relies on to
    // paint a drag without a second notification path.
    it("reports the host's own write", () => {
      const document = api.empty();
      api.seed(document, element("one", "a"), false);
      const kinds: string[] = [];
      document.subscribe((change) => kinds.push(change.kind));
      document.set("one", "label", "mine");
      expect(kinds).toEqual(["change"]);
    });

    // §3 rule 5: a delete is absent from all three readers once the remove is delivered.
    it("a delete removes the element from list, get and has", () => {
      const document = api.empty();
      api.seed(document, element("one", "a", 0, 0), false);
      let removed = false;
      document.subscribe((change) => {
        if (change.kind === "remove") removed = true;
      });

      api.remove(document, "one");
      expect(removed).toBe(true);
      expect(document.list(box(0, 0, 100, 100))).toHaveLength(0);
      expect(document.get("one")).toBeUndefined();
      expect(document.has("one")).toBe(false);
    });

    // §3 rule 2: a superset is allowed, so `list` is never relied on to be exact.
    it("may return more than intersects, but never fewer", () => {
      const document = api.empty();
      for (let index = 0; index < 10; index += 1) {
        api.seed(document, element("e" + String(index), String(index), index * 50, 0), false);
      }
      const found = document.list(box(0, 0, 1, 1));
      // Whatever it returns, every element that really intersects must be in there.
      expect(found.length).toBeGreaterThanOrEqual(1);
      expect(found.map((entry) => entry.id)).toContain("e0");
    });
  });

  describe("canvas: deferred delivery", () => {
    // The reason `flush` exists: a real document's remote changes arrive on their own
    // schedule, so a replica's listener must not assume a write is visible the instant it
    // is made elsewhere.
    it("delivers a queued change only when flushed, and the change is visible by then", () => {
      const { document, flush } = api.deferred();
      api.seed(document, { ...element("one", "a"), label: "before" }, false);
      const seen: string[] = [];
      document.subscribe((change) => {
        if (change.kind === "change") seen.push(String(document.get(change.ids[0] ?? "")?.label));
      });

      document.set("one", "label", "after");
      expect(seen).toHaveLength(0);

      flush();
      expect(seen).toEqual(["after"]);
    });

    it("collapses a change into an add, and a delete over everything", () => {
      const { document, flush } = api.deferred();
      api.seed(document, { ...element("one", "a"), label: "a" }, true);
      const kinds: string[] = [];
      document.subscribe((change) => kinds.push(change.kind + ":" + change.ids.join(",")));

      document.set("one", "label", "b");
      flush();
      // The element was new in this frame, so a change to it is still an add.
      expect(kinds).toEqual(["add:one"]);
    });
  });
  describe("canvas: a delete and a re-add in one batch", () => {
    // The queue records what the document looks like now, not the sequence of writes. A
    // listener told `remove` for an element that is present erases it and never paints it
    // again — the element stays invisible until something else dirties its box.
    it("reports a re-added element as an add, not as a remove", () => {
      const { document, flush } = api.deferred();
      api.seed(document, element("one", "a", 0, 0), false);
      const kinds: string[] = [];
      document.subscribe((change) => kinds.push(change.kind + ":" + change.ids.join(",")));

      api.remove(document, "one");
      api.seed(document, element("one", "a", 500, 500), true);
      flush();

      expect(kinds).toEqual(["add:one"]);
      expect(document.has("one")).toBe(true);
      expect(document.get("one")?.bounds.x).toBe(500);
    });

    it("reports a delete after an add as a remove", () => {
      const { document, flush } = api.deferred();
      const kinds: string[] = [];
      document.subscribe((change) => kinds.push(change.kind + ":" + change.ids.join(",")));

      api.seed(document, element("one", "a"), true);
      api.remove(document, "one");
      flush();

      // The element is gone, so the last thing that happened to it is what a listener must hear.
      expect(kinds).toEqual(["remove:one"]);
      expect(document.has("one")).toBe(false);
    });
  });
}

/**
 * What an editable implementation hands the editable suite: the port's two write members on top
 * of the read contract. Kept apart from {@link CanvasApi} because a read-only adapter passes the
 * read suite and must not be asked for writes it does not have.
 */
export interface CanvasEditableApi<T extends SuiteElement = SuiteElement> {
  /** An empty editable document. */
  readonly empty: () => CanvasEditableDocument<T>;
  /**
   * A document that starts with `elements`, built the way the adapter builds one. An implementation
   * must throw when two of them share an id: the same rule `insert` applies, at construction.
   */
  readonly withElements: (elements: readonly T[]) => CanvasEditableDocument<T>;
}

/**
 * The write contract of {@link CanvasEditableDocument}: duplicate ids are an error, a delete is a
 * remove event, and a delete of nothing is silent.
 */
export function runCanvasEditableConformance(api: CanvasEditableApi<SuiteElement>): void {
  describe("canvas: the editable port", () => {
    // §insert: an id that already resolves throws. The second element must not replace the first:
    // a silent overwrite would leave the engine erasing the wrong box.
    it("insert throws for an id that already resolves, and the stored element is unchanged", () => {
      const document = api.empty();
      document.insert(element("one", "a", 0, 0));
      const kinds: string[] = [];
      document.subscribe((change) => kinds.push(change.kind));

      expect(() => document.insert(element("one", "b", 500, 500))).toThrow(/duplicate element id "one"/);
      expect(document.get("one")?.order).toBe("a");
      expect(document.get("one")?.bounds.x).toBe(0);
      // A rejected insert reports nothing: there was no change.
      expect(kinds).toEqual([]);
    });

    // The constructor follows the same rule as insert, so the two paths cannot disagree.
    it("the constructor throws when two starting elements share an id", () => {
      expect(() => api.withElements([element("one", "a"), element("one", "b")])).toThrow(/duplicate element id "one"/);
    });

    // §subscribe: an insert reports add, and by the time the listener runs the element is readable.
    it("insert reports add, and get, has and list agree with it inside the listener", () => {
      const document = api.empty();
      const seen: { readonly kind: string; readonly has: boolean; readonly get: boolean; readonly listed: boolean }[] = [];
      document.subscribe((change) => {
        const id = change.ids[0] ?? "";
        seen.push({
          kind: change.kind,
          has: document.has(id),
          get: document.get(id) !== undefined,
          listed: document.list(box(-1e6, -1e6, 2e6, 2e6)).some((entry) => entry.id === id),
        });
      });

      document.insert(element("one", "a", 10, 10));

      expect(seen).toEqual([{ kind: "add", has: true, get: true, listed: true }]);
    });

    // §delete: remove is reported, and afterwards every read agrees the element is gone.
    it("delete reports remove, and list, get and has agree it is gone", () => {
      const document = api.empty();
      document.insert(element("one", "a", 10, 10));
      const seen: { readonly kind: string; readonly has: boolean; readonly get: boolean; readonly listed: boolean }[] = [];
      document.subscribe((change) => {
        seen.push({
          kind: change.kind,
          has: document.has("one"),
          get: document.get("one") !== undefined,
          listed: document.list(box(-1e6, -1e6, 2e6, 2e6)).some((entry) => entry.id === "one"),
        });
      });

      document.delete("one");

      expect(seen).toEqual([{ kind: "remove", has: false, get: false, listed: false }]);
    });

    // A second delete of the same element is what an eraser crossing it twice produces, so it must
    // be harmless: no event and no error.
    it("delete of an id that does not resolve is silent", () => {
      const document = api.empty();
      const kinds: string[] = [];
      document.subscribe((change) => kinds.push(change.kind));

      expect(() => document.delete("missing")).not.toThrow();
      document.insert(element("one", "a"));
      kinds.length = 0;
      document.delete("one");
      document.delete("one");
      expect(kinds).toEqual(["remove"]);
    });
  });
}
