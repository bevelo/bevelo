# @ui-kit/testing — the toolkit our tests hand-roll

Every component test in this repo repeats the same four things: create an instance and append it,
wait a frame, assert ARIA, press keys in sequence. The reference kit factored that into
core/testing (mount, checkAria, checkPattern, checkServer, markup). Do the same, as its own
package so the components keep zero test-only code.

## Files
- packages/testing/package.json, tsconfig.json, vite.config.ts (copy packages/web's shape)
- packages/testing/src/index.ts and its modules (mount.ts, aria.ts, pattern.ts, markup.ts)
- packages/testing/test/*.test.ts  (>= 20 tests across the modules)

Read packages/core/src/render.ts and a few existing tests (core/test/tabs.test.ts, table.test.ts).

## API
- `mount(factory, props?, options?: { container?: HTMLElement }): Mounted` where Mounted is
  `{ root: HTMLElement; instance; api; update(props); flush(); dispose(); query(selector);
  queryAll(selector); get(role, name?); press(key, target?); click(target?); html() }` — appends to
  a fresh div in document.body, calls `flush()`, and cleans up on dispose; `get(role, name?)`
  finds by role and accessible name (from aria-label, aria-labelledby or text content).
- `checkAria(root, expectations)` — asserts roles, aria attributes, ids referenced by
  aria-controls/labelledby/describedby exist, exactly one roving tab stop where expected, no
  aria-hidden ancestor of a focusable element, and no duplicate ids. Returns a report; throws with
  every problem listed rather than the first.
- `checkPattern(root, steps)` — APG sequence runner: `[{ key: "ArrowDown" }, { key: "Enter",
  expect: { role: "tab", selected: true } }]`, dispatching to the focused element and asserting the
  expectation; reports the failing step number.
- `renderMarkup(description): string` and `parseMarkup(html): MarkupNode` — a small serialiser and
  parser so tests can assert shape without string-matching the whole tree.

## Tests
Mount attaches/detaches, update re-renders, get() finds by role+name, press/click dispatch;
checkAria passes on a correct component and reports all problems on a broken one (duplicate id,
dangling aria-controls, aria-hidden focusable, two tab stops); checkPattern runs a tab sequence
and reports the failing step; renderMarkup/parseMarkup round-trip escaping, void elements and
boolean attributes.

Write ONLY the files listed. Never edit another package's files, root configs, or capabilities.json
(the lead updates it). No new dependencies beyond what the spec allows (offline). A hanging test is
your bug. No console/process debug output in committed code.
Report: files, tests, decisions, deviations, what you could not do and why.