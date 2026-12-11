import { useCallback, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { axisOverlap } from "@bevelo/dnd/axis-overlap";
import { autoscroll, entityZones, selection, virtualZones } from "@bevelo/dnd/dom";
import type { EntityZoneRank } from "@bevelo/dnd/entities";
import { useDnd, useDragItem, useDropZone, type Dnd } from "@bevelo/react/dnd";
import { useVirtualizer } from "@bevelo/react/virtual";
import { applyList, label } from "../shared";

const ROW_COUNT = 1000;
const ROW_HEIGHT = 36;
const ROWS = Array.from({ length: ROW_COUNT }, (_, index) => "row-" + String(index));
const COLUMNS = ["col-1", "col-2", "col-3", "col-4", "col-5"];
const SELECTED = ["row-1", "row-2"];
const ROW_ENTITY = { type: "table-row", scope: "table-1" } as const;
const COLUMN_ENTITY = { type: "table-column", scope: "table-1" } as const;
const ROWS_ENTITY = { type: "table-rows", scope: "table-1" } as const;
const COLUMNS_ENTITY = { type: "table-columns", scope: "table-1" } as const;

const rank: EntityZoneRank = (source, target) => {
  if (source?.entity?.type === "table-row" && target?.type === "table-rows" && target.scope === source.entity.scope) return 0;
  if (source?.entity?.type === "table-column" && target?.type === "table-columns" && target.scope === source.entity.scope) return 0;
  return null;
};

function Row({ dnd, id, top, measure }: { readonly dnd: Dnd<"move">; readonly id: string; readonly top: number; readonly measure: (el: Element | null) => void }) {
  const item = useDragItem(dnd, id, { entity: ROW_ENTITY });
  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      measure(el);
      return item.ref(el);
    },
    [measure, item.ref],
  );
  return (
    <div ref={ref} data-key={id} className="e2e-table-row" style={{ top }} data-selected={SELECTED.includes(id) ? "" : undefined}>
      <span ref={item.handleRef} {...item.attrs} data-handle="" className="e2e-handle" aria-label={"Move " + id}>
        ⠿
      </span>
      <span>{id}</span>
    </div>
  );
}

function Column({ dnd, id }: { readonly dnd: Dnd<"move">; readonly id: string }) {
  const item = useDragItem(dnd, id, { entity: COLUMN_ENTITY });
  return (
    <div ref={item.ref} data-key={id} className="e2e-table-column">
      <span ref={item.handleRef} {...item.attrs} data-handle="" className="e2e-handle" aria-label={"Move " + id}>
        ↔
      </span>
      <span>{id}</span>
    </div>
  );
}

function Table() {
  const [rows, setRows] = useState<readonly string[]>(ROWS);
  const [columns, setColumns] = useState<readonly string[]>(COLUMNS);
  const scroller = useRef<HTMLDivElement | null>(null);
  const plugins = useMemo(
    () => [axisOverlap(), virtualZones(), autoscroll(), entityZones({ rank }), selection(() => SELECTED)] as const,
    [],
  );
  const dnd = useDnd({
    plugins,
    label,
    onDrop: (result) => {
      if (result.zone === "rows") {
        setRows((current) => applyList(current, result));
        return;
      }
      if (result.zone === "columns") setColumns((current) => applyList(current, result));
    },
  });
  const list = useVirtualizer({
    scroller: () => scroller.current,
    count: rows.length,
    key: (index) => rows[index] ?? String(index),
    estimate: ROW_HEIGHT,
    overscan: 4,
  });
  const rowZone = useDropZone(dnd, { id: "rows", source: list.source, entity: ROWS_ENTITY });
  const columnZone = useDropZone(dnd, { id: "columns", items: columns, axis: "x", hitPoint: "pointer", entity: COLUMNS_ENTITY });
  const rowZoneRef = useCallback(
    (el: HTMLDivElement | null) => {
      scroller.current = el;
      return rowZone.ref(el);
    },
    [rowZone.ref],
  );
  return (
    <>
      <div className="e2e-table">
        <div ref={columnZone.ref} data-zone="columns" className="e2e-table-columns">
          {columns.map((id) => (
            <Column key={id} dnd={dnd} id={id} />
          ))}
        </div>
        <div ref={rowZoneRef} data-zone="rows" className="e2e-table-body">
          <div className="e2e-spacer" style={{ height: list.total }}>
            {list.items.map((row) => {
              const id = rows[row.index];
              return id === undefined ? null : <Row key={id} dnd={dnd} id={id} top={row.start} measure={list.measure} />;
            })}
          </div>
        </div>
      </div>
      <output data-state-text="">{rows.slice(0, 12).join(",") + "|row0at:" + String(rows.indexOf("row-0")) + "|cols:" + columns.join(",")}</output>
    </>
  );
}


export function mount(root: HTMLElement): void {
  createRoot(root).render(<Table />);
}
