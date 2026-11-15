# @ui-kit/styles

Design tokens and a base layer for `@ui-kit/core`. The components put their state in
attributes — `role`, `aria-*`, `data-*` — and this package is the stylesheet that reads
those attributes. It ships no build step and no JavaScript: three CSS files.

## Files

| file | what it is |
|---|---|
| `src/tokens.css` | Design tokens as CSS custom properties: colour, geometry, type, motion. Light values on `:root`, dark values under `prefers-color-scheme: dark` and `[data-theme="dark"]`. |
| `src/base.css` | The look of every component the kit ships, written against the attributes the components emit. Tokens only — no colour or size of its own. |
| `src/index.css` | The entry point: `@import` tokens, then base. Import this one file unless you own the tokens already. |

The package exposes exactly three subpaths, in that order of granularity:

```json
{
  "exports": {
    "./tokens.css": "./src/tokens.css",
    "./base.css": "./src/base.css",
    "./index.css": "./src/index.css"
  }
}
```

## Installing

```css
/* everything: tokens plus the base layer */
@import "@ui-kit/styles/index.css";
```

```css
/* a host with its own tokens: keep the look, swap the values */
@import "@ui-kit/styles/base.css";

:root {
  --ui-color-accent: #7c3aed;
}
```

Import tokens before base if you import them separately: `base.css` reads the variables
and does not declare them, so a base-first import paints one frame of browser defaults.

## Theming

A theme is a set of token values. Override them after the import, on `:root` or on any
subtree; a component never needs a second class name.

```css
:root {
  --ui-color-accent: oklch(0.55 0.2 300);
  --ui-color-surface: oklch(0.99 0.005 300);
  --ui-space-1: 0.25rem; /* the whole 4px scale shifts with this one */
}
```

Dark mode has two triggers, and both switch only the colour group:

- **system preference** — `prefers-color-scheme: dark` applies while no theme is forced;
- **explicit choice** — put `data-theme="dark"` (or `"light"`) on `<html>` or on any
  subtree. `data-theme="light"` forces light even inside a dark subtree, which is what
  makes a per-section override (a code sample that must stay dark, a preview pane) work.

The files also set `color-scheme`, so the browser's own scrollbars, form controls and
canvas follow the theme instead of staying white on a dark page.

The docs site's toggle is the intended consumer: it writes `system | light | dark` into
`data-theme` on `<html>` and persists the choice. The styles package only reads the
attribute; it has no opinion about where the preference comes from.

### Token groups

Colour: `--ui-color-surface`, `-surface-raised`, `-border`, `-border-strong`, `-text`,
`-text-muted`, `-accent`, `-accent-text`, `-danger`, `-success`, `-warning`.
`-accent-text` is the ink on an accent fill, not another accent.

Geometry: `--ui-space-1` … `--ui-space-8` (a 4px-based rem scale), `--ui-radius-sm|md|lg|full`,
`--ui-border-width`, `--ui-shadow-1|2`, `--ui-z-layer|dropdown|overlay`.

Type: `--ui-font-sans`, `--ui-font-mono`, `--ui-size-xs|sm|base|lg|xl|2xl`,
`--ui-line-tight|base|loose`, `--ui-weight-normal|medium|semibold`.

Motion: `--ui-duration-fast|base`, `--ui-ease-standard|out`.

## What base.css assumes about a host

- **The attributes are the API.** A variant is one selector on `aria-*` / `data-*`; the
  file never asks a component for a class name, and a host's class names stay free.
