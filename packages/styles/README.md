# @bevelo/styles

Design tokens for `@bevelo/core`, and an optional base layer. The components put their
state in attributes — `role`, `aria-*`, `data-*` — and the host's stylesheet is what
reads them; the kit ships no component look by default, the same contract the reference
kit keeps. It ships no build step and no JavaScript: three CSS files.

## Files

| file             | what it is                                                                                                                                                                          |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/tokens.css` | Design tokens as CSS custom properties: colour, shadow, geometry, size, type, motion. One `light-dark()` pair per colour, one value per theme.                                      |
| `src/base.css`   | An optional look for every component the kit ships, written against the attributes the components emit. Tokens only — no colour or size of its own. Not part of the default import. |
| `src/index.css`  | The entry point: the tokens, and nothing else.                                                                                                                                      |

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
/* the tokens: the values a host's own stylesheet reads */
@import "@bevelo/styles/index.css";
```

```css
/* the optional neutral look on top of the tokens */
@import "@bevelo/styles/tokens.css";
@import "@bevelo/styles/base.css";
```

A host that writes its own component styles imports the tokens and stops there: the
attributes are the API, and `base.css` is a starting point it can keep, override or
ignore. Import tokens before base if you import them separately: `base.css` reads the
variables and does not declare them, so a base-first import paints one frame of browser
defaults.

## The token table

The values are the reference kit's design language: a warm near-black paper, light-dark
pairs, a four-step shadow scale with line rings, four radii, three control sizes and a
20px leading.

| group        | token                                  | value                                                                                          |
| ------------ | -------------------------------------- | ---------------------------------------------------------------------------------------------- |
| ink / paper  | `--ui-color-ink`                       | `light-dark(#171717, #dedcd7)`                                                                 |
|              | `--ui-color-paper`                     | `light-dark(#fff, #141413)`                                                                    |
| surfaces     | `--ui-color-surface-1`                 | `light-dark(#fff, #1a1a19)`                                                                    |
|              | `--ui-color-surface-2`                 | `light-dark(#fff, #212120)`                                                                    |
|              | `--ui-color-surface-3`                 | `light-dark(#fff, #282827)`                                                                    |
| lines        | `--ui-color-line`                      | `light-dark(#a2a2a0, #6f6e6b)`                                                                 |
|              | `--ui-color-line-faint`                | `light-dark(#e2e2e0, #3a3937)`                                                                 |
|              | `--ui-color-line-disabled`             | `light-dark(#a8a8a6, #5f5e5b)`                                                                 |
| tint / muted | `--ui-color-tint`                      | `light-dark(#f4f4f3, #262625)`                                                                 |
|              | `--ui-color-muted`                     | `light-dark(#6f6f6c, #9a9893)`                                                                 |
| accent       | `--ui-color-accent`                    | `var(--ui-color-ink)`                                                                          |
|              | `--ui-color-halo`                      | `color-mix(in oklab, accent 22%, transparent)`                                                 |
|              | `--ui-color-accent-text`               | `var(--ui-color-paper)`                                                                        |
|              | `--ui-color-backdrop`                  | `light-dark(rgb(23 23 23 / 40%), rgb(0 0 0 / 60%))`                                            |
| danger       | `--ui-color-danger`                    | `light-dark(#d60020, #ec7a72)`                                                                 |
| shadows      | `--ui-shadow-drop`                     | `0 2px 3px -1px` (16% ink light / 60% black dark)                                              |
|              | `--ui-shadow-drop-pressed`             | `0 1px 1px -1px` (same mix)                                                                    |
|              | `--ui-shadow-float`                    | `0 2px 4px -1px 6%, 0 9px 22px -6px 16%`                                                       |
|              | `--ui-shadow-2`                        | `0 0 0 1px var(--ui-color-line), var(--ui-shadow-float)`                                       |
|              | `--ui-shadow-3`                        | ring + `0 4px 8px -2px 6% + 0 22px 46px -12px 26%`                                             |
| radii        | `--ui-radius-row`                      | `7px`                                                                                          |
|              | `--ui-radius-control`                  | `8px`                                                                                          |
|              | `--ui-radius-surface`                  | `10px`                                                                                         |
|              | `--ui-radius-popup`                    | `12px`                                                                                         |
| space        | `--ui-space-1` … `--ui-space-6`        | `4 / 8 / 12 / 16 / 24 / 32px` (`7` = 40, `8` = 48, kept for layouts that need the wider steps) |
| sizes        | `--ui-size-control-sm`                 | `28px`                                                                                         |
|              | `--ui-size-control-md`                 | `34px`                                                                                         |
|              | `--ui-size-control-lg`                 | `38px`                                                                                         |
|              | `--ui-size-item`                       | `32px`                                                                                         |
|              | `--ui-size-icon`                       | `16px`                                                                                         |
| type         | `--ui-text-xs` … `--ui-text-2xl`       | `12 / 13 / 14 / 16 / 20 / 24px`                                                                |
|              | `--ui-leading`                         | `20px`                                                                                         |
| motion       | `--ui-duration`                        | `0.15s`, `0s` under `prefers-reduced-motion: reduce`                                           |
|              | `--ui-ease-standard` / `--ui-ease-out` | `cubic-bezier(0.2, 0, 0, 1)` / `cubic-bezier(0, 0, 0.2, 1)`                                    |

