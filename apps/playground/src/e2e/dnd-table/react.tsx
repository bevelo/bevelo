import { Profiler, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { bindSelection } from "@bevelo/core";
import type { SelectionBinding } from "@bevelo/core";
import { axisOverlap } from "@bevelo/dnd/axis-overlap";
import { autoscroll, entityZones, overlayPreview, selection, virtualZones } from "@bevelo/dnd/dom";
import type { EntityZoneRank } from "@bevelo/dnd/entities";
import type { PreviewStrategy } from "@bevelo/dnd/dom";
import { useDnd, useDragItem, useDragOverlay, useDropZone, type Dnd } from "@bevelo/react/dnd";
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
const PARAMS = new URLSearchParams(window.location.search);
const OVERLAY_MODE = PARAMS.get("overlay") === "1";
const SELECTION_MODE = PARAMS.get("select") === "1";

declare global {
  interface Window {
    __beveloDndTableRenders?: number;
  }
}

let tableRenders = 0;

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

/** The host-owned collection overlay constraint: row shadows move in the body, column shadows in the header track. */
const collectionOverlayPreview: PreviewStrategy = (item, overlay, rect) => {
  const preview = overlayPreview(item, overlay, rect);
  if (overlay === null) return preview;
  const table = item.closest(".e2e-table");
  if (table === null) return preview;
  const row = item.classList.contains("e2e-table-row");
  const track = table.querySelector<HTMLElement>(row ? ".e2e-table-body" : ".e2e-table-columns");
  if (track === null) return preview;
  const box = track.getBoundingClientRect();
  overlay.dataset.overlayKind = row ? "row" : "column";
  overlay.style.width = (row ? box.width : rect.width) + "px";
  overlay.style.height = rect.height + "px";
  return {
    ...preview,
    constrain: (position) =>
      row
        ? { x: box.left, y: clamp(position.y, box.top, Math.max(box.top, box.bottom - rect.height)) }
        : { x: clamp(position.x, box.left, Math.max(box.left, box.right - rect.width)), y: rect.y },
  };
};

const rank: EntityZoneRank = (source, target) => {
  if (source?.entity?.type === "table-row" && target?.type === "table-rows" && target.scope === source.entity.scope) return 0;
  if (source?.entity?.type === "table-column" && target?.type === "table-columns" && target.scope === source.entity.scope) return 0;
  return null;
};

function Row({ dnd, id, top, measure, selected }: { readonly dnd: Dnd<"move">; readonly id: string; readonly top: number; readonly measure: (el: Element | null) => void; readonly selected: boolean }) {
  const item = useDragItem(dnd, id, { entity: ROW_ENTITY });
  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      measure(el);
      return item.ref(el);
    },
    [measure, item.ref],
  );
  return (
    <div ref={ref} data-key={id} className="e2e-table-row" style={{ top }} data-selected={selected ? "" : undefined}>
      <span
        ref={item.handleRef}
        {...item.attrs}
        data-handle=""
        className="e2e-handle"
        aria-label={"Move " + id}
        onClick={(event) => event.stopPropagation()}
      >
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
  const [selectionSummary, setSelectionSummary] = useState<{
    readonly ids: readonly string[];
    readonly anchor: string | null;
  }>({ ids: [], anchor: null });
  const selectionBinding = useRef<SelectionBinding | null>(null);
  const rowsRef = useRef(rows);
  useLayoutEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  const scroller = useRef<HTMLDivElement | null>(null);
  const plugins = useMemo(
    () =>
      [
        axisOverlap(),
        virtualZones(),
        autoscroll(),
        entityZones({ rank }),
        selection(() => {
          if (!SELECTION_MODE) return SELECTED;
          const chosen = new Set(selectionBinding.current?.selection().ids ?? []);
          return rowsRef.current.filter((id) => chosen.has(id));
        }),
      ] as const,
    [],
  );
  const dnd = useDnd({
    plugins,
    label,
    ...(OVERLAY_MODE ? { preview: collectionOverlayPreview } : {}),
    onDrop: (result) => {
      if (result.zone === "rows") {
        setRows((current) => applyList(current, result));
        return;
      }
      if (result.zone === "columns") setColumns((current) => applyList(current, result));
    },
  });
  const dragOverlay = useDragOverlay(dnd);
  const overlayLabel =
    dragOverlay.source === null
      ? ""
      : dragOverlay.source.entity?.type === "table-row" && dragOverlay.source.ids.length > 1
        ? String(dragOverlay.source.ids.length) + " rows"
        : dragOverlay.source.primary;
  const list = useVirtualizer({
    scroller: () => scroller.current,
    count: rows.length,
    key: (index) => rows[index] ?? String(index),
    estimate: ROW_HEIGHT,
    overscan: 4,
  });
  useLayoutEffect(() => {
    if (!SELECTION_MODE || scroller.current === null) return;
    const binding = bindSelection(scroller.current, {
      itemSelector: ".e2e-table-row",
      mode: "multiple",
      order: () => rowsRef.current,
      idFor: (item) => item.dataset.key ?? "",
      onChange: (next) => setSelectionSummary({ ids: next.ids, anchor: next.anchor }),
    });
    selectionBinding.current = binding;
    return () => {
      binding.release();
      selectionBinding.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    selectionBinding.current?.sync();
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
              return id === undefined ? null : (
                <Row
                  key={id}
                  dnd={dnd}
                  id={id}
                  top={row.start}
                  measure={list.measure}
                  selected={!SELECTION_MODE && SELECTED.includes(id)}
                />
              );
            })}
          </div>
        </div>
      </div>
      {OVERLAY_MODE ? (
        <div
          ref={dragOverlay.ref}
          className="e2e-table-overlay"
          aria-hidden={true}
          data-active={dragOverlay.source === null ? undefined : ""}
          data-entity={dragOverlay.source?.entity?.type}
        >
          {overlayLabel}
        </div>
      ) : null}
      <output data-state-text="">{rows.slice(0, 12).join(",") + "|row0at:" + String(rows.indexOf("row-0")) + "|cols:" + columns.join(",")}</output>
      {SELECTION_MODE ? (
        <output data-selection-text="">
          {"selcount:" +
            String(selectionSummary.ids.length) +
            "|anchor:" +
            (selectionSummary.anchor ?? "-") +
            "|first:" +
            (selectionSummary.ids[0] ?? "-") +
            "|last:" +
            (selectionSummary.ids[selectionSummary.ids.length - 1] ?? "-")}
        </output>
      ) : null}
    </>
  );
}


export function mount(root: HTMLElement): void {
  const recordRender = (): void => {
    tableRenders += 1;
    window.__beveloDndTableRenders = tableRenders;
  };
  createRoot(root).render(
    <Profiler id="table" onRender={recordRender}>
      <Table />
    </Profiler>,
  );
}
