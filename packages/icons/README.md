# @bevelo/icons

Iconography as data. An icon is a name and some 24x24 SVG path data; `icon("check")`
turns it into the same render description a component returns, so the button that
takes an `icon` prop has something to put in it.

There is no JSX, no component, no build step and no dependency. The output is a
plain object, which is why the same call feeds the web adapter, the React adapter,
and a test that only reads the description.

Stability: `@stable`. The API and the icon names follow semver.

## Files

| file | what it is |
|---|---|
| `src/paths.ts` | The icon data: a name to path-data record, plus the geometry rules the set follows. No imports. |
| `src/index.ts` | The public surface: `icons`, `IconName`, `icon()`, `iconNames()`, `hasIcon()`. |
| `test/icons.test.ts` | The path tokeniser, the canvas check, and the `icon()` attribute contract. |

## Using it

```ts
import { icon } from "@bevelo/icons";

button({ icon: icon("plus") });
```

A description is an `svg` tree with `viewBox="0 0 24 24"`, sized 16px, stroked in
`currentColor` at 1.75, with round caps and joins. The icon inherits colour from
the element it lands in and needs no theming.

```ts
icon("trash", { size: 20, strokeWidth: 2 });      // a toolbar glyph
icon("warning", { label: "Connection lost" });    // exposed as role="img"
```

`label` is the difference between an image and a decoration. Without it the svg is
`aria-hidden="true"`: correct beside text, wrong as the only content of a button,
because the control would then have no accessible name.

When a name comes from data, narrow it before calling:

```ts
import { hasIcon, icon } from "@bevelo/icons";

if (hasIcon(row.icon)) {
  render(icon(row.icon));
}
```

### The API

| export | what it is |
|---|---|
| `icons` | `readonly IconName[]`: every name, frozen, in declaration order, so a picker renders a stable list. |
| `iconNames()` | The same frozen array, for a caller that prefers a call. |
| `hasIcon(name)` | Runtime guard narrowing a `string` to `IconName`. Own keys only, so `"toString"` is not an icon. |
| `icon(name, options?)` | The description. Options: `size` (16), `strokeWidth` (1.75), `label` (none). |
| `IconName` | The union of names, derived from the data. |
| `IconDescription`, `IconOptions`, `IconPath` | The types a caller may need to name. |

```ts
type IconName =
  | "check" | "chevron-down" | "chevron-up" | "chevron-left" | "chevron-right"
  | "chevrons-left" | "chevrons-right" | "close" | "plus" | "minus" | "search"
  | "menu" | "more-horizontal" | "more-vertical" | "arrow-left" | "arrow-right"
  | "arrow-up" | "arrow-down" | "arrow-up-right" | "star" | "star-filled"
  | "heart" | "info" | "warning" | "error" | "success" | "calendar" | "clock"
  | "trash" | "edit" | "copy" | "download" | "upload" | "external-link" | "eye"
  | "eye-off" | "lock" | "unlock" | "user" | "users" | "settings" | "filter"
  | "sort-asc" | "sort-desc" | "grip-vertical" | "play" | "pause" | "folder"
  | "file" | "refresh" | "spinner" | "sun" | "moon" | "monitor";
```

## The data

An icon is a list of paths, so an icon that needs a second stroke (a search circle
plus its handle, a copy badge plus its sheet) says so instead of merging the shapes
into one `d`:

```ts
"external-link": ["M15 3h6v6", "M10 14 21 3", "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"],
```

A path is either its data string or `{ d, fill: true }`. The object form is used
once, by `star-filled`, where "filled" is a solid body rather than a closed
outline: the path paints `fill="currentColor"` in addition to its stroke, and the
other 53 icons are unaffected.

Geometry conventions: the canvas is 24x24, the artwork stays inside 2..22 so a
stroke never clips, a symmetric shape is symmetric about x=12 or y=12, and the
data is a centre line for a 1.75px stroke — never an outline of the painted shape.

## Design decisions

- **The description type is declared locally, not imported from `@bevelo/core`.**
  `icon()` returns a value assignable to `Child`: `IconDescription` is
  structurally `Child`'s `Description` arm, so a component typed
  `icon?: Child` accepts the value. A type-only import would have cost nothing at
  runtime, but it would make this package depend on core, and core (or the
  adapters) depend on icons as soon as a component ships a default glyph — a
  package cycle for a type alias. Declaring the shape keeps the package a leaf.
  The alternative, importing `Child`, was rejected for that reason.
- **`star-filled` carries a per-path `fill` flag.** The svg sets
  `fill="none"`, which a solid star cannot honour. The flag paints one
  path and leaves the svg's paint rules alone; the alternative — a second
  top-level attribute or a name-suffix rule — would have made one special case
  leak into every icon.
- **A blank `label` is decorative.** `label: "  "` is treated as no label: a
  trimmed-to-empty `aria-label` names nothing and is worse than `aria-hidden`.
  Labels are trimmed before they reach the description.
- **`settings` is drawn as sliders, not a cog.** A cog at 16px needs twelve or
  more teeth to read as a cog and collides with `sun` (a circle with rays); two
  slider rows with round knobs is distinguishable at the size the kit renders and
  is the same metaphor `filter` does not use (that one is a funnel).
- **`error` / `success` are circle-plus-glyph, not bare glyphs.** They read as
  status at the same weight as `info` and `warning`, and a bare `×` would be
  `close` under another name.

## Not in this package

A component, a sprite, a font, runtime search, or a loader for arbitrary icon
packs. `icon()` produces the description; wiring colour and size is the host's
job, and the host does it by passing `size`, `strokeWidth` and CSS colour.

## Checking it

```sh
pnpm --filter @bevelo/icons typecheck
pnpm --filter @bevelo/icons test
```

The test tokenises every `d` with a real parser rather than trusting the data:
commands must be SVG's list, each must carry a whole number of argument groups,
arc flags must be 0 or 1, and every resolved point must stay on the 24 canvas.
That is the check that catches a copied path with a missing coordinate before a
browser silently drops it.