The full list, including the legacy aliases, is at the top and bottom of
`src/tokens.css`.

## Theming

A theme is a set of token values. Override them after the import, on `:root` or on any
subtree; a component never needs a second class name.

```css
:root {
  --ui-color-accent: oklch(0.55 0.2 300);
  --ui-color-surface-1: oklch(0.99 0.005 300);
  --ui-space-3: 0.75rem; /* the whole 4px scale shifts with this one */
}
```

Every colour is one `light-dark()` pair, and a theme is the `color-scheme` that pair
resolves against. That gives two triggers:

- **system preference** — `prefers-color-scheme` applies while no theme is forced;
- **explicit choice** — put `data-theme="dark"` (or `"light"`) on `<html>` or on any
  subtree. `data-theme="light"` forces light even inside a dark subtree, which is what
  makes a per-section override (a code sample that must stay dark, a preview pane) work:
  `light-dark()` resolves against the element's own `color-scheme`, and the forced
  blocks re-declare it.

The files also set `color-scheme`, so the browser's own scrollbars, form controls and
canvas follow the theme instead of staying white on a dark page.

The docs site's toggle is the intended consumer: it writes `system | light | dark` into
`data-theme` on `<html>` and persists the choice. The styles package only reads the
attribute; it has no opinion about where the preference comes from.

### Token groups

Colour: `--ui-color-ink`, `-paper`, `-surface-1|2|3`, `-line`, `-line-faint`,
`-line-disabled`, `-tint`, `-muted`, `-accent`, `-accent-text`, `-halo`,
`-backdrop`, `-danger`, `-success`, `-warning`. `-accent-text` is the ink on an accent
fill, not another accent; `-halo` is the focus ring.

Shadow: `--ui-shadow-drop`, `-drop-pressed`, `-float`, `-2`, `-3`. `2` and `3` are a
line ring plus a float, so a popup and a dialog get their edge from the shadow rather
than from a border.

Geometry: `--ui-space-1` … `--ui-space-8` (a 4px-based rem scale),
`--ui-radius-row|control|surface|popup|full`, `--ui-border-width`,
`--ui-z-layer|dropdown|overlay`.

Size: `--ui-size-control-sm|md|lg` (control heights), `--ui-size-item` (a row in a menu,
list or toolbar), `--ui-size-icon` (the box an icon or check mark fits in).

Type: `--ui-font-sans`, `--ui-font-mono`, `--ui-text-xs|sm|md|lg|xl|2xl`,
`--ui-leading`, `--ui-line-tight|base|loose`, `--ui-weight-normal|medium|semibold`.

Motion: `--ui-duration`, `--ui-ease-standard|out`.

## What base.css assumes about a host

- **The attributes are the API.** A variant is one selector on `aria-*` / `data-*`; the
  file never asks a component for a class name, and a host's class names stay free.
