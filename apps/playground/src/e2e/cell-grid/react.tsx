import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { createCellClipboard } from "@bevelo/core/cell-clipboard";
import { createCellDeletion } from "@bevelo/core/cell-deletion";
import { createCellFill } from "@bevelo/core/cell-fill";
import { createCellSelection, type CellSelection } from "@bevelo/core/cell-selection";
import { createInlineEdit, type InlineEditBinding } from "@bevelo/core/inline-edit";
import { createCellRange, type CellRangeBehaviour, type CellRangeChangeCause } from "@bevelo/core/interactions";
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
  const behavior = useRef<CellRangeBehaviour | null>(null);
  const selectionEngine = useRef<CellSelection | null>(null);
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
  if (selectionEngine.current === null) {
    selectionEngine.current = createCellSelection({ rows: () => ROWS, columns: () => COLUMNS, pageRows: () => 8 });
  }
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
  const tabStop = activeCell ?? { row: 0, column: 0 };

  useLayoutEffect(() => {
    const scope = scroller.current;
    const engine = selectionEngine.current;
    if (scope === null || engine === null) return;

    const publishSelection = (): void => {
      setSelection(engine.range());
      setActiveCell(engine.active());
    };
    const syncPointerRange = (next: CellRange | undefined, cause: CellRangeChangeCause): void => {
      if (cause === "program") return;
      if (next === undefined) engine.clear();
      else engine.select(next);
      publishSelection();
    };
    const cellElement = (cell: CellAddress): HTMLElement | null => findCellElement(scope, cell);
    const focusCell = (cell: CellAddress): void => {
      const mounted = cellElement(cell);
      if (mounted !== null) {
        mounted.focus();
        return;
      }
      scope.focus({ preventScroll: true });
      scrollToIndex(cell.row, { align: "auto", behavior: "instant" });
      frame.request();
      let attempts = 0;
      let stop = (): void => {};
      stop = frame.job({
        kind: "write",
        beat: "commit",
        name: "cell-grid-focus-retry",
        run() {
          const target = cellElement(cell);
          if (target !== null) {
            target.focus();
            stop();
            return;
          }
          attempts += 1;
          if (attempts >= 4) {
            stop();
            return;
          }
          frame.request();
        },
      });
    };

    const range = createCellRange({ change: syncPointerRange, frame });
    behavior.current = range;
    const releaseRange = range.bind(scope, { ignore: "[data-cell-fill-handle]" });
    const edit = createInlineEdit({
      escape: "save",
      restoreFocus: (reason) => reason !== "tab-key",
      value: (id) => {
        const cell = parseCellId(id);
        return cell === undefined ? "" : values.current?.[cell.row]?.[cell.column] ?? "";
      },
      commit: (id, text, details) => {
        const cell = parseCellId(id);
        const gridValues = values.current;
        const targetRow = cell === undefined ? undefined : gridValues?.[cell.row];
        if (cell === undefined || targetRow === undefined) return false;
        targetRow[cell.column] = text;
        setValuesVersion((version) => version + 1);
        if (details.reason === "tab-key" && details.event instanceof KeyboardEvent) {
          const direction = details.event.shiftKey ? -1 : 1;
          const next = {
            row: cell.row,
            column: Math.max(0, Math.min(COLUMNS - 1, cell.column + direction)),
          };
          engine.activate(next.row, next.column);
          publishSelection();
          range.select(engine.range());
          focusCell(next);
        }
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
      active: () => engine.active(),
      range: () => engine.range(),
      read: (row, column) => values.current?.[row]?.[column] ?? "",
      write: (row, column, text) => {
        const gridValues = values.current;
        if (gridValues?.[row] === undefined) return;
        gridValues[row][column] = text;
        setValuesVersion((version) => version + 1);
      },
      select: (next) => {
        engine.select(next);
        publishSelection();
        range.select(next);
      },
    });
    const releaseClipboard = clipboard.bind(scope);
    const deletion = createCellDeletion({
      rows: () => ROWS,
      columns: () => COLUMNS,
      active: () => engine.active(),
      range: () => engine.range(),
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
      source: () => engine.active(),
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
      pointer: () => (behavior.current?.anchor() === undefined && fill.range() === undefined ? null : pointer.current),
      scrollers: () => [scrollerOf(scope)],
    });
    const trackPointer = (event: PointerEvent): void => {
      pointer.current = { x: event.clientX, y: event.clientY };
      if (behavior.current?.anchor() !== undefined || fill.range() !== undefined) frame.request();
    };
    const clearPointer = (): void => {
      pointer.current = null;
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return;
      const target = event.target;
      if (target instanceof Element && target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])") !== null) return;
      const active = engine.active();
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
          return;
        }
      } else if (active !== undefined && edit.keydown(event, cellId(active))) return;
      const handled = engine.key(event.key, {
        shift: event.shiftKey,
        ctrl: event.ctrlKey,
        meta: event.metaKey,
        alt: event.altKey,
        rtl: scope.closest<HTMLElement>("[dir]")?.dir === "rtl",
      });
      if (!handled) return;
      event.preventDefault();
      publishSelection();
      range.select(engine.range());
      const next = engine.active();
      if (next !== undefined) focusCell(next);
    };
    const onFocusIn = (event: FocusEvent): void => {
      if (engine.active() !== undefined || !(event.target instanceof Element)) return;
      const cell = event.target.closest("[data-row][data-col]");
      if (cell === null) return;
      const address = cellAddress(cell);
      if (address === undefined) return;
      engine.activate(address.row, address.column);
      publishSelection();
    };
    let pressedActiveId: string | null = null;
    const onPointerDown = (event: PointerEvent): void => {
      pressedActiveId = null;
      if (!(event.target instanceof Element)) return;
      const cellTarget = event.target.closest("[data-row][data-col]");
      if (cellTarget === null) return;
      const address = cellAddress(cellTarget);
      const active = engine.active();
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

    const onPointerUp = (event: PointerEvent): void => {
      if (event.target instanceof Element && event.target.closest("[data-cell-editor]") !== null) return;
      const active = engine.active();
      const mounted = active === undefined ? null : cellElement(active);
      if (mounted !== null) mounted.focus();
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

    scope.addEventListener("keydown", onKeyDown);
    scope.addEventListener("dblclick", onDoubleClick);
    scope.addEventListener("focusin", onFocusIn);
    document.addEventListener("pointerdown", onPointerDown, true);
    scope.addEventListener("click", onClick);
    scope.addEventListener("pointerup", onPointerUp);
    document.addEventListener("pointermove", trackPointer, true);
    document.addEventListener("pointerup", clearPointer, true);
    document.addEventListener("pointercancel", clearPointer, true);
    return () => {
      scope.removeEventListener("keydown", onKeyDown);
      scope.removeEventListener("dblclick", onDoubleClick);
      scope.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("pointerdown", onPointerDown, true);
      scope.removeEventListener("click", onClick);
      scope.removeEventListener("pointerup", onPointerUp);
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
      releaseRange();
      range.dispose();
      edit.dispose();
      editor.current = null;
      behavior.current = null;
    };
  }, [frame, openPicker, scrollToIndex]);

  useLayoutEffect(() => {
    if (editingId === null) return;
    const scope = scroller.current;
    const edit = editor.current;
    const input = scope?.querySelector<HTMLInputElement>("[data-cell-editor]");
    if (input === null || input === undefined || edit === null) return;
    return edit.bindInput(input);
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
      <div ref={scroller} data-cell-grid="" className="e2e-cell-grid" tabIndex={0}>
        <div className="e2e-cell-grid-spacer" style={{ height: list.total }}>
          {list.items.map((row) => (
            <div key={row.key} ref={list.measure} data-key={row.key} className="e2e-cell-grid-row" style={{ top: row.start }}>
              {Array.from({ length: COLUMNS }, (_, column) => (
                <div
                  key={column}
                  data-row={row.index}
                  data-col={column}
                  data-in-range={inRange(selection, row.index, column) ? "" : undefined}
                  data-in-fill-preview={inRange(fillPreview, row.index, column) ? "" : undefined}
                  data-active-cell={activeCell?.row === row.index && activeCell.column === column ? "" : undefined}
                  tabIndex={tabStop.row === row.index && tabStop.column === column ? 0 : -1}
                  className="e2e-cell-grid-cell"
                >
                  {editingId === cellId({ row: row.index, column }) ? (
                    <input data-cell-editor="" aria-label="Edit cell" />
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
