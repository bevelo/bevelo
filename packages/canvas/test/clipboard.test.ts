// Copy, cut, paste and duplicate through the session, and the payload's text form.

import { describe, expect, it } from "vite-plus/test";
import { parseClipboard, serializeClipboard } from "../src/clipboard";
import type { CanvasConnectorFields, ConnectorPredicate } from "../src/connector";
import type { MemoryElement } from "../src/memory";
import type { ElementTraits } from "../src/tool";
import { box, drag, sessionHarness } from "./support/recorder";

const WORLD = box(-1e6, -1e6, 2e6, 2e6);
const isConnector: ConnectorPredicate<MemoryElement> = (element): element is MemoryElement & CanvasConnectorFields =>
  element.kind === "connector";
const traits = (element: MemoryElement): ElementTraits => ({
  locked: false,
  editable: false,
  linkable: true,
  container: element.kind === "group" ? "group" : undefined,
});
const ctrl = (key: string) => ({ key, shiftKey: false, altKey: false, ctrlKey: true, metaKey: false });

function board() {
  return sessionHarness({
    elements: [
      { id: "a", order: "1", bounds: box(0, 0, 10, 10) },
      { id: "b", order: "2", bounds: box(40, 0, 10, 10) },
      {
        id: "k",
        order: "3",
        bounds: box(10, 0, 30, 10),
        kind: "connector",
        fromId: "a",
        toId: "b",
        routing: "straight",
        arrow: "end",
        strokeWidth: 2,
      },
      { id: "g", order: "4", bounds: box(0, 0, 1, 1), kind: "group" },
      { id: "m", order: "5", bounds: box(100, 100, 10, 10), parentId: "g" },
    ],
    more: { isConnector, traits, parentField: "parentId" },
  });
}

describe("canvas: clipboard", () => {
  it("copies a connected pair with its connector, and pastes it offset with fresh, rewired ids", () => {
    const { session, document } = board();
    session.tools.use("select");
    drag(session, [2, 9], [2, 9]);
    drag(session, [48, 9], [48, 9], { shiftKey: true });
    const payload = session.copy();
    expect(payload?.elements.map((element) => element.id)).toEqual(["a", "b", "k"]);
    const pasted = session.paste(payload!);
    expect(pasted).toHaveLength(2);
    const ids = document.ids().filter((id) => !["a", "b", "k", "g", "m"].includes(id));
    expect(ids).toHaveLength(3);
    const connector = ids.map((id) => document.get(id)!).find((element) => element.kind === "connector")!;
    expect(pasted).toContain(connector.fromId);
    expect(pasted).toContain(connector.toId);
    expect(document.get(pasted[0]!)?.bounds).toEqual(box(16, 16, 10, 10));
    // Pasted above everything, in the copied order.
    const order = document.list(WORLD).map((element) => element.id);
    expect(order.slice(-3)).toEqual(ids);
    expect(session.selection.ids()).toEqual(pasted);
  });

  it("each paste of the same payload steps further", () => {
    const { session, document } = board();
    session.tools.use("select");
    drag(session, [2, 9], [2, 9]);
    const payload = session.copy()!;
    const [first] = session.paste(payload);
    const [second] = session.paste(payload);
    expect(document.get(first!)?.bounds.x).toBe(16);
    expect(document.get(second!)?.bounds.x).toBe(32);
  });

  it("pastes at a point, centred on it", () => {
    const { session, document } = board();
    session.tools.use("select");
    drag(session, [2, 9], [2, 9]);
    const [id] = session.paste(session.copy()!, { at: { x: 500, y: 500 } });
    expect(document.get(id!)?.bounds).toEqual(box(495, 495, 10, 10));
  });

  it("copies a group with its members and keeps the copy grouped", () => {
    const { session, document } = board();
    session.tools.use("select");
    drag(session, [105, 105], [105, 105]);
    expect(session.selection.ids()).toEqual(["g"]);
    const [group] = session.duplicate();
    expect(session.structure.containerOf(group!)).toBe("group");
    const members = session.structure.childrenOf(group!);
    expect(members).toHaveLength(1);
    expect(document.get(members[0]!)?.bounds).toEqual(box(116, 116, 10, 10));
  });

  it("a pasted member whose parent was not copied becomes top level", () => {
    const { session, document } = board();
    session.tools.use("select");
    drag(session, [105, 105], [105, 105], { ctrlKey: true });
    expect(session.selection.ids()).toEqual(["m"]);
    const [copy] = session.duplicate();
    expect(document.get(copy!)?.parentId).toBeUndefined();
  });

  it("cut removes the selection and Ctrl+D duplicates", () => {
    const { session, document } = board();
    session.tools.use("select");
    drag(session, [2, 9], [2, 9]);
    expect(session.keyDown(ctrl("d"))).toBe(true);
    expect(document.ids()).toHaveLength(6);
    const payload = session.cut();
    expect(payload?.elements).toHaveLength(1);
    expect(document.ids()).toHaveLength(5);
  });

  it("round-trips through text, binary fields included", () => {
    const payload = {
      version: 1 as const,
      elements: [{ id: "ink", order: "1", bounds: box(0, 0, 1, 1), ink: new Uint8Array([0, 1, 255]) }],
      roots: ["ink"],
      bounds: box(0, 0, 1, 1),
    };
    const back = parseClipboard<MemoryElement>(serializeClipboard(payload));
    expect(back?.elements[0]?.ink).toEqual(new Uint8Array([0, 1, 255]));
    expect(parseClipboard("not json")).toBeUndefined();
    expect(parseClipboard('{"version":2,"elements":[]}')).toBeUndefined();
  });
});