- **One owner per value.** Geometry a component was given at runtime (a carousel's
  transform, a drawer's size, a virtual list's row offset, a table column's width) arrives
  as an inline style. `base.css` does not write those properties, so there is no tug of war.
- **Specificity is low on purpose.** Shared resets are wrapped in `:where()`; component
  groups use plain attribute selectors. A host overrides with a class, an id, or its own
  token values.
- **Reduced motion is honoured.** `--ui-duration` becomes `0s` under
  `prefers-reduced-motion: reduce`, so every transition declared against it is already
  off; the state changes remain, only the interpolation between them goes. The end of the
  file also pins the few animations (the indeterminate progress bar becomes a static
  half-full bar).
- **Shadow DOM cannot be crossed.** These are element selectors, so a host that renders a
  component inside a shadow root must import the same CSS into that root (the tokens
  inherit through the boundary; the selectors do not).

## Compatibility notes

- Colours use `light-dark()`, which needs Chrome 123+, Safari 17.5+ or Firefox 120+.
  The file is one pair per colour rather than three blocks per theme; a browser without
  `light-dark()` would paint the light value in both themes, so the kit's browser floor
  moved to the versions above when the values moved.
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
   actually produced — including the markup they portal into `[data-ui-layer-root]`.
   Every fragment is embedded in a fixture HTML with `tokens.css` and `base.css`
   inlined, plus a thin fixture-only layer that puts anchored panels in flow (jsdom has no
   layout, so a fixed panel would sit at 0,0) and caps scrolling regions to a visible
   height. None of that fixture CSS ships.
2. **Screenshot 1280 wide, light and dark, at 2x DPR.** Headless Chrome, one capture of
   the page and one per component section, plus a `data-theme="dark"` page.
3. **Measure, not only look.** A second pass reads back `getComputedStyle` and
   `getBoundingClientRect` for the kit's controls: a default button is 34px and a large
   one 38px (`data-size`), a text field is 34px, a menu row is 32px, the focus ring is a
   3px halo, the radii resolve to 7/8/10/12, and a popup and a dialog carry the two- and
   three-step shadows. A rule that silently matches nothing shows up here as a default
   (16px) font size and no border.
4. **Fix until both passes are clean**, then re-run `check-css` and `pnpm build`.

`docs/specs/visual-tokens.md` is the spec for this change and records the before/after
measurements and the rules that changed. The method exists because the first version of
this file was written from the components' names rather than their output; roughly a third
of it keyed on attributes nothing emitted, and `examples/src/styles.css` (a second, older
copy of the look) overrode the rest in the docs app. Both are why the look lives in one
file now.

The package still has no script and no build of its own: the two checks above run from the
repo root and from the apps that consume the file.

## Deviations from the spec

- **Two new token groups beyond the spec's names.** The spec adds `--ui-size-sm|lg` for
  control heights, but `--ui-size-sm` and `--ui-size-lg` were already the font-size names
  base.css was written against. Renaming them to control heights would have broken the
  "keep the old names as aliases" rule for every host that themed type, so the control
  heights are `--ui-size-control-sm|md|lg` (plus `--ui-size-item` and `--ui-size-icon`,
  which did not collide) and the type scale moved to `--ui-text-*`. The old
  `--ui-size-*` names all remain as aliases of the text scale, with their old values, so
  nothing that referenced them changes size.
- **The alias direction is old → new.** `base.css` reads the old colour names
  (`--ui-color-border`, `--ui-color-text`, `--ui-color-surface`, …) which alias the new
  ones, so a host that overrides one of the documented old names still reaches every rule
  that used it. New names are the source of truth for values; old names are the public
  surface.
- **Motion is a fourth token group the spec does not list.** `base.css` cannot honour
  reduced motion without durations and easings to switch off, and keeping the values in
  `base.css` would have broken its tokens-only rule.
- Token names are namespaced per group (`--ui-color-*`, `--ui-space-*`,
  `--ui-size-*`) rather than the bare member names the spec lists. A group prefix keeps a
  host's own `--ui-accent` or `--ui-radius` from being reinterpreted as a kit token by
  accident.
- The colour picker's field and hue ramp are drawn from token colours
  (`--ui-color-surface` → `--ui-color-accent`, with `--ui-color-text` for the shading), not
  from a literal spectrum. A true hue ramp needs six or more colour literals, which the
  tokens-only rule forbids; a host that wants one paints over `[data-square]` and
  `[data-hue]`, and the component's own pointer position keeps working either way.
- `[data-preview]` in the colour picker paints the accent token. The component never
  writes the picked colour to that element (it writes it to the trigger's swatch), so the
  stylesheet has no value to read.
- The kit's success and warning hues are not in the reference table, so they keep the
  previous OKLCH values, now as `light-dark()` pairs.

## Not in this package

Utilities, a reset for the host page, per-component CSS files and any runtime theme
management. The kit's components are styled by their attributes; anything beyond that is
a host design decision, and a host makes it by setting tokens.
