// Keyboard and accessibility: reading order, the outline, arrow nudges, Tab, and announcements.

import { describe, expect, it, vi } from "vite-plus/test";
import { readingOrder } from "../src/a11y";
import type { MemoryElement } from "../src/memory";
import type { ElementTraits } from "../src/tool";
import { box, drag, sessionHarness } from "./support/recorder";

const key = (name: string, options: Partial<{ shiftKey: boolean; ctrlKey: boolean }> = {}) => ({
  key: name,
  shiftKey: options.shiftKey ?? false,
  altKey: false,
  ctrlKey: options.ctrlKey ?? false,
  metaKey: false,
});

const elements = (): MemoryElement[] => [
  { id: "right", order: "1", bounds: box(100, 2, 10, 10), name: "right" },
  { id: "left", order: "2", bounds: box(0, 0, 10, 10), name: "left" },
  { id: "below", order: "3", bounds: box(50, 100, 10, 10), name: "below" },
];

function harness(list: MemoryElement[] = elements(), more: Record<string, unknown> = {}) {
  const announce = vi.fn();
  const result = sessionHarness({
    elements: list,
    more: { describe: (element: MemoryElement) => String(element.name ?? element.id), announce, ...more },
  });
  result.session.tools.use("select");
  return { ...result, announce };
}

describe("canvas: reading order", () => {
  it("reads rows top to bottom and left to right within a row", () => {
    expect(readingOrder(elements()).map((element) => element.id)).toEqual(["left", "right", "below"]);
  });
});

describe("canvas: keyboard", () => {
  it("arrow keys nudge the selection by 1, Shift by 10, one write per key", () => {
    const { session, document } = harness();
    drag(session, [5, 5], [5, 5]);
    const set = vi.spyOn(document, "set");
    expect(session.keyDown(key("ArrowRight"))).toBe(true);
    expect(session.keyDown(key("ArrowDown", { shiftKey: true }))).toBe(true);
    expect(document.get("left")?.bounds).toEqual(box(1, 10, 10, 10));
    expect(set.mock.calls.map((call) => call[1])).toEqual(["x", "y"]);
  });

  it("arrow keys do nothing with no selection, so the host can scroll", () => {
    const { session } = harness();
    expect(session.keyDown(key("ArrowRight"))).toBe(false);
  });

  it("Tab walks the selection in reading order, and lets focus leave at the end", () => {
    const { session } = harness();
    expect(session.keyDown(key("Tab"))).toBe(true);
    expect(session.selection.ids()).toEqual(["left"]);
    session.keyDown(key("Tab"));
    session.keyDown(key("Tab"));
    expect(session.selection.ids()).toEqual(["below"]);
    expect(session.keyDown(key("Tab"))).toBe(false);
    expect(session.keyDown(key("Tab", { shiftKey: true }))).toBe(true);
    expect(session.selection.ids()).toEqual(["right"]);
  });

  it("Tab skips group members: it reaches the group", () => {
    const traits = (element: MemoryElement): ElementTraits => ({
      locked: false,
      editable: false,
      linkable: true,
      container: element.kind === "group" ? "group" : undefined,
    });
    const { session } = harness(
      [
        { id: "g", order: "1", bounds: box(0, 0, 1, 1), kind: "group" },
        { id: "a", order: "2", bounds: box(0, 0, 10, 10), parentId: "g" },
        { id: "b", order: "3", bounds: box(20, 0, 10, 10), parentId: "g" },
      ],
      { traits, parentField: "parentId" },
    );
    session.keyDown(key("Tab"));
    expect(session.selection.ids()).toEqual(["g"]);
    expect(session.keyDown(key("Tab"))).toBe(false);
  });
});

describe("canvas: announcements and outline", () => {
  it("announces a selection, a move, an arrange and a delete", () => {
    const { session, announce } = harness();
    drag(session, [5, 5], [5, 5]);
    session.keyDown(key("ArrowRight"));
    session.keyDown(key("]", { ctrlKey: true }));
    session.keyDown(key("Delete"));
    expect(announce.mock.calls.map((call) => call[0])).toEqual([
      "Selected left",
      "Moved left",
      // "left" (order 2) moves one place up, past "below" (order 3).
      "Brought forward",
      "Deleted left",
    ]);
  });

  it("announces a cleared selection and a multiple selection", () => {
    const { session, announce } = harness();
    drag(session, [-5, -5], [200, 200]);
    drag(session, [500, 500], [500, 500]);
    expect(announce.mock.calls.map((call) => call[0])).toEqual(["3 items selected", "Selection cleared"]);
  });

  it("outlines the document as a labelled tree in reading order", () => {
    const traits = (element: MemoryElement): ElementTraits => ({
      locked: false,
      editable: false,
      linkable: true,
      container: element.kind === "frame" ? "frame" : undefined,
    });
    const { session } = harness(
      [
        { id: "f", order: "1", bounds: box(0, 0, 100, 100), kind: "frame", name: "Frame" },
        { id: "inner", order: "2", bounds: box(10, 10, 10, 10), parentId: "f", name: "Card" },
        { id: "out", order: "3", bounds: box(0, 200, 10, 10), name: "Note" },
      ],
      { traits, parentField: "parentId" },
    );
    const outline = session.outline();
    expect(outline.map((node) => node.label)).toEqual(["Frame", "Note"]);
    expect(outline[0]!.children.map((node) => node.label)).toEqual(["Card"]);
  });
});
