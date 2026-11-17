import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import {
  columnWindowFromIndex,
  createSizeIndex,
  gridWindow,
} from "@ui-kit/virtual";
import type { Experiment } from "../types";

// A spreadsheet: 20,000 rows by 500 columns, both windowed, with a frozen header row and a
// frozen index column. Nothing here enumerates the grid — 10,000,000 cells exist as numbers
// and never as elements.
//
// What is worth watching:
//  - scroll to the far corner. The DOM never holds more than a screenful of cells, and the
//    readout says how many actually exist. tanstack/virtual windows one axis, so the same
//    sheet there is a row window whose every row is 500 cells.
//  - the frozen edges. The header stays while rows move, the index column stays while
//    columns move, and neither is re-created when the window passes over it — the window
//    reports a frozen index only while it is outside the window.
//  - the row heights. Every fifth row is taller, and a cell's own height is reported by the
//    engine's prefix sums, so a row's top is O(log n) rather than a running total that drifts.
//
// The engine calls this file makes are the whole implementation: `gridWindow` for the band,
// `columnWindowFromIndex` for the horizontal band, `createSizeIndex` for the geometry. There
// is no per-cell state and no measurement loop, because the sizes are a function of the index.

const ROWS = 20_000;
/** The header's own height, which the frozen column starts below. */
const HEADER_HEIGHT = 26;
const COLUMNS = 500;
/** The tallest a row gets, which is the estimate the index is built from. */
const ROW_BASE = 26;

/** A row's height: every fifth row carries a subtitle and is taller. */
function rowHeight(row: number): number {
  return row % 5 === 0 ? ROW_BASE + 18 : ROW_BASE;
}

/** A deterministic cell label, so two loads paint the same sheet. */
function label(row: number, column: number): string {
  const letter = String.fromCharCode(65 + (column % 26));
  return `${letter}${String(row + 1)}`;
}

/** A cell's value: a stable pseudo-number, so the sheet looks like data. */
function value(row: number, column: number): string {
  const seed = (row * 7_919 + column * 104_729) % 100_000;
  return (seed / 100).toFixed(2);
}

interface Geometry {
  readonly rows: ReturnType<typeof createSizeIndex>;
  readonly columns: ReturnType<typeof createSizeIndex>;
}

function buildGeometry(): Geometry {
  return {
    rows: createSizeIndex({ count: ROWS, estimate: rowHeight }),
    columns: createSizeIndex({ count: COLUMNS, estimate: () => 120 }),
  };
}

