import { useCallback, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { autoscroll, entityZones, selection, virtualZones } from "@bevelo/dnd/dom";
import type { EntityZoneRank } from "@bevelo/dnd/entities";
import type { SourceShape, ZoneSpec } from "@bevelo/dnd/dom";
import { useDnd, useDragItem, useDropZone, type Dnd } from "@bevelo/react/dnd";
import { useVirtualizer } from "@bevelo/react/virtual";
import { applyBoard, label, type Columns } from "../shared";

const GROUP_SIZE = 30;
const ROW_HEIGHT = 32;
const GROUP_IDS = ["todo", "doing", "done"] as const;
const GROUPS: Columns = Object.fromEntries(
  GROUP_IDS.map((id) => [id, Array.from({ length: GROUP_SIZE }, (_, index) => `${id}-${String(index + 1)}`)]),
);
const SELECTED = ["todo-2", "doing-1"];
const ROW_ENTITY = { type: "collection-row", scope: "collection-virtual" } as const;
const GROUP_ENTITY = { type: "collection-group", scope: "collection-virtual" } as const;

type CollectionDnd = Dnd<"move", ZoneSpec<SourceShape>>;

const rank: EntityZoneRank = (source, target) =>
  source?.entity?.type === "collection-row" && target?.type === "collection-group" && target.scope === source.entity.scope ? 0 : null;

function text(groups: Columns): string {
  return GROUP_IDS.map((id) => `${id}:${String(groups[id]?.length ?? 0)}:${(groups[id] ?? []).slice(0, 4).join(",")}`).join("|");
}

function Row({ dnd, id, top, measure }: { readonly dnd: CollectionDnd; readonly id: string; readonly top: number; readonly measure: (el: Element | null) => void }) {
  const item = useDragItem(dnd, id, { entity: ROW_ENTITY });
  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      measure(el);
      return item.ref(el);
    },
    [measure, item.ref],
  );
  return (
    <div
      ref={ref}
      data-key={id}
      className="e2e-row e2e-collection-virtual-row"
      style={{ top, height: ROW_HEIGHT }}
      data-selected={SELECTED.includes(id) ? "" : undefined}
    >
      <span ref={item.handleRef} {...item.attrs} data-handle="" className="e2e-handle" aria-label={"Move " + id}>
        ⠿
      </span>
      <span>{id}</span>
    </div>
  );
}

function Group({
  dnd,
  id,
  rows,
  scroller,
}: {
  readonly dnd: CollectionDnd;
  readonly id: string;
  readonly rows: readonly string[];
  readonly scroller: () => HTMLDivElement | null;
}) {
  const element = useRef<HTMLUListElement | null>(null);
  const list = useVirtualizer({
    scroller,
    element: () => element.current,
    count: rows.length,
    key: (index) => rows[index] ?? String(index),
    estimate: ROW_HEIGHT,
    overscan: 3,
    initialRect: { width: 240, height: 220 },
  });
  const zone = useDropZone(dnd, { id, source: list.source, entity: GROUP_ENTITY });
  const ref = useCallback(
    (el: HTMLUListElement | null) => {
      element.current = el;
      return zone.ref(el);
    },
    [zone.ref],
  );
  return (
    <section className="e2e-collection-group" data-group={id}>
      <h3>{id}</h3>
      <ul ref={ref} data-zone={id} className="e2e-zone e2e-collection-virtual-zone" style={{ height: list.total }}>
        {list.items.map((row) => {
          const id = rows[row.index];
          return id === undefined ? null : <Row key={id} dnd={dnd} id={id} top={row.start} measure={list.measure} />;
        })}
      </ul>
    </section>
  );
}

function VirtualCollectionGroups() {
  const [groups, setGroups] = useState<Columns>(GROUPS);
  const scrollerElement = useRef<HTMLDivElement | null>(null);
  const scroller = useCallback(() => scrollerElement.current, []);
  const plugins = useMemo(
    () => [virtualZones(), autoscroll(), entityZones({ rank, mainAxisOverflow: "sequence" }), selection(() => SELECTED)] as const,
    [],
  );
  const dnd = useDnd({ plugins, label, onDrop: (result) => setGroups((current) => applyBoard(current, result)) });
  return (
    <>
      <div ref={scrollerElement} data-scroller="" className="e2e-collection-virtual">
        {GROUP_IDS.map((id) => (
          <Group key={id} dnd={dnd} id={id} rows={groups[id] ?? []} scroller={scroller} />
        ))}
      </div>
      <output data-state-text="">{text(groups)}</output>
    </>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(<VirtualCollectionGroups />);
}
