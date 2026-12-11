import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { createCellClipboard } from "@bevelo/core/cell-clipboard";
import { createCellDeletion } from "@bevelo/core/cell-deletion";
import { createCellFill } from "@bevelo/core/cell-fill";
import { bindCellSelection, type CellSelectionBinding } from "@bevelo/core/cell-selection";
import { createInlineEdit, plaintextEditAdapter, type InlineEditBinding } from "@bevelo/core/inline-edit";
import { cellBounds, type CellAddress, type CellBounds, type CellRange } from "@bevelo/core/foundation/cells";
import { frameLoopOf, scrollerOf, startAutoscroll, type Point } from "@bevelo/runtime";
import { useVirtualizer } from "@bevelo/react/virtual";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList, Popover, PopoverContent } from "@bevelo/react";

const ROWS = 1000;
const COLUMNS = 5;
const ROW_HEIGHT = 36;
const SELECT_COLUMN = 4;
const SELECT_OPTIONS = ["Open", "Done", "Blocked"];
const rowKey = (index: number): string => "row-" + String(index);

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

function inRange(range: CellRange | undefined, row: number, column: number): boolean {
  if (range === undefined) return false;
  const box = cellBounds(range);
  return row >= box.top && row <= box.bottom && column >= box.left && column <= box.right;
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

function Grid() {
  const scroller = useRef<HTMLDivElement | null>(null);
  const pointer = useRef<Point | null>(null);
  const gridBinding = useRef<CellSelectionBinding | null>(null);
  const editor = useRef<InlineEditBinding | null>(null);
  const values = useRef<string[][] | null>(null);
  const [, setValuesVersion] = useState(0);
  const [selection, setSelection] = useState<CellRange | undefined>();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [fillPreview, setFillPreview] = useState<CellRange | undefined>();
  const [deletionText, setDeletionText] = useState("none");
  const [activeCell, setActiveCell] = useState<CellAddress | undefined>();
  const [pickerId, setPickerId] = useState<string | null>(null);
  const [pickerDraft, setPickerDraft] = useState("");
  const pickerCell = useRef<CellAddress | null>(null);
  if (values.current === null) {
    values.current = Array.from({ length: ROWS }, (_, row) =>
      Array.from({ length: COLUMNS }, (_, column) =>
        row === 0 && column === 0
          ? "=danger\nline"
          : column === SELECT_COLUMN
            ? (SELECT_OPTIONS[row % SELECT_OPTIONS.length] ?? "Open")
            : "r" + String(row) + "c" + String(column),
      ),
    );
  }
  const openPicker = useCallback((cell: CellAddress, draft = ""): void => {
    pickerCell.current = { row: cell.row, column: cell.column };
    setPickerDraft(draft);
    setPickerId(cellId(cell));
  }, []);

  const choosePickerValue = useCallback((value: string): void => {
    const cell = pickerCell.current;
    const targetRow = cell === null ? undefined : values.current?.[cell.row];
    if (cell !== null && targetRow !== undefined) {
      targetRow[cell.column] = value;
      setValuesVersion((version) => version + 1);
    }
    setPickerId(null);
  }, []);

  const frame = frameLoopOf(document);
  const list = useVirtualizer({
    scroller: () => scroller.current,
    count: ROWS,
    key: rowKey,
    estimate: ROW_HEIGHT,
    overscan: 2,
    frame,
    initialRect: { width: 620, height: 288 },
  });
  const scrollToIndex = list.scrollToIndex;

  useLayoutEffect(() => {
    const scope = scroller.current;
    if (scope === null) return;

    const selectionBinding = bindCellSelection(scope, {
      rows: () => ROWS,
      columns: () => COLUMNS,
      pageRows: () => 8,
      frame,
      reveal: (cell) => scrollToIndex(cell.row, { align: "auto", behavior: "instant" }),
      ignore: "[data-cell-fill-handle]",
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
        setSelection(state.range);
        setActiveCell(state.active);
      },
    });
    gridBinding.current = selectionBinding;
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
        selectionBinding.activate(next.row, next.column, { focus: true });
      },
      value: (id) => {
        const cell = parseCellId(id);
        return cell === undefined ? "" : values.current?.[cell.row]?.[cell.column] ?? "";
      },
      commit: (id, text) => {
        const cell = parseCellId(id);
        const gridValues = values.current;
        const targetRow = cell === undefined ? undefined : gridValues?.[cell.row];
        if (cell === undefined || targetRow === undefined) return false;
        targetRow[cell.column] = text;
        setValuesVersion((version) => version + 1);
        return true;
      },
      onChange: (phase) => {
        setEditingId(phase.kind === "editing" ? phase.id : null);
      },
    });
    editor.current = edit;
    const clipboard = createCellClipboard({
      rows: () => ROWS,
      columns: () => COLUMNS,
      active: () => selectionBinding.active(),
      range: () => selectionBinding.range(),
      read: (row, column) => values.current?.[row]?.[column] ?? "",
      write: (row, column, text) => {
        const gridValues = values.current;
        if (gridValues?.[row] === undefined) return;
        gridValues[row][column] = text;
        setValuesVersion((version) => version + 1);
      },
      select: (next) => selectionBinding.select(next),
    });
    const releaseClipboard = clipboard.bind(scope);
    const deletion = createCellDeletion({
      rows: () => ROWS,
      columns: () => COLUMNS,
      active: () => selectionBinding.active(),
      range: () => selectionBinding.range(),
      eligible: (_row, column) => column !== 4,
      commit: ({ bounds, cells }) => {
        const gridValues = values.current;
        if (gridValues === null) return;
        for (const cell of cells) {
          const targetRow = gridValues[cell.row];
          if (targetRow !== undefined) targetRow[cell.column] = "";
        }
        setDeletionText(boundsText(bounds) + "/" + String(cells.length));
        setValuesVersion((version) => version + 1);
      },
    });
    const releaseDeletion = deletion.bind(scope);
    const fill = createCellFill({
      rows: () => ROWS,
      columns: () => COLUMNS,
      source: () => selectionBinding.active(),
      frame,
      change: setFillPreview,
      commit: ({ source, target }) => {
        const gridValues = values.current;
        const value = gridValues?.[source.row]?.[source.column];
        if (gridValues === null || value === undefined) return;
        const top = Math.min(source.row, target.row);
        const bottom = Math.max(source.row, target.row);
        for (let row = top; row <= bottom; row += 1) {
          const targetRow = gridValues[row];
          if (row !== source.row && targetRow !== undefined) targetRow[source.column] = value;
        }
        setValuesVersion((version) => version + 1);
      },
    });
    const releaseFill = fill.bind(scope);
    const stopAutoscroll = startAutoscroll({
      frame,
      pointer: () => (selectionBinding.pointerAnchor() === undefined && fill.range() === undefined ? null : pointer.current),
      scrollers: () => [scrollerOf(scope)],
    });
    const trackPointer = (event: PointerEvent): void => {
      pointer.current = { x: event.clientX, y: event.clientY };
      if (selectionBinding.pointerAnchor() !== undefined || fill.range() !== undefined) frame.request();
    };
    const clearPointer = (): void => {
      pointer.current = null;
    };
    let pressedActiveId: string | null = null;
    const onPointerDown = (event: PointerEvent): void => {
      pressedActiveId = null;
      if (!(event.target instanceof Element)) return;
      const cellTarget = event.target.closest("[data-row][data-col]");
      if (cellTarget === null) return;
      const address = cellAddress(cellTarget);
      const active = selectionBinding.active();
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
    document.addEventListener("pointermove", trackPointer, true);
    document.addEventListener("pointerup", clearPointer, true);
    document.addEventListener("pointercancel", clearPointer, true);
    return () => {
      scope.removeEventListener("dblclick", onDoubleClick);
      document.removeEventListener("pointerdown", onPointerDown, true);
      scope.removeEventListener("click", onClick);
      document.removeEventListener("pointermove", trackPointer, true);
      document.removeEventListener("pointerup", clearPointer, true);
      document.removeEventListener("pointercancel", clearPointer, true);
      stopAutoscroll();
      releaseFill();
      fill.dispose();
      releaseDeletion();
      deletion.dispose();
      releaseClipboard();
      clipboard.dispose();
      edit.dispose();
      selectionBinding.dispose();
      editor.current = null;
      gridBinding.current = null;
    };
  }, [frame, openPicker, scrollToIndex]);

  useLayoutEffect(() => {
    gridBinding.current?.sync();
  });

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
      <output data-cell-range-text="">{rangeText(selection)}</output>
      <output data-active-cell-text="">{activeText(activeCell)}</output>
      <output data-fill-range-text="">{rangeText(fillPreview)}</output>
      <output data-cell-deletion-text="">{deletionText}</output>
      <div ref={scroller} data-cell-grid="" role="grid" aria-rowcount={ROWS} aria-colcount={COLUMNS} className="e2e-cell-grid" tabIndex={0}>
        <div className="e2e-cell-grid-spacer" style={{ height: list.total }}>
          {list.items.map((row) => (
            <div key={row.key} ref={list.measure} data-key={row.key} role="row" className="e2e-cell-grid-row" style={{ top: row.start }}>
              {Array.from({ length: COLUMNS }, (_, column) => (
                <div
                  key={column}
                  data-row={row.index}
                  data-col={column}
                  data-in-fill-preview={inRange(fillPreview, row.index, column) ? "" : undefined}
                  role="gridcell"
                  className="e2e-cell-grid-cell"
                >
                  {editingId === cellId({ row: row.index, column }) ? (
                    <div data-cell-editor="" aria-label="Edit cell" role="textbox" aria-multiline="true" contentEditable="plaintext-only" />
                  ) : (
                    values.current?.[row.index]?.[column] ?? ""
                  )}
                  {activeCell?.row === row.index &&
                  activeCell.column === column &&
                  fillPreview === undefined &&
                  editingId !== cellId({ row: row.index, column }) ? (
                    <button type="button" data-cell-fill-handle="" aria-label="Drag to fill cells" />
                  ) : null}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(<Grid />);
}