export function GridExperiment(): JSX.Element {
  const scroller = useRef<HTMLDivElement | null>(null);
  const [geometry] = useState<Geometry>(buildGeometry);
  const [scroll, setScroll] = useState({ top: 0, left: 0 });
  const [viewport, setViewport] = useState({ height: 0, width: 0 });
  const [rendered, setRendered] = useState(0);

  // The element's own box, so the window follows a resize without a magic number.
  //
  // `ResizeObserver` is read off the global rather than assumed: jsdom — which the example
  // contract test runs in — has none, and the first version threw on mount there. The window
  // still works without it (the initial read is the box at mount); what is lost is following a
  // resize, which a test environment does not do anyway.
  useEffect(() => {
    const element = scroller.current;
    if (element === null) return undefined;
    const read = (): void => {
      setViewport({ height: element.clientHeight, width: element.clientWidth });
    };
    read();
    const Observer = (globalThis as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
    if (Observer === undefined) return undefined;
    const observer = new Observer(read);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);

  const onScroll = useCallback((event: React.UIEvent<HTMLDivElement>) => {
    const element = event.currentTarget;
    setScroll({ top: element.scrollTop, left: element.scrollLeft });
  }, []);

  // One band computation per render. The window is the only thing this component computes;
  // every offset a cell is placed at comes from the index the engine owns.
  const band = gridWindow({
    rowCount: ROWS,
    columnCount: COLUMNS,
    rowSize: rowHeight,
    columnSize: 120,
    rowIndex: geometry.rows,
    columnIndex: geometry.columns,
    scrollTop: scroll.top,
    scrollLeft: scroll.left,
    viewportHeight: Math.max(1, viewport.height),
    viewportWidth: Math.max(1, viewport.width),
    overscan: 2,
  });
  // The frozen column's width, so the body can be offset past it.
  const frozenWidth = 72;
  const columns = columnWindowFromIndex(geometry.columns, {
    scrollX: scroll.left,
    viewportWidth: Math.max(1, viewport.width) - frozenWidth,
    overscan: 2,
  });

  // Rows are positioned *inside* the window layer, not at their absolute sheet offsets: the
  // layer already carries the band's offset as one transform, so a row's own `top` is the
  // distance from the band's start. Writing the absolute offset in both places doubles it —
  // at scroll 100,000 the first rendered row sat at y 100,214 instead of 270, which is why the
  // browser probe found zero cells inside the viewport while the sheet had quietly scrolled.
  //
  // Columns use the same relative rule against the horizontal band for the same reason.
  const rowOrigin = band.rows.offset;
  const columnOrigin = columns.offset;
  const rows: JSX.Element[] = [];
  for (let row = band.rows.start; row < band.rows.end; row += 1) {
    const y = geometry.rows.offsetOf(row) - rowOrigin;
    const height = geometry.rows.sizeOf(row);
    const cells: JSX.Element[] = [];
    for (let column = columns.start; column < columns.end; column += 1) {
      const x = geometry.columns.offsetOf(column) - columnOrigin;
      cells.push(
        <div
          key={column}
          data-example="grid-cell"
          className="grid-cell"
          style={{ left: x, width: geometry.columns.sizeOf(column), height }}
        >
          {value(row, column)}
        </div>,
      );
    }
    // No row number inside the row: it lives in the frozen column, which is the only place
    // it can stay visible while the sheet scrolls sideways. Rendering it here too made the
    // browser gate read the wrong element — the probe found a `.grid-stub` at x 366, inside a
    // row that had been offset past the frozen column.
    rows.push(
      // The horizontal band's offset is a transform on the row, exactly as the vertical band's
      // is a transform on the window. Cells inside are then relative to their row, so a row is
      // one translate and its cells are `left` within the visible strip rather than absolute
      // positions tens of thousands of pixels wide.
      <div
        key={row}
        data-example="grid-row"
        className="grid-row"
        style={{ top: y, height, transform: `translate3d(${frozenWidth + columnOrigin}px, 0, 0)` }}
      >
        {cells}
      </div>,
    );
  }

  // The cell count is reported after paint, so the readout is what actually exists.
  useEffect(() => {
    setRendered(band.rows.end - band.rows.start === 0 ? 0 : (band.rows.end - band.rows.start) * (columns.end - columns.start));
  });

  return (
    // The root carries the experiment's own id: the example contract test walks every
    // experiment by id and asserts it can find the root, which is what keeps a demo from
    // registering one id and rendering a different one.
    <div data-example="grid-two-axis" className="grid-sheet">
      <div className="grid-readout" data-example="grid-readout">
        <span>
          <strong>{ROWS.toLocaleString()}</strong> rows × <strong>{COLUMNS}</strong> columns
        </span>
        <span>
          <strong>{(ROWS * COLUMNS).toLocaleString()}</strong> cells in the data
        </span>
        <span>
          <strong data-example="grid-rendered">{rendered}</strong> cells in the DOM
        </span>
        <span>
          rows {band.rows.start}–{band.rows.end} · columns {columns.start}–{columns.end}
        </span>
      </div>
      <div className="grid-stage">
      <div
        ref={scroller}
        data-example="grid-scroller"
        className="grid-scroller"
        onScroll={onScroll}
        tabIndex={0}
      >
        {/*
          Two coordinate spaces, and keeping them apart is the whole of this layout.

          The body is in *content* space: it is as tall as the sheet and as wide as the sheet,
          which is what gives the scroller its range. The rows inside it are placed at the
          engine's absolute offsets and translated by the band's offset — one style write per
          commit.

          The header and the index column are in *viewport* space: they must not move when the
          content scrolls. A `position: sticky` element is measured against its nearest
          scrolling ancestor, so it only pins correctly as a direct child of the scroller — and
          even then a `sticky` box inside a translated/overflowing layer is the kind of thing
          that works until it does not. They are therefore siblings of the body, positioned
          with `position: absolute` against the scroller and moved by an *inverse* translate:
          the header by the horizontal scroll only (it must follow the columns), the index
          column by the vertical scroll only (it must follow the rows). The browser gate reads
          both against the scroller's own box, which is what caught the first version: it used
          content-space coordinates for the frozen layers too, and at the far corner the index
          column sat 59,000px to the left.
        */}
        <div className="grid-body" style={{ height: band.rows.total, width: band.columns.total + frozenWidth }}>
          <div className="grid-window" style={{ transform: `translate3d(0, ${band.rows.offset}px, 0)` }}>
            {rows}
          </div>
        </div>
      </div>
        <div className="grid-header" data-example="grid-header" style={{ width: viewport.width }}>
          <div className="grid-corner" style={{ width: frozenWidth }}>
            #
          </div>
          <div className="grid-header-window" style={{ width: Math.max(0, viewport.width - frozenWidth) }}>
            {/*
              The header's inner layer carries the *same* transform the body's window layer
              does, less the horizontal scroll: the header is in viewport space, so it has no
              band offset of its own to inherit. Deriving it from `columnOrigin` rather than
              recomputing a prefix sum keeps one source for the geometry.
            */}
            <div style={{ transform: `translate3d(${columnOrigin - scroll.left}px, 0, 0)` }}>
              {Array.from({ length: Math.max(0, columns.end - columns.start) }, (_, offset) => {
                const column = columns.start + offset;
                return (
                  <div
                    key={column}
                    data-example="grid-header-cell"
                    className="grid-header-cell"
                    style={{
                      left: geometry.columns.offsetOf(column) - columnOrigin,
                      width: geometry.columns.sizeOf(column),
                    }}
                  >
                    {String.fromCharCode(65 + (column % 26))}
                    {column >= 26 ? String(Math.floor(column / 26)) : ""}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        <div
          className="grid-stubs"
          data-example="grid-stubs"
          style={{ width: frozenWidth, height: Math.max(0, viewport.height - HEADER_HEIGHT), top: HEADER_HEIGHT }}
        >
          <div style={{ transform: `translate3d(0, ${band.rows.offset - scroll.top}px, 0)` }}>
            {Array.from({ length: Math.max(0, band.rows.end - band.rows.start) }, (_, offset) => {
              const row = band.rows.start + offset;
              return (
                <div
                  key={row}
                  className="grid-stub"
                  style={{ top: geometry.rows.offsetOf(row) - rowOrigin, height: geometry.rows.sizeOf(row) }}
                >
                  {row + 1}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export const experiment: Experiment = {
  id: "grid-two-axis",
  group: "canvas",
  title: "A 10,000,000-cell sheet",
  blurb: "Both axes windowed from the same range maths, with a frozen header and a frozen index column.",
  tryThis: [
    "Scroll to the far corner: the DOM count stays in the hundreds.",
    "Scroll down and watch the header stay put; scroll right and watch the index column stay put.",
    "Resize the window: the band follows the box, not a prop.",
  ],
  uses: ["gridWindow", "columnWindowFromIndex", "createSizeIndex"],
  Component: GridExperiment,
};
