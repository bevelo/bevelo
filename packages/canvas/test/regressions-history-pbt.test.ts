import { describe, expect, it } from "vite-plus/test";
import { createDraftDocument, memoryDocument } from "../src";
import type { MemoryElement } from "../src";
import { forall, gen } from "../../../scripts/lib/verify-kit";
import { box } from "./support/recorder";

describe("canvas historical fix regressions (property-based)", () => {
  it("9732397a: a gesture that writes only x and y leaves a concurrent resize of width and height intact", () => {
    forall(
      gen.record({
        moves: gen.array(gen.record({ x: gen.int(-200, 400), y: gen.int(-200, 400) }), 1, 15),
        remoteWidth: gen.int(20, 300),
        remoteHeight: gen.int(20, 300),
        remoteAt: gen.int(0, 15),
      }),
      ({ moves, remoteWidth, remoteHeight, remoteAt }) => {
        const host = memoryDocument<MemoryElement>({
          elements: [{ id: "a", order: "a", bounds: box(0, 0, 100, 50), colour: "red" }],
        });
        const draft = createDraftDocument<MemoryElement>({ document: host });
        const view = draft.document;
        draft.begin();
        moves.forEach((move, i) => {
          if (i === remoteAt) {
            // A collaborator resizes the same element while the drag is in progress.
            host.set("a", "width", remoteWidth);
            host.set("a", "height", remoteHeight);
          }
          view.set("a", "x", move.x);
          view.set("a", "y", move.y);
        });
        if (remoteAt >= moves.length) {
          host.set("a", "width", remoteWidth);
          host.set("a", "height", remoteHeight);
        }
        draft.commit();
        const last = moves[moves.length - 1]!;
        const after = host.get("a")!.bounds;
        expect(after.x).toBe(last.x);
        expect(after.y).toBe(last.y);
        expect(after.width).toBe(remoteWidth);
        expect(after.height).toBe(remoteHeight);
      },
      { runs: 200 },
    );
  });
});
