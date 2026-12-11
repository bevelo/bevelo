import { describe, expect, it } from "vite-plus/test";
import { entityZones } from "../src/pure/entity-zones";
import type { EntityZoneRank } from "../src/pure/entity-zones";
import { dragReducer, idle, noModifiers } from "../src/pure/state";
import type { DragInput, DragLayout, EntityIdentity, Hit, Zone } from "../src/pure/state";
import { ROW, WIDTH, layoutOf, listZone, rowCentre } from "./drag-fixtures";

function zone(id: string, left: number, width: number, entity?: EntityIdentity): Zone {
  return {
    ...listZone(id, [`${id}-a`, `${id}-b`], left),
    frame: { x: left, y: 0, width, height: 400 },
    ...(entity === undefined ? {} : { entity }),
  };
}

function collision(layout: DragLayout, point: { x: number; y: number }, previous: Hit | null, rank: Parameters<typeof entityZones>[0]["rank"]) {
  return entityZones({ rank }).zoneAt?.(layout, point, previous, 8, undefined);
}

describe("entityZones", () => {
  it("lets a better entity rank beat a smaller overlapping zone", () => {
    const doc = zone("doc", 0, 100, { type: "document", scope: "page" });
    const board = zone("board", 0, 200, { type: "board", scope: "board" });
    const layout = layoutOf(doc, board);
    const chosen = collision(layout, { x: 50, y: ROW / 2 }, null, (_source, target) => (target?.type === "board" ? 0 : target?.type === "document" ? 1 : null));
    expect(chosen?.id).toBe("board");
  });

  it("uses the smaller zone to break a tie inside one rank", () => {
    const small = zone("small", 0, 100, { type: "document" });
    const large = zone("large", 0, 200, { type: "document" });
    const chosen = collision(layoutOf(large, small), { x: 50, y: ROW / 2 }, null, () => 0);
    expect(chosen?.id).toBe("small");
  });

  it("rejects zones whose entity pair is ineligible", () => {
    const doc = zone("doc", 0, WIDTH, { type: "document" });
    const chosen = collision(layoutOf(doc), { x: 50, y: ROW / 2 }, null, () => null);
    expect(chosen).toBeUndefined();
  });

  it("keeps the prior zone through hysteresis until penetration reaches the threshold", () => {
    const first = zone("first", 0, WIDTH, { type: "lane" });
    const second = zone("second", 104, WIDTH, { type: "lane" });
    const layout = layoutOf(first, second);
    const previous: Hit = { zoneId: "first", gap: 0, item: null };
    const rank = () => 0;
    expect(collision(layout, { x: 105, y: ROW / 2 }, previous, rank)?.id).toBe("first");
    expect(collision(layout, { x: 112, y: ROW / 2 }, previous, rank)?.id).toBe("second");
  });

  it("lets a better-ranked zone win before the hysteresis threshold", () => {
    const prior = zone("prior", 0, 200, { type: "document" });
    const better = zone("better", 150, WIDTH, { type: "board" });
    const layout = layoutOf(prior, better);
    const previous: Hit = { zoneId: "prior", gap: 0, item: null };
    const chosen = collision(layout, { x: 151, y: ROW / 2 }, previous, (_source, target) => (target?.type === "board" ? 0 : 1));
    expect(chosen?.id).toBe("better");
  });

  it("does not let penetration into a worse-ranked overlapping zone break the sticky winner", () => {
    const documentZone = zone("document", 0, 320, { type: "document" });
    const board = zone("board", 220, 240, { type: "board" });
    const layout = layoutOf(documentZone, board);
    const previous: Hit = { zoneId: "board", gap: 0, item: null };
    const rank: EntityZoneRank = (_source, target) => (target?.type === "board" ? 0 : 1);
    expect(collision(layout, { x: 219, y: ROW / 2 }, previous, rank)?.id).toBe("board");
    expect(collision(layout, { x: 211, y: ROW / 2 }, previous, rank)?.id).toBe("document");
  });

  it("skips ineligible zones for source-aware keyboard movement", () => {
    const first = zone("group-a", 0, WIDTH, { type: "board-group", scope: "board-1" });
    const documentZone = zone("doc", 104, WIDTH, { type: "document" });
    const second = zone("group-b", 208, WIDTH, { type: "board-group", scope: "board-1" });
    const layout = layoutOf(first, documentZone, second);
    const reduce = dragReducer<"move">({
      plugins: [
        entityZones({
          rank: (source, target) =>
            source?.entity?.type === "board-group" && target?.type === "board-group" && target.scope === source.entity.scope ? 0 : null,
        }),
      ],
    });
    const start: DragInput = {
      type: "start",
      ids: ["group-a-a"],
      primary: "group-a-a",
      input: "keyboard",
      pointer: rowCentre(0),
      layout,
      modifiers: noModifiers,
      entity: { type: "board-group", scope: "board-1" },
    };
    const lifted = reduce(idle, start);
    const moved = reduce(lifted, { type: "step", direction: "zone-next" });
    expect(moved).toMatchObject({ phase: "dragging", hit: { zoneId: "group-b" } });
  });

  it("skips ineligible zones for source-aware main-axis overflow", () => {
    const first = zone("group-a", 0, WIDTH, { type: "board-group", scope: "board-1" });
    const documentZone = zone("doc", 104, WIDTH, { type: "document" });
    const second = zone("group-b", 208, WIDTH, { type: "board-group", scope: "board-1" });
    const layout = layoutOf(first, documentZone, second);
    const reduce = dragReducer<"move">({
      plugins: [
        entityZones({
          mainAxisOverflow: "sequence",
          rank: (source, target) =>
            source?.entity?.type === "board-group" && target?.type === "board-group" && target.scope === source.entity.scope ? 0 : null,
        }),
      ],
    });
    const start: DragInput = {
      type: "start",
      ids: ["group-a-a"],
      primary: "group-a-a",
      input: "keyboard",
      pointer: rowCentre(0),
      layout,
      modifiers: noModifiers,
      entity: { type: "board-group", scope: "board-1" },
    };
    const lifted = reduce(idle, start);
    const end = reduce(lifted, { type: "step", direction: "next" });
    const moved = reduce(end, { type: "step", direction: "next" });
    expect(moved).toMatchObject({ phase: "dragging", hit: { zoneId: "group-b", gap: 0 } });
  });
});
