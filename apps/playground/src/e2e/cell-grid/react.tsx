import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { createInlineEdit, plaintextEditAdapter, type InlineEditBinding } from "@bevelo/core/inline-edit";
import { cellBounds, type CellAddress, type CellBounds, type CellRange } from "@bevelo/core/foundation/cells";
import { frameLoopOf } from "@bevelo/runtime";
import { useVirtualizer } from "@bevelo/react/virtual";
import { useCellOperations } from "@bevelo/react/cell-operations";
import { useCellSelection, useCellSelectionActive } from "@bevelo/react/cell-selection";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList, Popover, PopoverContent } from "@bevelo/react";

const ROWS = 1000;
const COLUMNS = 5;
const ROW_HEIGHT = 36;
const SELECT_COLUMN = 4;
const SELECT_OPTIONS = ["Open", "Done", "Blocked"];
const rowKey = (index: number): string => "row-" + String(index);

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

function Grid() {
  gridRenders += 1;
  window.__beveloCellGridRenders = gridRenders;
  const scroller = useRef<HTMLDivElement | null>(null);
  const editor = useRef<InlineEditBinding | null>(null);
  const fillOutput = useRef<HTMLOutputElement | null>(null);
  const rangeOutput = useRef<HTMLOutputElement | null>(null);
  const activeOutput = useRef<HTMLOutputElement | null>(null);
  const values = useRef<string[][] | null>(null);
  const [, setValuesVersion] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletionText, setDeletionText] = useState("none");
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
  const selectionBinding = useCellSelection({
    scope: () => scroller.current,
    rows: () => ROWS,
    columns: () => COLUMNS,
    pageRows: () => 8,
    frame,
    reveal: (cell) => scrollToIndex(cell.row, { align: "auto", behavior: "instant" }),
    retainActive: (cell) => list.retain([rowKey(cell.row)]),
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
      read: (row, column) => values.current?.[row]?.[column] ?? "",
      write: (row, column, text) => {
        const gridValues = values.current;
        if (gridValues?.[row] === undefined) return;
        gridValues[row][column] = text;
        setValuesVersion((version) => version + 1);
      },
    },
    deletion: {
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
    },
    fill: {
      change: (range) => {
        if (fillOutput.current !== null) fillOutput.current.textContent = rangeText(range);
      },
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
      <div ref={scroller} data-cell-grid="" role="grid" aria-rowcount={ROWS} aria-colcount={COLUMNS} className="e2e-cell-grid" tabIndex={0}>
        <div className="e2e-cell-grid-spacer" style={{ height: list.total }}>
          {list.items.map((row) => (
            <div key={row.key} ref={list.measure} data-key={row.key} role="row" className="e2e-cell-grid-row" style={{ top: row.start }}>
              {Array.from({ length: COLUMNS }, (_, column) => (
                <div
                  key={column}
                  data-row={row.index}
                  data-col={column}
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
