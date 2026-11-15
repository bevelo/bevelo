# virtual.headers — sticky, grouped and horizontal windowing

docs/LIBRARY-PARITY.md lists virtual.headers as absent: "sticky/grouped headers and 2D grid
windowing; out until a table component exists". A table lands in this batch, so implement it.

## Files
- packages/virtual/src/headers.ts
- packages/virtual/test/headers.test.ts  (>= 16 tests)

Read src/{range,index,size-index}.ts first and match their shapes.

## API
- `headerBand(options: { heights: readonly number[]; scrollY: number; viewportHeight: number }):
  { rows: readonly HeaderRow[]; offset: number }` where HeaderRow = { index, y, height } —
  header rows that stay pinned while the body scrolls, in body coordinates.
- `groupedHeaders(groups: readonly { id: string; span: number; label?: string }[]): readonly
  { id: string; start: number; span: number }[]` — validates spans against a column count and
  reports start indices (pure; the renderer turns them into colSpan).
- `columnWindow(options: { widths: readonly number[]; scrollX: number; viewportWidth: number;
  overscan?: number }): { start: number; end: number; offset: number; total: number }` —
  horizontal windowing with prefix sums (do not scan every column when a prefix sum will do).
- `stickyColumnOffsets(widths, frozenCount): readonly { index, offset, width }[]` — offsets for
  frozen leading columns.

## Tests
headerBand: no scroll, partial scroll, fully scrolled past the band, empty heights, a header
taller than the viewport; groupedHeaders: valid spans, mismatched span total, zero span, single
group; columnWindow: window at the start/middle/end, overscan, no scroll, empty widths, widths
summing under the viewport, prefix-sum correctness on 10k widths (assert it does not scan by
measuring a spy-free high-count case); stickyColumnOffsets: zero frozen, several frozen, frozen
count larger than the list.

Write ONLY the files listed. Never edit package.json, root configs, src/index.ts, capabilities.json,
or another agent's files. No new dependencies. A hanging test is your bug. No console/process
debug output in committed code. Verify with the command below and run it twice.
Report: files, tests, decisions, deviations, what you could not do and why.