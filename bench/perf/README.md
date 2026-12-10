# bench/perf

Runtime benchmarks for Bevelo's engines against the libraries they replace, in a
real browser, plus Node micro-benchmarks of the engine maths. The size gate
(`check:size`, `bench/size`) says what an app downloads; this package says what
it costs at run time.

```sh
pnpm bench:perf                     # every scenario, both sides
pnpm bench:perf --only dnd-board    # scenarios whose id contains the text
pnpm bench:perf --reps 11           # more runs per side (default 7)
pnpm check:perf                     # the regression gate (see CONTRIBUTING.md)
pnpm check:perf --update            # rewrite this platform's baseline entry
node bench/perf/profile.mjs dnd-list-1000 dnd-list/bevelo   # where the time goes
```

Each command writes `results/<report|check>.json` and a markdown table beside it.
`results/` is not committed.

## Scenarios

All React. Each side is the code an app ships: the Bevelo fixtures follow
`packages/react/size-fixtures`, the competitor fixtures follow `bench/size/fixtures`.

| id | Bevelo | comparison | interaction |
| --- | --- | --- | --- |
| `dnd-list-1000` | `useDnd` list | dnd-kit core + sortable | warm-up drag, then a 60-move pointer drag over 10 rows, then 10 keyboard steps |
| `dnd-axis-1000` | `axisOverlap()` list | strict `useDnd` list control | warm-up drag, then a 60-move pointer drag over 10 rows, then 10 keyboard steps |
| `dnd-board-5x200` | `boardZones()`, `clonePreview` | dnd-kit MultipleContainers pattern | 60-move drag across two columns, then 10 keyboard steps |
| `dnd-virtual-10k` | `useVirtualizer` + `virtualZones()` | dnd-kit + `@tanstack/react-virtual` | 60-move drag over 10 rows |
| `virtual-{10k,100k}-{fixed,variable}` | `useVirtualizer` | `@tanstack/react-virtual` | mount, then a fling of 120 frames x 600 px |
| `chat-prepend` | `useVirtualizer`, `anchor: "end"` | `@tanstack/react-virtual` + app-side offset restore | start at the end, prepend 50 older messages 5 times |
| `presence-200` | `usePresenceGroup` + CSS keyframes | `AnimatePresence` + `motion.li` | 200 items enter, then exit, 200 ms each |

Both sides use the same overscan (5 rows) and the same row markup and CSS.

Micro cases (Node, no throttling): strict, axis-overlap, editor-block and overlapping-zone
`dragReducer` pointer moves, keyboard steps on a 1,000-row list, and the Fenwick size index's
`set`, `offsetOf` and `indexAt` at 100,000 rows.

## Method

- **Build.** One Vite production build of `src/main.ts`, minified (the build fails
  if a second minify pass shrinks a chunk by 10%), React's production build. Each
  fixture is its own chunk, so a page parses only the library it measures. The
  micro cases are bundled for Node from the same package sources.
- **Browser.** Headless Chrome (the installed channel, else Playwright's
  Chromium), 1280 x 1000, device scale 1, CPU throttled 4x through CDP before the
  page loads. Every run is a fresh browser context.
- **Repetitions.** One warm-up run per side is discarded, then 7 runs per side.
  Sides alternate run by run (A B, B A, ...), so drift and machine load hit both.
  Each cell is the median over runs, then the min and max.
- **Main-thread time** is the change in CDP `Performance.getMetrics`
  `ScriptDuration + RecalcStyleDuration + LayoutDuration` over the timed region,
  divided by the moves, steps or frames in it. Paint and compositing are not in it.
- **Frames and long tasks.** A rAF loop records frame times during the timed
  region; an interval of k frames at 60 Hz counts k - 1 dropped frames. Long tasks
  come from a `longtask` PerformanceObserver.
- **Settled** means two frames with no running animation and no DOM mutation.
- **Pointer drags** are real CDP mouse input: press, a 6 px activation move, then
  equal steps, one per frame (the driver waits for a rAF after each move).
- **Scrolling** sets `scrollTop` in a task after paint, so the scroll event runs
  before the next frame's rAF callbacks for both libraries, as user input does.
  Setting it inside a rAF callback instead would show any library that updates on
  the scroll event one frame late.
- **Blank area** is sampled before each paint (a ResizeObserver callback, which
  runs after layout and before paint, so reading rects forces no layout): the
  pixels of the 720 px scroller that no `[data-row]` covers.
