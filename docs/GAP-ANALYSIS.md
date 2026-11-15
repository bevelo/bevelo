# Gap against the reference kit, measured

`/Users/milo/work/ui-sdk-repo` is the reference. This is what it has, what we have now, and what
cannot be closed in this environment.

Read the last section first if you are checking the current state: two of the rows below were
wrong until the third audit pass (SSR and the accessibility checks), and the numbers in the
component rows had drifted.

| area | reference | ours now | state |
|---|---|---|---|
| components | 51 | **61** | ahead: table, tree-grid, virtual-list, sortable, calendar, time-input, waterfall, attaching behaviours |
| adapters | react, solid, svelte, vue, web | react, web | **gap**: vue/solid/svelte are not in the offline store (verified by a failed `pnpm add --offline`); the adapters are each ~40 lines over the instance contract |
| SSR / prerender | per-framework prerender to HTML, shown until mount | a build-time prerender (jsdom + React) of all 277 examples, static by default in the docs with a Live toggle | **gap, documented**: there is no server renderer, because components create their own DOM. A server render now emits an empty container instead of throwing, so a host app starts, but nothing is server-rendered. A host that needs markup in the response prerenders at build time, as `apps/docs` does |
| shortcuts | foundation/shortcuts | `@ui-kit/shortcuts` (38 tests): one listener, named scopes, layer-aware, platform chords, typing guard, aria-keyshortcuts — and the command palette registers its chord through it | closed |
| testing toolkit | core/testing (mount, checkAria, checkPattern, checkServer, markup), run per component | `@ui-kit/testing` (56 tests): mount, checkAria (four invariants), checkPattern (APG runner, including `aria-activedescendant`), markup round-trip | closed, and now actually used: `pnpm check:a11y` runs `checkAria` over every example, `checkPattern` runs APG sequences for tabs, accordion and listbox. Missing `checkDirection` (no RTL sweep) and `checkServer` |
| foundation modules | 21 modules | 6 extracted: colour (with WCAG contrast), number, text, image, gauge, storage/preferences — the components that owned that maths now import it | **partial**: canvas, direct-manipulation, focus, lists, selection, popups, disclosure stay inside the platform/engines/components that use them |
| styles | tokens.css + base.css | `@ui-kit/styles` (47 tokens, 2,914 lines of base layer over 60 component groups, dark by preference or data-theme) | closed |
| docs | prerendered pages, guides, llms.txt, per-component API, OG images | prerendered example markup, five guides, `llms.txt` generated + checked, per-component API anchor, theme toggle | **partial**: no OG images, no per-page static HTML (the app is a client SPA with static *example* markup) |
| repo checks | public exports, size budget, coverage, comment checks | public-exports, size budget, CSS parse, llms staleness, an accessibility gate over every example, plus typecheck/test/capabilities/build in `pnpm verify` | **partial**: no coverage threshold, no comment checker, no Playwright e2e, no perf harness |

## What is blocked, precisely

- **vue / solid / svelte adapters.** `pnpm add vue --offline` fails: the package mirror has no
  metadata for them and they are not in the local store. Writing an adapter without being able to
  install or test the framework would be an untested guess, which is worse than a documented gap.
- **Playwright e2e.** Same reason (no browser binaries or package in the store). The docs and
  examples were instead verified in jsdom and in headless Chrome driven over CDP.
- **Coverage thresholds.** The runner here (vite-plus test) reports no coverage in this setup, so a
  threshold would be a number nobody measures.

## What the third pass changed

An external review compared this kit against the reference and ran its own checks. Four findings
were real and are fixed; the rest are recorded above.

1. **The React adapter did not survive React.** A StrictMode remount disposed the instance React
   still held, and a server render threw. Both have regression tests now.
2. **The renderer had no SVG namespace**, so icon descriptions painted nothing outside React's
   `Icon` (which used `dangerouslySetInnerHTML` to sidestep it). Found by asking for
   `namespaceURI`, not by reading the code: no jsdom test could have seen a missing pixel.
3. **The testing toolkit was theatre.** `checkAria` and `checkPattern` were tested and unused: no
   component test imported them, so the kit's ARIA was entirely hand-asserted. The gate now runs
   `checkAria` over all 277 examples and fails `pnpm verify`.
4. **The id contract was documentation.** Six components allocated ids with no `id` prop and four
   implementations of the counter existed. One module, one format, one test file.

The lesson to keep: a claim in a document is not a check. Every finding above survived a green
`pnpm verify` before it was made into a test.

## The honest summary

The kit is no longer behind on components, layering, or the packages a host touches: it is ahead
on the component set and on the two halves of the DOM contract (owning the DOM, and attaching to
markup the host wrote). The remaining gaps are breadth of *framework adapters*, breadth of
*foundation modules*, and the *release engineering* around the repo (coverage, e2e, size
visualisation) — and the first two of those are the same gap as the third: this environment has no
network to resolve the packages that would let them be done properly.