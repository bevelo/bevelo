// Cells are a foundation module: the rectangle a grid's selection covers, the
// tab-separated text that rectangle copies to, and the rows that text pastes
// back as. Every sheet-like surface needs those three answers, and all three are
// pure — rows in, text out, edges normalised — so they are testable without a
// grid, a clipboard or a browser.
//
// The format is TSV, which is what a spreadsheet puts on the clipboard and what
// one puts back. The one thing TSV cannot express is a cell that contains a tab
// or a newline; that limitation belongs to the format, not to this module, and
// cellsToText leaves such a cell alone rather than inventing an escape the other
// side would not understand.
//
// @stable — shipped: a component relies on this module, so its names follow semver.

/** A cell's position in a grid: zero-based row and column. */
export interface CellAddress {
  readonly row: number;
  readonly column: number;
}

/**
 * A selection: the cell it was started from and the cell it currently ends on.
 * The two may be in any order — a drag up and to the left is ordinary — so
 * nothing here assumes anchor before end.
 */
export interface CellRange {
  readonly anchor: CellAddress;
  readonly end: CellAddress;
}

/** A normalised rectangle: the smallest box that contains the range. */
export interface CellBounds {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

/**
 * The box a range covers, with top <= bottom and left <= right whatever order
 * the anchor and end were reached in. Edges are not clamped to the grid: the
 * caller knows the shape, and clamping here would change what the caller asked
 * for without being able to report it.
 */
export function cellBounds(range: CellRange): CellBounds {
  return {
    top: Math.min(range.anchor.row, range.end.row),
    bottom: Math.max(range.anchor.row, range.end.row),
    left: Math.min(range.anchor.column, range.end.column),
    right: Math.max(range.anchor.column, range.end.column),
  };
}

/**
 * The TSV text a rectangle of rows copies to.
 *
 * Without bounds the whole grid is copied, using the widest row as the column
 * count so ragged rows still produce a rectangle (a missing cell is an empty
 * one). With bounds the box is honoured even where it runs past the grid, for
 * the same reason: a copied block should keep the shape the reader selected.
 *
 * Rows are separated by "\n" and cells by "\t", with no trailing newline —
 * the convention a paste target trims anyway, and the one that makes a copy of
 * one cell a single cell rather than a cell and a blank line.
 */
export function cellsToText(
  rows: readonly (readonly string[])[],
  bounds?: CellBounds,
): string {
  if (rows.length === 0) {
    return "";
  }
  const box = bounds ?? { top: 0, bottom: rows.length - 1, left: 0, right: widest(rows) - 1 };
  if (box.bottom < box.top || box.right < box.left) {
    return "";
  }
  const lines: string[] = [];
  for (let row = box.top; row <= box.bottom; row += 1) {
    const cells = rows[row] ?? [];
    const line: string[] = [];
    for (let column = box.left; column <= box.right; column += 1) {
      line.push(cells[column] ?? "");
    }
    lines.push(line.join("\t"));
  }
  return lines.join("\n");
}

/**
 * The rows a clipboard's TSV text pastes as.
 *
 * Both line endings are accepted, because a Windows clipboard and a Unix one
 * disagree and neither is wrong. One trailing newline is dropped: a line
 * terminator at the end of the text marks the end of the last row, it is not an
 * extra empty row. A blank cell is preserved ("a<TAB>b" pastes as two cells,
 * and "a<TAB>" as two with the second empty), and empty text pastes nothing.
 */
export function textToCells(text: string): string[][] {
  if (text === "") {
    return [];
  }
  const normalised = text.replace(/\r\n?/g, "\n");
  const body = normalised.endsWith("\n") ? normalised.slice(0, -1) : normalised;
  if (body === "") {
    return [];
  }
  return body.split("\n").map((line) => line.split("\t"));
}

/**
 * The widest row, which is how many columns a grid without bounds has. An empty
 * grid has no columns, hence the zero rather than -1: it is the count, and a
 * count of nothing is zero.
 */
function widest(rows: readonly (readonly string[])[]): number {
  let width = 0;
  for (const row of rows) {
    if (row.length > width) {
      width = row.length;
    }
  }
  return width;
}
