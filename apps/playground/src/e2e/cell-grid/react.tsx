import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { createInlineEdit, plaintextEditAdapter, type InlineEditBinding } from "@bevelo/core/inline-edit";
import { cellBounds, type CellAddress, type CellBounds, type CellRange } from "@bevelo/core/foundation/cells";
import { frameLoopOf } from "@bevelo/runtime";
import { axisOverlap } from "@bevelo/dnd/axis-overlap";
import { autoscroll, virtualZones } from "@bevelo/dnd/dom";
import type { SourceShape, ZoneSpec } from "@bevelo/dnd/dom";
import { useDnd, useDragItem, useDropZone, type Dnd } from "@bevelo/react/dnd";
import { useVirtualizer } from "@bevelo/react/virtual";
import { useCellOperations } from "@bevelo/react/cell-operations";
import { useCellSelection, useCellSelectionActive } from "@bevelo/react/cell-selection";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList, Popover, PopoverContent } from "@bevelo/react";
import { applyList, label } from "../shared";

const ROWS = 1000;
const COLUMNS = 5;
const ROW_HEIGHT = 36;
const SELECT_COLUMN = 4;
const SELECT_OPTIONS = ["Open", "Done", "Blocked"];
const rowKey = (index: number): string => "row-" + String(index);

interface GridRow {
  readonly id: string;
  readonly cells: string[];
}

type GridDnd = Dnd<"move", ZoneSpec<SourceShape>>;

const ROW_ENTITY = { type: "collection-row", scope: "integrated-grid" } as const;
const ROWS_ENTITY = { type: "collection-rows", scope: "integrated-grid" } as const;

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

function activeText(cell: CellAddress | undefined): string {
  return cell === undefined ? "none" : String(cell.row) + ":" + String(cell.column);
}

