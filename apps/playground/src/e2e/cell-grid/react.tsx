import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { createInlineEdit, plaintextEditAdapter, type InlineEditBinding } from "@bevelo/core/inline-edit";
import { cellBounds, type CellAddress, type CellBounds, type CellRange } from "@bevelo/core/foundation/cells";
import { emptySelection, selectAllIn, toggleRangeIn, toggleRow, type Selection } from "@bevelo/core/foundation/lists";
import { frameLoopOf } from "@bevelo/runtime";
import { axisOverlap } from "@bevelo/dnd/axis-overlap";
import { autoscroll, entityZones, inPlacePreview, overlayPreview, selection as carrySelection, virtualZones } from "@bevelo/dnd/dom";
import type { PreviewStrategy, SourceShape, ZoneSpec } from "@bevelo/dnd/dom";
import type { EntityZoneRank } from "@bevelo/dnd/entities";
import { useDnd, useDragItem, useDragOverlay, useDragState, useDropZone, type Dnd } from "@bevelo/react/dnd";
import { useVirtualizer } from "@bevelo/react/virtual";
import { useCellOperations } from "@bevelo/react/cell-operations";
import { useCellSelection, useCellSelectionActive, useCellSelectionRange, type UseCellSelectionBinding } from "@bevelo/react/cell-selection";
import { QueryClient, QueryClientProvider, useInfiniteQuery, useQueryClient } from "@bevelo/react/query";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList, Popover, PopoverContent } from "@bevelo/react";
import { applyList, label } from "../shared";

const ROWS = 1000;
const COLUMNS = 5;
const ROW_HEIGHT = 36;
const SELECT_COLUMN = 4;
const SELECT_OPTIONS = ["Open", "Done", "Blocked"];
const COLUMN_IDS = Array.from({ length: COLUMNS }, (_, index) => "col-" + String(index));
const rowKey = (index: number): string => "row-" + String(index);
const QUERY_BACKED = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("query");
const AREA_FILL = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("fill") === "area";
const QUERY_TOTAL_ROWS = 180;
const QUERY_PAGE_SIZE = 60;

interface GridRow {
  readonly id: string;
  readonly cells: string[];
  readonly versions: number[];
}

interface GridRowPage {
  readonly rows: readonly GridRow[];
  readonly nextCursor: number | undefined;
  readonly total: number;
}

type GridQueryScope = "all" | "even";

function makeGridRow(row: number): GridRow {
  return {
    id: rowKey(row),
    cells: Array.from({ length: COLUMNS }, (_, column) =>
      row === 0 && column === 0
        ? "=danger\nline"
        : column === SELECT_COLUMN
          ? (SELECT_OPTIONS[row % SELECT_OPTIONS.length] ?? "Open")
          : "r" + String(row) + "c" + String(column),
    ),
    versions: Array.from({ length: COLUMNS }, () => 0),
  };
}

function makeMemoryRows(): GridRow[] {
  return Array.from({ length: ROWS }, (_, row) => makeGridRow(row));
}

function copyGridRow(row: GridRow): GridRow {
  return { id: row.id, cells: [...row.cells], versions: [...row.versions] };
}

interface GridBackend {
  fetch(scope: GridQueryScope, cursor: number): Promise<GridRowPage>;
  reorderLoadedWindow(scope: GridQueryScope, currentIds: readonly string[], nextIds: readonly string[]): boolean;
  writeCell(rowId: string, column: number, value: string): Promise<number>;
  writeServerCell(rowId: string, column: number, value: string): void;
}

function createGridBackend(): GridBackend {
  const values = new Map<string, { cells: string[]; versions: number[] }>(
    Array.from({ length: QUERY_TOTAL_ROWS }, (_, row) => [
      rowKey(row),
      { cells: [...makeGridRow(row).cells], versions: Array.from({ length: COLUMNS }, () => 0) },
    ]),
  );
  let nextVersion = 1;
  const allIds = Array.from({ length: QUERY_TOTAL_ROWS }, (_, row) => rowKey(row));
  const orders: Record<GridQueryScope, string[]> = {
    all: [...allIds],
    even: allIds.filter((_, row) => row % 2 === 0),
  };
  return {
    async fetch(scope, cursor) {
      await new Promise((resolve) => setTimeout(resolve, 30));
      const order = orders[scope];
      const ids = order.slice(cursor, cursor + QUERY_PAGE_SIZE);
      const end = cursor + ids.length;
      return {
        rows: ids.flatMap((id) => {
          const row = values.get(id);
          return row === undefined ? [] : [{ id, cells: [...row.cells], versions: [...row.versions] }];
        }),
        nextCursor: end < order.length ? end : undefined,
        total: order.length,
      };
    },
    reorderLoadedWindow(scope, currentIds, nextIds) {
      const order = orders[scope];
      if (currentIds.length > order.length || currentIds.length !== nextIds.length) return false;
      for (let index = 0; index < currentIds.length; index += 1) {
        if (order[index] !== currentIds[index]) return false;
      }
      orders[scope] = [...nextIds, ...order.slice(currentIds.length)];
      return true;
    },
    writeCell(rowId, column, value) {
      return new Promise((resolve) => {
        setTimeout(() => {
          const row = values.get(rowId);
          if (row !== undefined && column >= 0 && column < row.cells.length) {
            const version = nextVersion;
            row.cells[column] = value;
            row.versions[column] = version;
            nextVersion += 1;
            resolve(version);
            return;
          }
          resolve(0);
        }, 140);
      });
    },
    writeServerCell(rowId, column, value) {
      const row = values.get(rowId);
      if (row !== undefined && column >= 0 && column < row.cells.length) {
        row.cells[column] = value;
        row.versions[column] = nextVersion;
        nextVersion += 1;
      }
    },
  };
}

