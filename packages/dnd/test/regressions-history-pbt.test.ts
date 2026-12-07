/** @vitest-environment jsdom */
import { describe, expect, it } from "vite-plus/test";
import { createManualFrameLoop } from "@bevelo/runtime";
import { createDnd } from "../src/live/dnd";
import { inverseOf } from "../src/live/settle";
import { createWriter, varsChannel } from "../src/live/writer";
import { forall, gen } from "../../../scripts/lib/verify-kit";

type Box = { x: number; y: number; width: number; height: number };

// Parses the inverse written by inverseOf: "translate3d(dx px, dy px, 0) scale(sx, sy)".
function parseInverse(text: string): { dx: number; dy: number; sx: number; sy: number } {
  const match = /^translate3d\((-?[\d.]+)px, (-?[\d.]+)px, 0\) scale\((-?[\d.]+), (-?[\d.]+)\)$/.exec(text);
  if (match === null) throw new Error(`unexpected inverse: ${text}`);
  return { dx: Number(match[1]), dy: Number(match[2]), sx: Number(match[3]), sy: Number(match[4]) };
}

// The inverse is painted with transform-origin "0 0", i.e. about the top-left corner of the
// element's layout box, which sits at `to` in the page. A layout point p therefore lands at
// to + d + s * (p - to).
function paintedPoint(p: { x: number; y: number }, to: Box, inv: ReturnType<typeof parseInverse>): { x: number; y: number } {
  return {
    x: to.x + inv.dx + inv.sx * (p.x - to.x),
    y: to.y + inv.dy + inv.sy * (p.y - to.y),
  };
}

describe("dnd historical fix regressions (property-based)", () => {
  it("d5d7b1a5: the settle inverse, painted from the top-left corner, maps the laid-out box onto the box it came from", () => {
    forall(
      gen.record({
        fromX: gen.int(-200, 400),
        fromY: gen.int(-200, 400),
        fromW: gen.int(1, 300),
        fromH: gen.int(1, 300),
        toX: gen.int(-200, 400),
        toY: gen.int(-200, 400),
        toW: gen.int(1, 300),
        toH: gen.int(1, 300),
      }),
      (v) => {
        const from: Box = { x: v.fromX, y: v.fromY, width: v.fromW, height: v.fromH };
        const to: Box = { x: v.toX, y: v.toY, width: v.toW, height: v.toH };
        const inv = parseInverse(inverseOf({ el: null as unknown as HTMLElement, from, to }));
        const topLeft = paintedPoint({ x: to.x, y: to.y }, to, inv);
        const bottomRight = paintedPoint({ x: to.x + to.width, y: to.y + to.height }, to, inv);
        expect(topLeft.x).toBeCloseTo(from.x, 6);
        expect(topLeft.y).toBeCloseTo(from.y, 6);
        expect(bottomRight.x).toBeCloseTo(from.x + from.width, 6);
        expect(bottomRight.y).toBeCloseTo(from.y + from.height, 6);
      },
      { runs: 200 },
    );
  });

  it("ba8f6dd3: pointer drag keeps the initial press point under the pointer and applies activation travel on its first move", () => {
    const pointerEvt = (type: string, x: number, y: number): PointerEvent => {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
      for (const [k, v] of [["pointerId", 1], ["isPrimary", true], ["pointerType", "mouse"]] as const) {
        Object.defineProperty(event, k, { value: v });
      }
      return event as unknown as PointerEvent;
    };
    forall(
      gen.record({
        pressX: gen.int(10, 90),
        pressY: gen.int(4, 16),
        activationDy: gen.int(5, 25),
      }),
      ({ pressX, pressY, activationDy }) => {
        const frame = createManualFrameLoop();
        const list = document.createElement("ul");
        list.getBoundingClientRect = () => new DOMRect(0, 0, 100, 200);
        const rows: HTMLElement[] = [];
        for (let i = 0; i < 3; i += 1) {
          const row = document.createElement("li");
          row.getBoundingClientRect = () => new DOMRect(0, i * 20, 100, 20);
          list.append(row);
          rows.push(row);
        }
        document.body.append(list);

        const dnd = createDnd({ frame, onDrop: () => {} });
        const zone = dnd.zone({ id: "list", items: ["a", "b", "c"] });
        zone.attach(list);
        dnd.item("a", rows[0]!);
        dnd.item("b", rows[1]!);
        dnd.item("c", rows[2]!);

        rows[0]!.dispatchEvent(pointerEvt("pointerdown", pressX, pressY));
        document.dispatchEvent(pointerEvt("pointermove", pressX, pressY + activationDy));
        frame.advance(16);

        const state = dnd.state.get();
        expect(state.phase).toBe("dragging");
        if (state.phase === "dragging") {
          // `source.grab` is measured from the press point (0, 0 -> pressX, pressY),
          // and the activation travel reaches `pointer` as its first move.
          expect(state.source.grab.x).toBe(pressX);
          expect(state.source.grab.y).toBe(pressY);
          expect(state.pointer.y).toBe(pressY + activationDy);
        }
        document.dispatchEvent(pointerEvt("pointerup", pressX, pressY + activationDy));
        dnd.dispose();
        list.remove();
      },
      { runs: 40, seed: 0xba8f6 },
    );
  });

  it("6766e6c6: createWriter.rect subtracts the channel's painted offset when an active transition lags offsets", () => {
    forall(
      gen.record({
        layoutX: gen.int(0, 300),
        layoutY: gen.int(0, 300),
        w: gen.int(20, 150),
        h: gen.int(20, 80),
        writtenY: gen.int(-40, 40),
        paintedX: gen.int(-30, 30),
        paintedY: gen.int(-30, 30),
      }),
      ({ layoutX, layoutY, w, h, writtenY, paintedX, paintedY }) => {
        const el = document.createElement("div");
        document.body.append(el);
        el.getBoundingClientRect = () =>
          new DOMRect(layoutX + paintedX, layoutY + paintedY, w, h);
        el.getAnimations = () => [{} as Animation];
        el.style.translate = `${paintedX}px ${paintedY}px`;
        const writer = createWriter(varsChannel());
        writer.channel.move(el, { x: 0, y: writtenY });

        const measured = writer.rect(el);
        expect(measured.x).toBeCloseTo(layoutX, 6);
        expect(measured.y).toBeCloseTo(layoutY, 6);
        expect(measured.width).toBe(w);
        expect(measured.height).toBe(h);
        writer.reset();
        el.remove();
      },
      { runs: 80, seed: 0x6766e },
    );
  });
});