function isSelectCell(cell: CellAddress): boolean {
  return cell.column === SELECT_COLUMN;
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

function GridRowView({
  dnd,
  id,
  index,
  top,
  measure,
  cells,
  editingId,
  activeCell,
}: {
  readonly dnd: GridDnd;
  readonly id: string;
  readonly index: number;
  readonly top: number;
  readonly measure: (el: Element | null) => void;
  readonly cells: readonly string[];
  readonly editingId: string | null;
  readonly activeCell: CellAddress | undefined;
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
    <div ref={ref} data-key={id} role="row" className="e2e-cell-grid-row" style={{ top }}>
      {Array.from({ length: COLUMNS }, (_, column) => (
        <div
          key={column}
          data-row={index}
          data-col={column}
          role="gridcell"
          className="e2e-cell-grid-cell"
        >
          {column === 0 && editingId !== cellId({ row: index, column }) ? (
            <span
              ref={item.handleRef}
              {...item.attrs}
              data-handle=""
              data-row-drag-handle=""
              className="e2e-row-drag-handle"
              aria-label={"Move " + id}
            />
          ) : null}
          {editingId === cellId({ row: index, column }) ? (
            <div data-cell-editor="" aria-label="Edit cell" role="textbox" aria-multiline="true" contentEditable="plaintext-only" />
          ) : (
            cells[column] ?? ""
          )}
          {activeCell?.row === index && activeCell.column === column && editingId !== cellId({ row: index, column }) ? (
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
  const rangeOutput = useRef<HTMLOutputElement | null>(null);
  const activeOutput = useRef<HTMLOutputElement | null>(null);
  const rowsData = useRef<GridRow[] | null>(null);
  const [, setRowsVersion] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletionText, setDeletionText] = useState("none");
  const [pickerId, setPickerId] = useState<string | null>(null);
  const [pickerDraft, setPickerDraft] = useState("");
  const pickerCell = useRef<CellAddress | null>(null);
  if (rowsData.current === null) {
    rowsData.current = Array.from({ length: ROWS }, (_, row) => ({
      id: rowKey(row),
      cells: Array.from({ length: COLUMNS }, (_, column) =>
        row === 0 && column === 0
          ? "=danger\nline"
          : column === SELECT_COLUMN
            ? (SELECT_OPTIONS[row % SELECT_OPTIONS.length] ?? "Open")
            : "r" + String(row) + "c" + String(column),
      ),
    }));
  }
  const readCell = (row: number, column: number): string => rowsData.current?.[row]?.cells[column] ?? "";
  const writeCell = (row: number, column: number, text: string): boolean => {
    const target = rowsData.current?.[row];
    if (target === undefined) return false;
    target.cells[column] = text;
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
    count: rowsData.current.length,
    key: (index) => rowsData.current?.[index]?.id ?? String(index),
    estimate: ROW_HEIGHT,
    overscan: 2,
    frame,
    initialRect: { width: 620, height: 288 },
  });
  const scrollToIndex = list.scrollToIndex;
  const plugins = useMemo(() => [axisOverlap(), virtualZones(), autoscroll()] as const, []);
  const dnd = useDnd({
    plugins,
    label,
    onDrop: (result) => {
      if (result.zone !== "rows") return;
      const current = rowsData.current ?? [];
      const nextIds = applyList(current.map((row) => row.id), result);
      const byId = new Map(current.map((row) => [row.id, row]));
      rowsData.current = nextIds.flatMap((id) => {
        const row = byId.get(id);
        return row === undefined ? [] : [row];
      });
      setRowsVersion((version) => version + 1);
    },
  });
  const rowZone = useDropZone(dnd, { id: "rows", source: list.source, entity: ROWS_ENTITY });
  const gridRef = useCallback(
    (el: HTMLDivElement | null) => {
      scroller.current = el;
      return rowZone.ref(el);
    },
    [rowZone.ref],
  );
  const selectionBinding = useCellSelection({
    scope: () => scroller.current,
    rows: () => ROWS,
    columns: () => COLUMNS,
    pageRows: () => 8,
    frame,
    reveal: (cell) => scrollToIndex(cell.row, { align: "auto", behavior: "instant" }),
    retainActive: (cell) => {
      const id = rowsData.current?.[cell.row]?.id;
      return id === undefined ? () => {} : list.retain([id]);
    },
    ignore: "[data-cell-fill-handle],[data-row-drag-handle]",
    beforeKeydown(event, active) {
      if (active !== undefined && isSelectCell(active)) {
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
  const {
    active: readActiveCell,
    activate: activateCell,
  } = selectionBinding;
  const activeCell = useCellSelectionActive(selectionBinding);

  useCellOperations({
    scope: () => scroller.current,
    rows: () => ROWS,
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
      eligible: (_row, column) => column !== 4,
      commit: ({ bounds, cells }) => {
        for (const cell of cells) writeCell(cell.row, cell.column, "");
        setDeletionText(boundsText(bounds) + "/" + String(cells.length));
        setRowsVersion((version) => version + 1);
      },
    },
    fill: {
      change: (range) => {
        if (fillOutput.current !== null) fillOutput.current.textContent = rangeText(range);
      },
      commit: ({ source, target }) => {
        const value = rowsData.current?.[source.row]?.cells[source.column];
        if (value === undefined) return;
        const top = Math.min(source.row, target.row);
        const bottom = Math.max(source.row, target.row);
        for (let row = top; row <= bottom; row += 1) {
          if (row !== source.row) writeCell(row, source.column, value);
        }
        setRowsVersion((version) => version + 1);
      },
    },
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
              row: Math.max(0, Math.min(ROWS - 1, cell.row + arrow.row)),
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
      if (address !== undefined && isSelectCell(address) && pressedActiveId === cellId(address)) {
        openPicker(address);
      }
    };

    const onDoubleClick = (event: MouseEvent): void => {
      if (!(event.target instanceof Element)) return;
      const cellElementTarget = event.target.closest("[data-row][data-col]");
      if (cellElementTarget === null) return;
      const address = cellAddress(cellElementTarget);
      if (address !== undefined && isSelectCell(address)) {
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
      <output data-cell-deletion-text="">{deletionText}</output>
      <output data-row-order-text="">
        {(rowsData.current ?? []).slice(0, 12).map((row) => row.id).join(",") + "|row2at:" + String((rowsData.current ?? []).findIndex((row) => row.id === "row-2"))}
      </output>
      <div ref={gridRef} data-cell-grid="" role="grid" aria-rowcount={ROWS} aria-colcount={COLUMNS} className="e2e-cell-grid" tabIndex={0}>
        <div className="e2e-cell-grid-spacer" style={{ height: list.total }}>
          {list.items.map((row) => {
            const rowData = rowsData.current?.[row.index];
            return rowData === undefined ? null : (
              <GridRowView
                key={rowData.id}
                dnd={dnd}
                id={rowData.id}
                index={row.index}
                top={row.start}
                measure={list.measure}
                cells={rowData.cells}
                editingId={editingId}
                activeCell={activeCell}
              />
            );
          })}
        </div>
      </div>
    </>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(<Grid />);
}