const gridBackend = createGridBackend();

interface PendingCellWrite {
  acknowledgedVersion?: number;
}

function reconcileGridRow(target: GridRow, source: GridRow, pendingForRow: Map<number, PendingCellWrite> | undefined): GridRow {
  for (let column = 0; column < target.cells.length; column += 1) {
    const version = source.versions[column] ?? 0;
    if (pendingForRow !== undefined) {
      const pending = pendingForRow.get(column);
      if (pending !== undefined) {
        if (pending.acknowledgedVersion === undefined || version < pending.acknowledgedVersion) continue;
        pendingForRow.delete(column);
      }
    }
    const value = source.cells[column] ?? "";
    if (target.cells[column] !== value) target.cells[column] = value;
    if (target.versions[column] !== version) target.versions[column] = version;
  }
  return target;
}

type GridDnd = Dnd<"move", ZoneSpec<SourceShape>>;

const ROW_ENTITY = { type: "collection-row", scope: "integrated-grid" } as const;
const ROWS_ENTITY = { type: "collection-rows", scope: "integrated-grid" } as const;
const COLUMN_ENTITY = { type: "collection-column", scope: "integrated-grid" } as const;
const COLUMNS_ENTITY = { type: "collection-columns", scope: "integrated-grid" } as const;

const rank: EntityZoneRank = (source, target) => {
  if (source?.entity?.type === "collection-row" && target?.type === "collection-rows" && target.scope === source.entity.scope) return 0;
  if (source?.entity?.type === "collection-column" && target?.type === "collection-columns" && target.scope === source.entity.scope) return 0;
  return null;
};

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

/** Row shadows stay inside the virtual row body; column reorder keeps the in-place preview. */
const gridPreview: PreviewStrategy = (item, overlay, rect) => {
  if (!item.classList.contains("e2e-cell-grid-row")) return inPlacePreview(item, overlay, rect);
  const preview = overlayPreview(item, overlay, rect);
  if (overlay === null) return preview;
  const body = item.closest(".e2e-cell-grid");
  if (body === null) return preview;
  const box = body.getBoundingClientRect();
  overlay.style.width = rect.width + "px";
  overlay.style.height = rect.height + "px";
  return {
    ...preview,
    constrain: (position) => ({ x: rect.x, y: clamp(position.y, box.top, Math.max(box.top, box.bottom - rect.height)) }),
  };
};

declare global {
  interface Window {
    __beveloCellGridRenders?: number;
  }
}

let gridRenders = 0;

function boundsText(box: CellBounds): string {
  return String(box.top) + ":" + String(box.left) + "-" + String(box.bottom) + ":" + String(box.right);
}

function rangeText(range: CellRange | undefined): string {
  if (range === undefined) return "none";
  return boundsText(cellBounds(range));
}

function bottomRightOf(range: CellRange): CellAddress {
  return {
    row: Math.max(range.anchor.row, range.end.row),
    column: Math.max(range.anchor.column, range.end.column),
  };
}

function activeText(cell: CellAddress | undefined): string {
  return cell === undefined ? "none" : String(cell.row) + ":" + String(cell.column);
}

function stableColumnIndex(id: string): number {
  return Number(id.slice(4));
}

interface SemanticCell {
  readonly rowId: string;
  readonly columnId: string;
}

interface SemanticSelection {
  readonly anchor: SemanticCell;
  readonly end: SemanticCell;
  readonly active: SemanticCell;
}

type SemanticSelectionCapture =
  | { readonly kind: "none" }
  | { readonly kind: "missing" }
  | { readonly kind: "selection"; readonly selection: SemanticSelection };

interface ColumnProjection {
  readonly ids: readonly string[];
  readonly before: string | null;
}

function sameColumnProjection(a: ColumnProjection | null, b: ColumnProjection | null): boolean {
  return a === b || (
    a !== null &&
    b !== null &&
    a.before === b.before &&
    a.ids.length === b.ids.length &&
    a.ids.every((id, index) => id === b.ids[index])
  );
}

function projectColumnOrder(items: readonly string[], projection: ColumnProjection | null): readonly string[] {
  if (projection === null) return items;
  const moving = new Set(projection.ids);
  const carried = items.filter((id) => moving.has(id));
  const rest = items.filter((id) => !moving.has(id));
  const at = projection.before === null ? rest.length : rest.indexOf(projection.before);
  if (at < 0 || carried.length !== projection.ids.length) return items;
  return [...rest.slice(0, at), ...carried, ...rest.slice(at)];
}

function semanticCellAt(cell: CellAddress, rowIds: readonly string[], columnIds: readonly string[]): SemanticCell | undefined {
  const rowId = rowIds[cell.row];
  const columnId = columnIds[cell.column];
  return rowId === undefined || columnId === undefined ? undefined : { rowId, columnId };
}

