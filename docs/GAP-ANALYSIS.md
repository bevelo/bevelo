# Gap against the reference kit, measured

`/Users/milo/work/ui-sdk-repo` is the reference. This is what it has, what we have now, and what
cannot be closed in this environment.

| area | reference | ours now | state |
|---|---|---|---|
| components | 51 | **59** | ahead: table, tree-grid, virtual-list, sortable, calendar, time-input, waterfall, attaching behaviours |
| adapters | react, solid, svelte, vue, web | react, web | **gap**: vue/solid/svelte are not in the offline store (verified by a failed `pnpm add --offline`); the adapters are each ~40 lines over the instance contract |
| SSR / prerender | per-framework prerender to HTML, shown until mount | a build-time prerender (jsdom + React) of all 260 examples, static by default in the docs with a Live toggle | **closed, differently**: no server renderer is claimed, because components create their DOM on mount |
| shortcuts | foundation/shortcuts | `@ui-kit/shortcuts` (38 tests): one listener, named scopes, layer-aware, platform chords, typing guard, aria-keyshortcuts — and the command palette registers its chord through it | closed |
| testing toolkit | core/testing (mount, checkAria, checkPattern, checkServer, markup) | `@ui-kit/testing` (52 tests): mount, checkAria (four invariants), checkPattern (APG runner), markup round-trip | closed except `checkServer` (no server renderer to check) |
| foundation modules | 21 modules | 6 extracted: colour (with WCAG contrast), number, text, image, gauge, storage/preferences — the components that owned that maths now import it | **partial**: canvas, direct-manipulation, focus, lists, selection, popups, disclosure stay inside the platform/engines/components that use them |
| styles | tokens.css + base.css | `@ui-kit/styles` (47 tokens, 2,914 lines of base layer over 60 component groups, dark by preference or data-theme) | closed |
| docs | prerendered pages, guides, llms.txt, per-component API, OG images | prerendered example markup, five guides, `llms.txt` generated + checked, per-component API anchor, theme toggle | **partial**: no OG images, no per-page static HTML (the app is a client SPA with static *example* markup) |
| repo checks | public exports, size budget, coverage, comment checks | public-exports, size budget, CSS parse, llms staleness, plus typecheck/test/capabilities/build in `pnpm verify` | **partial**: no coverage threshold, no comment checker, no Playwright e2e, no perf harness |

## What is blocked, precisely

- **vue / solid / svelte adapters.** `pnpm add vue --offline` fails: the package mirror has no
  metadata for them and they are not in the local store. Writing an adapter without being able to
  install or test the framework would be an untested guess, which is worse than a documented gap.
- **Playwright e2e.** Same reason (no browser binaries or package in the store). The docs and
  examples were instead verified in jsdom and in headless Chrome driven over CDP.
- **Coverage thresholds.** The runner here (vite-plus test) reports no coverage in this setup, so a
  threshold would be a number nobody measures.

## The honest summary

The kit is no longer behind on components, layering, or the packages a host touches: it is ahead
on the component set and on the two halves of the DOM contract (owning the DOM, and attaching to
markup the host wrote). The remaining gaps are breadth of *framework adapters*, breadth of
*foundation modules*, and the *release engineering* around the repo (coverage, e2e, size
visualisation) — and the first two of those are the same gap as the third: this environment has no
network to resolve the packages that would let them be done properly.