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

The file has to parse and bundle. With lightningcss available:

```sh
lightningcss --minify --bundle packages/styles/src/index.css -o /tmp/styles-out.css
```

`pnpm verify` does not run a CSS step: the package has no script and no build.

## Deviations from the spec

- `tokens.css` adds a fourth token group, **motion** (`--ui-duration-*`, `--ui-ease-*`).
  The styles spec enumerates three groups; `docs/PLAN-PARITY.md` lists motion with the
  other token groups, and `base.css` cannot honour reduced motion without durations and
  easings to switch off. Keeping the values in `base.css` would have broken its
  tokens-only rule.
- Token names are namespaced per group (`--ui-color-*`, `--ui-space-*`, `--ui-size-*`)
  rather than the bare member names the spec lists. That keeps them from colliding with
  the host variables `examples/src/styles.css` already declares (`--ui-border`,
  `--ui-surface`, `--ui-accent`, `--ui-radius`), which will be replaced by this package
  in the adoption edit.

## Not in this package

Utilities, a reset for the host page, per-component CSS files and any runtime theme
management. The kit's components are styled by their attributes; anything beyond that is
a host design decision, and a host makes it by setting tokens.