function visualCellAt(cell: SemanticCell, rowIds: readonly string[], columnIds: readonly string[]): CellAddress | undefined {
  const row = rowIds.indexOf(cell.rowId);
  const column = columnIds.indexOf(cell.columnId);
  return row < 0 || column < 0 ? undefined : { row, column };
}

function captureSemanticSelection(
  selection: Pick<UseCellSelectionBinding, "active" | "range">,
  rowIds: readonly string[],
  columnIds: readonly string[],
): SemanticSelectionCapture {
  const range = selection.range();
  const active = selection.active();
  if (range === undefined || active === undefined) return { kind: "none" };
  const anchor = semanticCellAt(range.anchor, rowIds, columnIds);
  const end = semanticCellAt(range.end, rowIds, columnIds);
  const semanticActive = semanticCellAt(active, rowIds, columnIds);
  if (anchor === undefined || end === undefined || semanticActive === undefined) return { kind: "missing" };
  return { kind: "selection", selection: { anchor, end, active: semanticActive } };
}

function restoreSemanticSelection(
  selection: Pick<UseCellSelectionBinding, "select">,
  capture: SemanticSelectionCapture,
  rowIds: readonly string[],
  columnIds: readonly string[],
): void {
  if (capture.kind === "none") return;
  if (capture.kind === "missing") {
    selection.select(undefined);
    return;
  }
  const semantic = capture.selection;
  const anchor = visualCellAt(semantic.anchor, rowIds, columnIds);
  const end = visualCellAt(semantic.end, rowIds, columnIds);
  const active = visualCellAt(semantic.active, rowIds, columnIds);
  if (anchor === undefined || end === undefined || active === undefined) {
    selection.select(undefined);
    return;
  }
  selection.select({ anchor, end }, active);
}

function findCellElement(scope: HTMLElement, cell: CellAddress): HTMLElement | null {
  return scope.querySelector<HTMLElement>('[data-row="' + String(cell.row) + '"][data-col="' + String(cell.column) + '"]');
}

function cellAddress(element: Element): CellAddress | undefined {
  const row = Number(element.getAttribute("data-row"));
  const column = Number(element.getAttribute("data-col"));
  if (!Number.isInteger(row) || !Number.isInteger(column) || row < 0 || column < 0) return undefined;
  return { row, column };
}

function cellId(cell: CellAddress): string {
  return String(cell.row) + ":" + String(cell.column);
}

function parseCellId(id: string): CellAddress | undefined {
  const [rowText, columnText] = id.split(":");
  const row = Number(rowText);
  const column = Number(columnText);
  if (!Number.isInteger(row) || !Number.isInteger(column) || row < 0 || column < 0) return undefined;
  return { row, column };
}

function GridColumnView({ dnd, id }: { readonly dnd: GridDnd; readonly id: string }) {
  const item = useDragItem(dnd, id, { entity: COLUMN_ENTITY });
  return (
    <div ref={item.ref} data-key={id} role="columnheader" className="e2e-cell-grid-column">
      <span
        ref={item.handleRef}
        {...item.attrs}
        data-handle=""
        data-column-drag-handle=""
        className="e2e-column-drag-handle"
        aria-label={"Move " + id}
      />
      <span>{id}</span>
    </div>
  );
}

function GridRowView({
  dnd,
  id,
  index,
  top,
  measure,
  cells,
  columns,
  editingId,
  fillHandle,
  rowSelected,
  onToggleRowSelected,
}: {
  readonly dnd: GridDnd;
  readonly id: string;
  readonly index: number;
  readonly top: number;
  readonly measure: (el: Element | null) => void;
  readonly cells: readonly string[];
  readonly columns: readonly string[];
  readonly editingId: string | null;
  readonly fillHandle: CellAddress | undefined;
  readonly rowSelected: boolean;
  readonly onToggleRowSelected: (rowId: string, checked: boolean, shiftKey: boolean) => void;
}) {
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
      role="row"
      className="e2e-cell-grid-row"
      style={{ top }}
      data-row-selected={rowSelected ? "" : undefined}
    >
      <div role="rowheader" className="e2e-cell-grid-rowheader">
        <input
          type="checkbox"
          aria-label={"Select " + id}
          data-row-select-checkbox=""
          checked={rowSelected}
          onChange={(event) => {
            event.stopPropagation();
            const shiftKey = event.nativeEvent instanceof MouseEvent ? event.nativeEvent.shiftKey : false;
            onToggleRowSelected(id, event.target.checked, shiftKey);
          }}
          onClick={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
        />
        <span
          ref={item.handleRef}
          {...item.attrs}
          data-handle=""
          data-row-drag-handle=""
          className="e2e-row-drag-handle"
          aria-label={"Move " + id}
        />
      </div>
      {columns.map((columnId, column) => (
        <div
          key={columnId}
          data-row={index}
          data-col={column}
          role="gridcell"
          className="e2e-cell-grid-cell"
        >
          {editingId === cellId({ row: index, column }) ? (
            <div data-cell-editor="" aria-label="Edit cell" role="textbox" aria-multiline="true" contentEditable="plaintext-only" />
          ) : (
            cells[stableColumnIndex(columnId)] ?? ""
          )}
          {fillHandle?.row === index && fillHandle.column === column && editingId !== cellId({ row: index, column }) ? (
            <button type="button" data-cell-fill-handle="" aria-label="Drag to fill cells" />
          ) : null}
        </div>
      ))}
    </div>
  );
}

