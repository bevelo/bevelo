# Plan: closing the gap against the reference kit (done)

**Result: docs/GAP-ANALYSIS.md is the measured table.** Every phase landed; the one gap that stays open (framework adapters) is blocked by the offline package store, not by design.

The reference kit (ui-sdk-repo) is bigger in exactly the places ours is thin. This plan is the
gap list, and what closing each one means.

## Measured differences

| area | reference | ours before this plan | closing it means |
|---|---|---|---|
| adapters | react, solid, svelte, vue, web | react, web | blocked: no vue/solid/svelte in the offline store (verified), so this stays a documented gap |
| SSR / prerender | per-framework prerender to HTML, shown before mount | none | a build-time prerender (jsdom) plus a serialiser for description trees |
| shortcuts | foundation/shortcuts: named scopes, layer-aware, platform modifier mapping, aria-keyshortcuts, typing guard | none | @ui-kit/shortcuts |
| testing toolkit | core/testing: mount, checkAria, checkPattern, checkServer, markup | per-domain conformance only | @ui-kit/testing |
| foundation modules | 21 modules (colour, number, text, image, gauge, storage, preferences, …) | maths living inside components | extract the maths, keep the components thin |
| styles | tokens.css + base.css + dark mode | one example stylesheet | @ui-kit/styles |
| docs | prerendered pages, guides, llms.txt, per-component API | SPA, examples, generated API table | prerender, guides, llms.txt, API pages, dark mode |
| repo checks | public exports, size budget, coverage, comment checks | typecheck/test/capabilities/build | public-exports and size-budget checks in the gate |

## Phase 1 — the packages that were missing

- `@ui-kit/shortcuts`: `createShortcuts()` with named scopes, layer awareness (a modal pauses page
  shortcuts), platform-correct modifier mapping, `aria-keyshortcuts` text, and a typing guard.
  Wire it into the command palette's `openShortcut`.
- `@ui-kit/testing`: `mount(component, props)`, `checkAria(root, expectations)`,
  `checkPattern(root, steps)` (APG keyboard sequences), `renderMarkup` for assertions. Every existing
  test that hand-rolls mounting is the acceptance evidence.
- Foundation extraction: `color`, `number`, `text`, `image`, `gauge` as core modules that components
  import instead of owning the maths, plus `storage`/`preferences` for persisted preferences.
- `@ui-kit/styles`: tokens (colour, spacing, radius, type, motion), a base layer over the
  components' attributes, and dark mode by `prefers-color-scheme` plus an explicit `data-theme`.

## Phase 2 — prerendering and docs parity

- A prerender script that mounts every example in jsdom at build time and writes its HTML, so the
  docs show the markup before the component mounts (what the reference kit's prerender gives it).
- The docs site gains: a guides section (using the kit, keyboard model, styling, SSR/prerender), an
  API page per component (props, types and defaults from the schema), `llms.txt`, and a theme toggle.

## Phase 3 — the gate and the honest record

- `scripts/check-public-exports.mjs`: every module on the public surface has a test that imports it
  from the package root, so nothing is reachable only by deep import.
- `scripts/check-size.mjs`: a size budget per package (gzipped), failing when one grows past it.
- `pnpm verify` runs both.
- docs/LIBRARY-PARITY.md records what is still missing (framework adapters, and why).

## Definition of done

`pnpm verify` green, every new package documented in the README, the gap table above updated to
show what closed and what remains blocked, and a commit.