- **Memory** is the JS heap after `HeapProfiler.collectGarbage`.
- **Micro** cases run ops in batches of 10 to 20 ms, 5 warm-up batches, then 15
  measured batches (11 for the gate); the cell is ns per op.

### The work happened

Every run checks its result and a wrong one is an error that fails the command:
the dragged item's final index in the app state (and the list keeps every row),
the keyboard drag's index, the fling's final `scrollTop` and the first row in
view, the message count after the prepends, 200 rows mounted after the enter and
none after the exit, and an enter or exit that took at least 150 ms (the
animation ran). Micro cases replay their ops on a second, untimed instance and
compare checksums. Page errors fail the run.

## What limits each number

Measured on an Apple M1 Pro with other work running; see the report's header for
the load average.

- **dnd per-move time, Bevelo.** Native input handling, style and layout dominate
  the profile. The JS left is the drag store notifying every `useDragItem`
  subscriber on each move (one selector call per item, 1,000 per move) and the
  writer's pass over the items when the gap moves. The harness floor (the same 60
  moves with no drag) is 0.35 ms per move on both sides.
- **dnd per-move time, dnd-kit.** Each move re-renders the sortables through
  React (`useSortable` reads the shared context) and runs collision detection over
  every droppable rect; 1,000 items make that tens of ms per move and long tasks.
- **Drop time.** Both sides re-render the reordered list through the app's
  `setState`; dnd-kit then plays its 250 ms sortable transition, Bevelo snaps
  (its default). `settleMs` is therefore mostly a design difference.
- **Axis overlap.** The projection adds index lookup and overlap-band arithmetic inside the reducer. The end-to-end fixture exists to prove that cost stays below the list render/layout noise.
- **`offBy`.** Bevelo places the gap by the midpoint rule on the preview's centre
  and the press point stays under the pointer, so a drop 8 px past a row's centre
  lands one slot from dnd-kit's `closestCenter` pick. Both are correct by their
  own rule.
- **Virtual frame time.** React reconciling the rows that enter and leave the
  window each frame; both libraries render the same rows, so the sides are within
  run-to-run noise at fixed heights. At variable heights, each newly rendered row
  is measured by ResizeObserver and re-laid out.
- **Mount and heap at 100k.** Building the size index over every row and the
  keys array; the per-row arrays are the difference between the sides.
- **Chat jump.** Bevelo anchors the first visible key inside the virtualizer, so
  a prepend moves nothing. The TanStack side restores the offset after the
  prepend commits from estimated sizes; the rows above then measure and move.
- **Presence.** React mounting 200 rows, plus starting 200 animations. Bevelo's
  runner waits for CSS animations it reads once per frame per document; motion
  drives WAAPI animations it creates per element.

## The gate

`pnpm check:perf` runs the micro cases five times and Bevelo's side of
`dnd-list-1000`, `virtual-100k-variable`, `chat-prepend` and `presence-200` five
times each (one warm-up run each), then compares the gated medians with this
platform's entry in `baseline.json`:

- Micro: a calibration unit (sort and Map churn) is timed right after every
  batch, and a case's value is its fastest batch over the five attempts divided by
  the fastest unit. Load only adds time, so the fastest batch is the one it
  touched least. Fails above 1.15x the baseline for the drag reducer and 2x for
  the Fenwick ops. Over five identical runs at load average 17 to 23 on 8 cores,
  the reducer values spread by 1.10x and the Fenwick values by up to 1.55x: an op
  of 25 to 150 ns over a 100k-row index moves with cache state from process to
  process. An algorithmic regression there (O(log n) to O(n)) is orders of
  magnitude, not 2x.
- Browser: per-move, per-step, per-frame and per-run main-thread ms, divided by
  the median of a script-and-layout calibration run in every page. Fails above
  1.25x. `jumpPx` fails above 1.25x or the baseline plus 2 px.
- Mount time and heap are reported, not gated: a cold page load varied by 30%
  between identical runs.
- No competitor comparison is gated. The dnd and chat margins are large (2x to
  17x), but they come from runs on one machine under heavy load; the virtual list
  margins are small or go the other way (TanStack is about 12% faster per frame at
  fixed heights). A gate on either would flake or lock in one machine's numbers.
- A run whose final state is wrong fails the gate whatever its numbers.

## Not covered

The Vue, Solid and Svelte adapters share the engines measured here, but this
package builds React only; adding them needs one build per framework plugin.