function Grid() {
  gridRenders += 1;
  window.__beveloCellGridRenders = gridRenders;
  const scroller = useRef<HTMLDivElement | null>(null);
  const editor = useRef<InlineEditBinding | null>(null);
  const fillOutput = useRef<HTMLOutputElement | null>(null);
  const fillFactsOutput = useRef<HTMLOutputElement | null>(null);
  const fillCommitOutput = useRef<HTMLOutputElement | null>(null);
  const fillExtendOutput = useRef<HTMLOutputElement | null>(null);
  const rangeOutput = useRef<HTMLOutputElement | null>(null);
  const activeOutput = useRef<HTMLOutputElement | null>(null);
  const [memoryRows] = useState(makeMemoryRows);
  const queryClient = useQueryClient();
  const [queryScope, setQueryScope] = useState<GridQueryScope>("all");
  const [paginationPaused, setPaginationPaused] = useState(false);
  const rowsQuery = useInfiniteQuery({
    queryKey: ["cell-grid-rows", queryScope] as const,
    enabled: QUERY_BACKED,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => gridBackend.fetch(queryScope, pageParam),
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    staleTime: 60_000,
  });
  const rowCache = useRef(new Map<string, GridRow>());
  const pendingCellWrites = useRef(new Map<string, Map<number, PendingCellWrite>>());
  const deliveredRows = useMemo(
    () => rowsQuery.data?.pages.flatMap((page) => page.rows) ?? [],
    [rowsQuery.data],
  );
  const sourceRows = useMemo((): readonly GridRow[] => {
    if (!QUERY_BACKED) return memoryRows;
    return deliveredRows.map((row) => {
      const cached = rowCache.current.get(row.id);
      if (cached !== undefined) {
        const pendingForRow = pendingCellWrites.current.get(row.id);
        const reconciled = reconcileGridRow(cached, row, pendingForRow);
        if (pendingForRow?.size === 0) pendingCellWrites.current.delete(row.id);
        return reconciled;
      }
      const copy = copyGridRow(row);
      rowCache.current.set(row.id, copy);
      return copy;
    });
  }, [deliveredRows, memoryRows]);
  const [rowOrderOverride, setRowOrderOverride] = useState<readonly string[] | null>(null);
  const rows = useMemo((): readonly GridRow[] => {
    if (rowOrderOverride === null) return sourceRows;
    const byId = new Map(sourceRows.map((row) => [row.id, row]));
    const ordered: GridRow[] = [];
    const used = new Set<string>();
    for (const id of rowOrderOverride) {
      const row = byId.get(id);
      if (row !== undefined && !used.has(id)) {
        used.add(id);
        ordered.push(row);
      }
    }
    for (const row of sourceRows) {
      if (!used.has(row.id)) ordered.push(row);
    }
    return ordered;
  }, [rowOrderOverride, sourceRows]);
  const rowsRef = useRef<readonly GridRow[]>(rows);
  const [, setRowsVersion] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [settledCellWrites, setSettledCellWrites] = useState(0);
  const [deletionText, setDeletionText] = useState("none");
  const [pickerId, setPickerId] = useState<string | null>(null);
  const [pickerDraft, setPickerDraft] = useState("");
  const [rowSelection, setRowSelection] = useState<Selection>(emptySelection);
  const rowSelectionRef = useRef(rowSelection);
  const pickerCell = useRef<CellAddress | null>(null);
  useLayoutEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  useLayoutEffect(() => {
    if (!QUERY_BACKED || rowOrderOverride === null || deliveredRows.length < rowOrderOverride.length) return;
    const authorityMatches = rowOrderOverride.every((id, index) => deliveredRows[index]?.id === id);
    if (authorityMatches) setRowOrderOverride(null);
  }, [deliveredRows, rowOrderOverride]);
  useLayoutEffect(() => {
    rowSelectionRef.current = rowSelection;
  }, [rowSelection]);
  const rowIdsInScope = useCallback((): readonly string[] => rowsRef.current.map((row) => row.id), []);
  const toggleRowSelected = useCallback((rowId: string, checked: boolean, shiftKey: boolean): void => {
    setRowSelection((current) =>
      shiftKey ? toggleRangeIn(current, rowIdsInScope(), rowId, checked) : toggleRow(current, rowId),
    );
  }, [rowIdsInScope]);
  const toggleAllRows = useCallback((): void => {
    setRowSelection((current) => {
      const next = selectAllIn(current, rowIdsInScope());
      return { ...next, anchor: current.anchor };
    });
  }, [rowIdsInScope]);
  const orderedSelectedRowIds = useCallback((): readonly string[] => {
    const chosen = new Set(rowSelectionRef.current.ids);
    return rowIdsInScope().filter((id) => chosen.has(id));
  }, [rowIdsInScope]);
  const [columnOrder, setColumnOrder] = useState<readonly string[]>(COLUMN_IDS);
  const columnOrderRef = useRef<readonly string[]>(columnOrder);
  useLayoutEffect(() => {
    columnOrderRef.current = columnOrder;
  }, [columnOrder]);
  const visualColumnOrderRef = useRef<readonly string[]>(columnOrder);
  const dataColumn = (column: number): number => {
    const id = visualColumnOrderRef.current[column];
    return id === undefined ? column : stableColumnIndex(id);
  };
  const isSelectVisualCell = (cell: CellAddress): boolean => dataColumn(cell.column) === SELECT_COLUMN;
  const readCell = (row: number, column: number): string => rowsRef.current[row]?.cells[dataColumn(column)] ?? "";
  const writeCell = (row: number, column: number, text: string): boolean => {
    const target = rowsRef.current[row];
    if (target === undefined) return false;
    const data = dataColumn(column);
    target.cells[data] = text;
    if (QUERY_BACKED) {
      let pendingForRow = pendingCellWrites.current.get(target.id);
      if (pendingForRow === undefined) {
        pendingForRow = new Map();
        pendingCellWrites.current.set(target.id, pendingForRow);
      }
      const write: PendingCellWrite = {};
      pendingForRow.set(data, write);
      void gridBackend.writeCell(target.id, data, text).then((version) => {
        if (pendingForRow.get(data) === write && version > 0) write.acknowledgedVersion = version;
        setSettledCellWrites((count) => count + 1);
      });
    }
    return true;
  };
  const openPicker = useCallback((cell: CellAddress, draft = ""): void => {
    pickerCell.current = { row: cell.row, column: cell.column };
    setPickerDraft(draft);
    setPickerId(cellId(cell));
  }, []);

  const choosePickerValue = useCallback((value: string): void => {
    const cell = pickerCell.current;
    if (cell !== null && writeCell(cell.row, cell.column, value)) {
      setRowsVersion((version) => version + 1);
    }
    setPickerId(null);
  }, []);

  const frame = frameLoopOf(document);
  const list = useVirtualizer({
    scroller: () => scroller.current,
    count: rows.length,
    key: (index) => rowsRef.current[index]?.id ?? String(index),
    estimate: ROW_HEIGHT,
    overscan: 2,
    frame,
    initialRect: { width: 620, height: 288 },
  });
  const scrollToIndex = list.scrollToIndex;
  const lastMountedRowIndex = list.items.length === 0 ? -1 : (list.items[list.items.length - 1]?.index ?? -1);
  const { fetchNextPage, hasNextPage, isFetchingNextPage } = rowsQuery;
  useEffect(() => {
    if (!QUERY_BACKED || paginationPaused || hasNextPage !== true || isFetchingNextPage) return;
    if (rows.length > 0 && lastMountedRowIndex >= rows.length - 4) void fetchNextPage();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage, lastMountedRowIndex, paginationPaused, rows.length]);
  const selectionBinding = useCellSelection({
    scope: () => scroller.current,
    rows: () => rowsRef.current.length,
    columns: () => COLUMNS,
    pageRows: () => 8,
    frame,
    reveal: (cell) => scrollToIndex(cell.row, { align: "auto", behavior: "instant" }),
    retainActive: (cell) => {
      const id = rowsRef.current[cell.row]?.id;
      return id === undefined ? () => {} : list.retain([id]);
    },
    ignore: "[data-cell-fill-handle],[data-row-drag-handle],[data-column-drag-handle]",
    beforeKeydown(event, active) {
      if (active !== undefined && isSelectVisualCell(active)) {
        const printable =
          event.ctrlKey !== true &&
          event.metaKey !== true &&
          event.altKey !== true &&
          [...event.key].length === 1 &&
          event.key !== " ";
        if (event.key === "Enter" || printable) {
          event.preventDefault();
          openPicker(active, printable ? event.key : "");
          return true;
        }
        return false;
      }
      return active !== undefined && editor.current?.keydown(event, cellId(active)) === true;
    },
    change: (state) => {
      if (rangeOutput.current !== null) rangeOutput.current.textContent = rangeText(state.range);
      if (activeOutput.current !== null) activeOutput.current.textContent = activeText(state.active);
    },
  });
  const plugins = useMemo(
    () => [axisOverlap({ multiSelection: "indicator" }), virtualZones({ retain: "primary" }), autoscroll(), entityZones({ rank }), carrySelection(orderedSelectedRowIds)] as const,
    [orderedSelectedRowIds],
  );
  const dnd = useDnd({
    plugins,
    label,
    preview: gridPreview,
    onDrop: (result) => {
      const current = rowsRef.current;
      const currentRowIds = current.map((row) => row.id);
      if (result.zone === "columns") {
        const currentOrder = columnOrderRef.current;
        const nextOrder = applyList(currentOrder, result);
        const semantic = captureSemanticSelection(selectionBinding, currentRowIds, currentOrder);
        setColumnOrder(nextOrder);
        restoreSemanticSelection(selectionBinding, semantic, currentRowIds, nextOrder);
        return;
      }
      if (result.zone !== "rows") return;
      const nextIds = applyList(currentRowIds, result);
      if (QUERY_BACKED && !gridBackend.reorderLoadedWindow(queryScope, currentRowIds, nextIds)) return;
      const semantic = captureSemanticSelection(selectionBinding, currentRowIds, columnOrderRef.current);
      const byId = new Map(current.map((row) => [row.id, row]));
      rowsRef.current = nextIds.flatMap((id) => {
        const row = byId.get(id);
        return row === undefined ? [] : [row];
      });
      setRowOrderOverride(nextIds);
      restoreSemanticSelection(selectionBinding, semantic, nextIds, columnOrderRef.current);
      setRowsVersion((version) => version + 1);
    },
  });
  const dragOverlay = useDragOverlay(dnd);
  const rowOverlayActive = dragOverlay.source?.entity?.type === "collection-row";
  const rowOverlayText =
    rowOverlayActive && dragOverlay.source !== null
      ? dragOverlay.source.ids.length > 1
        ? String(dragOverlay.source.ids.length) + " rows"
        : dragOverlay.source.primary
      : "";
  const rowZone = useDropZone(dnd, { id: "rows", source: list.source, entity: ROWS_ENTITY });
  const columnZone = useDropZone(dnd, { id: "columns", items: columnOrder, axis: "x", hitPoint: "pointer", entity: COLUMNS_ENTITY });
  const columnProjection = useDragState(
    dnd,
    (state): ColumnProjection | null => {
      if (state.phase !== "dragging" || state.target?.kind !== "gap" || state.target.zoneId !== "columns") return null;
      return { ids: state.source.carried, before: state.target.placement.before };
    },
    sameColumnProjection,
  );
  const visualColumnOrder = useMemo(() => projectColumnOrder(columnOrder, columnProjection), [columnOrder, columnProjection]);
  visualColumnOrderRef.current = visualColumnOrder;
  const gridRef = useCallback(
    (el: HTMLDivElement | null) => {
      scroller.current = el;
      return rowZone.ref(el);
    },
    [rowZone.ref],
  );
  const {
    active: readActiveCell,
    activate: activateCell,
  } = selectionBinding;
  const activeCell = useCellSelectionActive(selectionBinding);
  // AREA_FILL is fixed per page load, so this hook is called in the same order on every render.
  const selectedRange = AREA_FILL ? useCellSelectionRange(selectionBinding) : undefined;
  const fillHandle = AREA_FILL
    ? (selectedRange === undefined ? undefined : bottomRightOf(selectedRange))
    : activeCell;
  const previousQueryScope = useRef(queryScope);
  const [querySelectionResetCount, setQuerySelectionResetCount] = useState(0);
  useLayoutEffect(() => {
    if (previousQueryScope.current === queryScope) return;
    previousQueryScope.current = queryScope;
    setRowOrderOverride(null);
    setRowSelection(emptySelection);
    selectionBinding.select(undefined);
    setQuerySelectionResetCount((count) => count + 1);
  }, [queryScope, selectionBinding]);

  useCellOperations({
    scope: () => scroller.current,
    rows: () => rowsRef.current.length,
    columns: () => COLUMNS,
    selection: selectionBinding,
    frame,
    clipboard: {
      read: readCell,
      write: (row, column, text) => {
        if (!writeCell(row, column, text)) return;
        setRowsVersion((version) => version + 1);
      },
    },
    deletion: {
      eligible: (_row, column) => dataColumn(column) !== SELECT_COLUMN,
      commit: ({ bounds, cells }) => {
        for (const cell of cells) writeCell(cell.row, cell.column, "");
        setDeletionText(boundsText(bounds) + "/" + String(cells.length));
        setRowsVersion((version) => version + 1);
      },
    },
    ...(AREA_FILL
      ? {
          fillArea: {
            area: () => selectionBinding.range(),
            change: (preview) => {
              if (fillOutput.current !== null) fillOutput.current.textContent = rangeText(preview?.range);
              if (fillFactsOutput.current !== null) {
                fillFactsOutput.current.textContent = preview === undefined
                  ? "none"
                  : (preview.direction ?? "inside") + ":" + (preview.altKey ? "alt" : "plain");
              }
            },
            commit: (fill) => {
              const source = fill.sourceBounds;
              const height = source.bottom - source.top + 1;
              const width = source.right - source.left + 1;
              const wrap = (value: number, size: number): number => ((value % size) + size) % size;
              for (let row = fill.fillBounds.top; row <= fill.fillBounds.bottom; row += 1) {
                for (let column = fill.fillBounds.left; column <= fill.fillBounds.right; column += 1) {
                  const from = fill.altKey
                    ? { row: source.top, column: source.left }
                    : { row: source.top + wrap(row - source.top, height), column: source.left + wrap(column - source.left, width) };
                  writeCell(row, column, readCell(from.row, from.column));
                }
              }
              if (fillCommitOutput.current !== null) {
                fillCommitOutput.current.textContent = fill.direction + " " + boundsText(fill.fillBounds) + (fill.altKey ? " alt" : "");
              }
              setRowsVersion((version) => version + 1);
            },
            extend: (source) => {
              if (fillExtendOutput.current !== null) fillExtendOutput.current.textContent = boundsText(source);
            },
          },
        }
      : {
          fill: {
            change: (range) => {
              if (fillOutput.current !== null) fillOutput.current.textContent = rangeText(range);
            },
            commit: ({ source, target }) => {
              const value = readCell(source.row, source.column);
              if (value === undefined) return;
              const top = Math.min(source.row, target.row);
              const bottom = Math.max(source.row, target.row);
              for (let row = top; row <= bottom; row += 1) {
                if (row !== source.row) writeCell(row, source.column, value);
              }
              setRowsVersion((version) => version + 1);
            },
          },
        }),
    autoscroll: {},
  });

  useLayoutEffect(() => {
    const scope = scroller.current;
    if (scope === null) return;

    const edit = createInlineEdit({
      escape: "save",
      adapter: plaintextEditAdapter({ draftUndo: true, arrowNavigation: true }),
      navigate: (id, details) => {
        const cell = parseCellId(id);
        if (cell === undefined) return;
        const arrow = (() => {
          switch (details.reason) {
            case "arrow-up-key": return { row: -1, column: 0 };
            case "arrow-down-key": return { row: 1, column: 0 };
            case "arrow-left-key": return { row: 0, column: -1 };
            case "arrow-right-key": return { row: 0, column: 1 };
            default: return undefined;
          }
        })();
        const direction = details.event instanceof KeyboardEvent && details.event.shiftKey ? -1 : 1;
        const next = arrow === undefined
          ? {
              row: cell.row,
              column: Math.max(0, Math.min(COLUMNS - 1, cell.column + direction)),
            }
          : {
              row: Math.max(0, Math.min(rowsRef.current.length - 1, cell.row + arrow.row)),
              column: Math.max(0, Math.min(COLUMNS - 1, cell.column + arrow.column)),
            };
        activateCell(next.row, next.column, { focus: true });
      },
      value: (id) => {
        const cell = parseCellId(id);
        return cell === undefined ? "" : readCell(cell.row, cell.column);
      },
      commit: (id, text) => {
        const cell = parseCellId(id);
        if (cell === undefined || !writeCell(cell.row, cell.column, text)) return false;
        setRowsVersion((version) => version + 1);
        return true;
      },
      onChange: (phase) => {
        setEditingId(phase.kind === "editing" ? phase.id : null);
      },
    });
    editor.current = edit;
    let pressedActiveId: string | null = null;
    const onPointerDown = (event: PointerEvent): void => {
      pressedActiveId = null;
      if (!(event.target instanceof Element)) return;
      const cellTarget = event.target.closest("[data-row][data-col]");
      if (cellTarget === null) return;
      const address = cellAddress(cellTarget);
      const active = readActiveCell();
      if (address !== undefined && active !== undefined && address.row === active.row && address.column === active.column) {
        pressedActiveId = cellId(address);
      }
    };
    const onClick = (event: MouseEvent): void => {
      if (!(event.target instanceof Element) || event.target.closest("[data-cell-fill-handle]") !== null) return;
      const cellTarget = event.target.closest("[data-row][data-col]");
      if (cellTarget === null) return;
      const address = cellAddress(cellTarget);
      if (address !== undefined && isSelectVisualCell(address) && pressedActiveId === cellId(address)) {
        openPicker(address);
      }
    };

    const onDoubleClick = (event: MouseEvent): void => {
      if (!(event.target instanceof Element)) return;
      const cellElementTarget = event.target.closest("[data-row][data-col]");
      if (cellElementTarget === null) return;
      const address = cellAddress(cellElementTarget);
      if (address !== undefined && isSelectVisualCell(address)) {
        openPicker(address);
        return;
      }
      if (address !== undefined) edit.dblclick(event, cellId(address));
    };

    scope.addEventListener("dblclick", onDoubleClick);
    document.addEventListener("pointerdown", onPointerDown, true);
    scope.addEventListener("click", onClick);
    return () => {
      scope.removeEventListener("dblclick", onDoubleClick);
      document.removeEventListener("pointerdown", onPointerDown, true);
      scope.removeEventListener("click", onClick);
      edit.dispose();
      editor.current = null;
    };
  }, [activateCell, openPicker, readActiveCell]);

  useLayoutEffect(() => {
    if (editingId === null) return;
    const scope = scroller.current;
    const edit = editor.current;
    const editorElement = scope?.querySelector<HTMLElement>("[data-cell-editor]");
    if (editorElement === null || editorElement === undefined || edit === null) return;
    return edit.bindInput(editorElement);
  }, [editingId]);

  const scopedRowIds = rowIdsInScope();
  const selectedRowIdSet = new Set(rowSelection.ids);
  const visualSelectedRowIds = scopedRowIds.filter((id) => selectedRowIdSet.has(id));
  const allRowsSelected = scopedRowIds.length > 0 && scopedRowIds.every((id) => selectedRowIdSet.has(id));
  const someRowsSelected = scopedRowIds.some((id) => selectedRowIdSet.has(id));
  const rowSelectionText =
    String(rowSelection.ids.length) +
    "|anchor:" +
    (rowSelection.anchor ?? "-") +
    "|rows:" +
    visualSelectedRowIds.slice(0, 12).join(",") +
    "|last:" +
    (visualSelectedRowIds[visualSelectedRowIds.length - 1] ?? "-");

  return (
    <>
      <Popover
        open={pickerId !== null}
        onOpenChange={(next) => {
          if (!next) setPickerId(null);
        }}
      >
        <PopoverContent
          label="Select option"
          className="e2e-select-picker"
          side="bottom"
          align="start"
          initialFocus="[data-select-search]"
          finalFocus={() => {
            const cell = pickerCell.current;
            const scope = scroller.current;
            return cell === null || scope === null ? null : findCellElement(scope, cell);
          }}
          anchor={() => {
            const cell = pickerCell.current;
            const scope = scroller.current;
            return cell === null || scope === null ? null : findCellElement(scope, cell);
          }}
          data-select-picker=""
        >
          <Command key={pickerId ?? "closed"} defaultQuery={pickerDraft} onRun={choosePickerValue}>
            <CommandInput aria-label="Search options" data-select-search="" placeholder="Search options" />
            <CommandEmpty>No options found.</CommandEmpty>
            <CommandList>
              {SELECT_OPTIONS.map((option) => (
                <CommandItem key={option} value={option}>
                  {option}
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <output ref={rangeOutput} data-cell-range-text="">none</output>
      <output ref={activeOutput} data-active-cell-text="">none</output>
      <output ref={fillOutput} data-fill-range-text="">none</output>
      <div hidden>
        <output ref={fillFactsOutput} data-fill-facts-text="">none</output>
        <output ref={fillCommitOutput} data-fill-commit-text="">none</output>
        <output ref={fillExtendOutput} data-fill-extend-text="">none</output>
      </div>
      <output data-cell-deletion-text="">{deletionText}</output>
      <output data-row-order-text="">
        {rows.slice(0, 12).map((row) => row.id).join(",") + "|row2at:" + String(rows.findIndex((row) => row.id === "row-2"))}
      </output>
      <output data-column-order-text="">{columnOrder.join(",")}</output>
      <output data-row-selection-text="">{rowSelectionText}</output>
      <output data-query-text="">
        {QUERY_BACKED
          ? queryScope +
            "|pages:" +
            String(rowsQuery.data?.pages.length ?? 0) +
            "|rows:" +
            String(rows.length) +
            "|total:" +
            String(rowsQuery.data?.pages[0]?.total ?? 0) +
            "|more:" +
            String(rowsQuery.hasNextPage === true) +
            "|fetching:" +
            String(rowsQuery.isFetchingNextPage)
          : "memory"}
      </output>
      <output data-query-write-settled-text="">{String(settledCellWrites)}</output>
      <output data-query-reset-text="">{String(querySelectionResetCount)}</output>
      <output data-query-order-overlay-text="">{String(rowOrderOverride !== null)}</output>
      <output data-query-boundary-text="">
        {["row-58", "row-59", "row-1", "row-60", "row-61"].map((id) => id + ":" + String(rows.findIndex((row) => row.id === id))).join(",")}
      </output>
      {QUERY_BACKED ? (
        <>
          <button type="button" data-query-scope-toggle="" onClick={() => setQueryScope((scope) => (scope === "all" ? "even" : "all"))}>
            {queryScope}
          </button>
          <button
            type="button"
            data-query-refresh=""
            onClick={() => void queryClient.invalidateQueries({ queryKey: ["cell-grid-rows", queryScope] })}
          >
            refresh
          </button>
          <button type="button" data-query-pagination-toggle="" onClick={() => setPaginationPaused((paused) => !paused)}>
            {paginationPaused ? "resume pages" : "pause pages"}
          </button>
          <button type="button" data-query-server-edit="" onClick={() => gridBackend.writeServerCell("row-2", 1, "server remote")}>
            server edit
          </button>
          <button type="button" data-query-server-edit-row1="" onClick={() => gridBackend.writeServerCell("row-1", 1, "server wins")}>
            server edit row 1
          </button>
        </>
      ) : null}
      <div
        ref={dragOverlay.ref}
        className="e2e-cell-grid-row-overlay"
        aria-hidden={true}
        data-active={rowOverlayActive ? "" : undefined}
        data-cell-grid-row-overlay=""
      >
        {rowOverlayText}
      </div>
      <div role="grid" aria-rowcount={rows.length} aria-colcount={COLUMNS} className="e2e-cell-grid-frame">
        <div ref={columnZone.ref} data-zone="columns" role="row" className="e2e-cell-grid-header">
          <div role="columnheader" className="e2e-cell-grid-select-header">
            <input
              type="checkbox"
              aria-label="Select all rows"
              data-row-select-all=""
              checked={allRowsSelected}
              ref={(input) => {
                if (input !== null) input.indeterminate = someRowsSelected && !allRowsSelected;
              }}
              onChange={(event) => {
                event.stopPropagation();
                toggleAllRows();
              }}
              onClick={(event) => event.stopPropagation()}
              onPointerDown={(event) => event.stopPropagation()}
            />
          </div>
          {columnOrder.map((columnId) => (
            <GridColumnView key={columnId} dnd={dnd} id={columnId} />
          ))}
        </div>
        <div ref={gridRef} data-cell-grid="" role="rowgroup" className="e2e-cell-grid" tabIndex={0}>
          <div className="e2e-cell-grid-spacer" style={{ height: list.total }}>
            {list.items.map((row) => {
              const rowData = rows[row.index];
              return rowData === undefined ? null : (
                <GridRowView
                  key={rowData.id}
                  dnd={dnd}
                  id={rowData.id}
                  index={row.index}
                  top={row.start}
                  measure={list.measure}
                  cells={rowData.cells}
                  columns={visualColumnOrder}
                  editingId={editingId}
                  fillHandle={fillHandle}
                  rowSelected={selectedRowIdSet.has(rowData.id)}
                  onToggleRowSelected={toggleRowSelected}
                />
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
}

export function mount(root: HTMLElement): void {
  const queryClient = new QueryClient();
  createRoot(root).render(
    <QueryClientProvider client={queryClient}>
      <Grid />
    </QueryClientProvider>,
  );
}
