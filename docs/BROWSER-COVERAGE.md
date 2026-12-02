# Browser coverage collection

## Status

Implemented for `@bevelo/web`.

The web coverage gate is no longer jsdom-only. `scripts/coverage.mjs` runs two
suites for the package and judges the union of their coverage maps:

1. the existing jsdom suite in `packages/web/test`, which owns the ordinary
   custom-element contract tests;
2. the real-Chromium suite in `packages/web/test-browser`, driven by Vitest
   browser mode and Playwright, which owns the paths that need a real browser.

The browser suite writes v8 coverage through
`packages/web/vite.browser.config.ts`; Vitest remaps it onto the source files.
The coverage script then merges the two Istanbul coverage maps with
`@vitest/istanbul-lib-coverage` and writes:

- `packages/web/coverage/coverage-merged-final.json`
- `packages/web/coverage/coverage-merged-summary.json`

The merge is a union over per-location hit counts, not an addition of the two
percentages. A location covered by either suite counts once in the merged
result.

## Why Vitest browser mode

The first design considered driving the existing CDP harness directly with
`Profiler.startPreciseCoverage`. That would have made the repo responsible for
bundle decomposition, source-map remapping and conversion into Istanbul shape.
Vitest browser mode already owns those pieces and supports v8 coverage when it
drives Chromium through Playwright, so the harness uses that maintained path
instead.

Vitest requires the browser name `chromium` for v8 coverage. On machines with
system Chrome but no downloaded Playwright browser, the config passes that
Chrome executable to Playwright's Chromium launcher. The browser under test is
still real Chromium/Chrome; this only avoids a second browser download.

## What the browser suite owns

`packages/web/test-browser/strict-elements.browser.test.ts` covers the strict
custom-element paths that are not honestly reachable in jsdom:

- tabs indicator measurement against real layout, including `ResizeObserver`;
- tooltip hover-capability gating and anchored dismissal;
- popover Escape dismissal through `createAnchoredPanel`;
- dialog Escape dismissal through `createModalPanel`;
- hydration across the custom-element upgrade boundary, including focus-path
  recovery;
- property-driven rendering after a host reconnect;
- select panel positioning and searchable focus follow against real geometry;
- menu submenu panels opening beside their trigger with real layout;
- toast enter/exit watchers attaching to real elements;
- property-only option overrides round-tripping through the strict element.

These tests are small on purpose. Broad interaction correctness still belongs
to the jsdom contract suites; the browser file exists for environmental facts
such as layout, real focus, real keyboard input, custom-element upgrade timing
and observer availability.

## Bugs this exposed

The first merged run was not coverage theatre. It exposed two real bugs:

1. `UiTabsElement` searched for `[data-value]`, while the strict tabs primitive
   deliberately no longer writes that attribute. The indicator measurement
   therefore could not find the selected tab in a real browser. The element now
   finds the selected tab by the primitive-owned generated id.
2. An explicit initial `undefined` option erased primitive defaults because the
   primitive kernel merged defaults before dropping undefined initial input.
   In strict elements this made absent boolean attributes erase defaults such
   as dialog `dismissible: true`, so Escape dismissal deferred forever. Initial
   undefined input now means "not supplied"; later undefined updates still have
   their controlled-value meaning.
3. `UiToastElement` looked up rendered items by `[data-toast-id]` and
   `[data-part="toast"][data-index]`, but the toast primitive renders `data-id`
   and no index attribute. The enter/exit watchers therefore never attached to
   any element, in any environment: toast animations were silently dead.
4. `UiSelectElement` looked up its panel by `[data-part=content]`, but the
   select primitive renders `data-select-panel` / `data-slot="select-content"`.
   The anchored panel sync, positioning and focus follow never ran. The fixed
   selectors are now proven against real layout: the panel is positioned, the
   search input receives real focus, and a disabled select refuses exactly one
   open request.
5. The same element read `requestedOpen` from the instance state, where it
   never exists: the field is computed in the root part's slot state. The
   disabled-open refusal was dead code. It now reads the part state and the
   once-only `ui-open-change: false` report is proven in a real browser.
6. The same element's compose read `state.values`, but the instance state
   carries `value` (singular). The form carriers and the selected-value icon
   therefore never rendered, in any environment. The investigation also showed
   the older jsdom tests fed `.items` into a property the element does not have
   (the contract is `.options`, as the docs examples use), so those tests were
   vacuously passing against an empty select. They now feed real data, and
   `select.ts` has zero uncovered lines.

## Adjacent browser probes

`pnpm check:examples` includes the playground's `?behavior-probes` page. It
drives composable core bindings in real Chrome: tabs/radio/toolbar focus
traversal, safe pointer traversal, caret measurement and tree pointer reorder.
That is behavioral verification of core bindings. It is separate from web
package coverage collection and does not feed the coverage gate.

## Remaining limits

The merged web thresholds are restored only to the honest measured-minus-two
numbers for the current strict-element surface. They are not the older
legacy-suite numbers: the retired legacy surface was larger and is not the
surface being measured now.

Browser coverage currently exists only for `@bevelo/web`, because that is the
package whose remaining coverage was environmental. The core composable
bindings are covered behaviorally by the playground Chrome probes, but no
coverage merge is needed for them: their jsdom composition proofs already cover
the source lines they own.