- **One owner per value.** Geometry a component was given at runtime (a carousel's
  transform, a drawer's size, a virtual list's row offset, a table column's width) arrives
  as an inline style. `base.css` does not write those properties, so there is no tug of war.
- **Specificity is low on purpose.** Shared resets are wrapped in `:where()`; component
  groups use plain attribute selectors. A host overrides with a class, an id, or its own
  token values.
- **Reduced motion is honoured.** At the end of the file, `prefers-reduced-motion: reduce`
  removes the transitions and animations; the state changes remain, only the interpolation
  between them goes. An indeterminate progress bar becomes a static half-full bar.
- **Shadow DOM cannot be crossed.** These are element selectors, so a host that renders a
  component inside a shadow root must import the same CSS into that root (the tokens
  inherit through the boundary; the selectors do not).

## Compatibility notes

- Tokens use plain custom properties per theme rather than `light-dark()`; `light-dark()`
  is not in every browser the kit supports, and a token file that silently does nothing
  there is worse than one that writes the values three times.
- `base.css` reads two runtime values as numbers with typed `attr()`
  (`attr(data-percent type(<number>), 0)`), for the progress/meter fill and the slider
  thumb. Browsers without typed `attr()` paint an empty track at 0%; everything else on
  the component (value text, ARIA, keyboard) still works.
- `:has()` selects the wrappers that have no marker attribute of their own (a field that
  contains a textarea, a select root that contains its trigger). It is supported by every
  browser the kit targets.

## Checking it

Two checks, because they fail differently.

**Does it parse and bundle?** `node scripts/check-css.mjs` at the repo root runs
lightningcss over `src/index.css` with `bundle` + `minify` and fails on a syntax error, an
unknown at-rule or an unbalanced block. `pnpm check:css` runs the same script. A file that
parses is not a file that paints, so there is a second check.

**Does it paint the components it claims to?** The rules here are written against the
attributes the components emit, and attribute names are easy to guess wrong — a rule keyed
on `data-menu-panel` matches nothing if the menu never writes it, and the panel silently
paints as text. So the check is a fixture built from the components' own markup:

1. **Render, do not hand-write.** A small Node script reuses the jsdom preamble from
   `examples/scripts/prerender.mjs` (same globals, same stubs), mounts one example per
   component, clicks the triggers that open panels, and serialises what the components
   actually produced — including the markup they portal into `[data-ui-kit-layer-root]`.
   Every fragment is embedded in `/tmp/fixture.html` with `tokens.css` and `base.css`
   inlined, plus a thin fixture-only layer that puts anchored panels in flow (jsdom has no
   layout, so a fixed panel would sit at 0,0) and caps scrolling regions to a visible
   height. None of that fixture CSS ships.
2. **Screenshot 1280 wide, light and dark.** Headless Chrome, one capture of the page and
   one per component section, plus a `data-theme="dark"` page (`/tmp/fixture-dark.html`)
   and an "open state" page (`/tmp/fixture-open.html`) where panels the components mount
   hidden are revealed so their shape can be judged.
3. **Measure, not only look.** A second pass reads back `getComputedStyle` and
   `getBoundingClientRect` for every kit element in every section: indicator boxes are
   16×16, the switch track is 40×24 with a 20px thumb, panels carry a background, a border,
   a radius and a shadow, table headers are semibold with row separators, and nothing with
   `overflow: visible` scrolls wider than its box. A rule that silently matches nothing
   shows up here as a default (16px) font size and no border.
4. **Fix until both passes are clean**, then re-run `check-css`, the examples typecheck and
   `pnpm build`.

`docs/specs/styles-truth.md` is the spec for this method and records the before/after
screenshots and the rules that changed. The method exists because the first version of this
file was written from the components' names rather than their output; roughly a third of it
keyed on attributes nothing emitted, and `examples/src/styles.css` (a second, older copy of
the look) overrode the rest in the docs app. Both are why the look lives in one file now.

The package still has no script and no build of its own: the two checks above run from the
repo root and from the apps that consume the file.

## Deviations from the spec

- `tokens.css` adds a fourth token group, **motion** (`--ui-duration-*`, `--ui-ease-*`).
  The styles spec enumerates three groups; `docs/PLAN-PARITY.md` lists motion with the
  other token groups, and `base.css` cannot honour reduced motion without durations and
  easings to switch off. Keeping the values in `base.css` would have broken its
  tokens-only rule.
- Token names are namespaced per group (`--ui-color-*`, `--ui-space-*`, `--ui-size-*`)
  rather than the bare member names the spec lists. A group prefix keeps a host's own
  `--ui-accent` or `--ui-radius` from being reinterpreted as a kit token by accident.
- The colour picker's field and hue ramp are drawn from token colours
  (`--ui-color-surface` → `--ui-color-accent`, with `--ui-color-text` for the shading), not
  from a literal spectrum. A true hue ramp needs six or more colour literals, which the
  tokens-only rule forbids; a host that wants one paints over `[data-square]` and
  `[data-hue]`, and the component's own pointer position keeps working either way.
- `[data-preview]` in the colour picker paints the accent token. The component never
  writes the picked colour to that element (it writes it to the trigger's swatch), so the
  stylesheet has no value to read.

## Not in this package

Utilities, a reset for the host page, per-component CSS files and any runtime theme
management. The kit's components are styled by their attributes; anything beyond that is
a host design decision, and a host makes it by setting tokens.
