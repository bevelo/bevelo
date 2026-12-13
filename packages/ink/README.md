# @bevelo/ink

Pressure, tilt, velocity and texture aware ink strokes. The package separates a pure stroke
planner from live renderers, so hosts can plan once and paint through WebGL2, Canvas 2D or a
custom renderer without changing stroke semantics.

The built-in brush family contains ten brushes: basic, basic rounded, basic square, pen,
pencil, crayon, calligraphy, chalk, dry brush and feathered brush. Texture brushes use the
same architectural model as high-end tiled ink systems: arc-length tiling, small-width tile
variants, start and end sections, deterministic variant selection and curve-following texture
subdivision. Pencil and crayon preserve fixed tile aspect ratios; other multi-variant brushes
fit an integral number of tiles into the available stroke length. Vector brushes produce
variable-width filled outlines, including a 45 degree calligraphy nib with a 0.15 nib scale.

## Install

```sh
pnpm add @bevelo/ink
```

## WebGL2 rendering

```ts
import { INK_BRUSHES, createInkWebGLRenderer } from "@bevelo/ink";

const canvas = document.querySelector("canvas")!;
const renderer = createInkWebGLRenderer(canvas);

renderer.render({
  brush: "crayon",
  color: "#d92632",
  width: 30,
  seed: 7,
  points: [
    { x: 40, y: 80, time: 0, pressure: 0.35, altitude: Math.PI / 2 },
    { x: 120, y: 45, time: 16, pressure: 0.7, altitude: 1.1 },
    { x: 220, y: 92, time: 32, pressure: 1, altitude: 0.8 },
  ],
});
```

`render` accepts an optional affine transform `[a,b,c,d,e,f]` mapping world coordinates into
device pixels. The host owns canvas sizing, camera state and frame scheduling.

## Canvas 2D fallback

```ts
import { renderInkBrush2D } from "@bevelo/ink/canvas2d";

renderInkBrush2D(context, "pencil", {
  color: "#4b5563",
  width: 8,
  points,
});
```

Canvas 2D is a compatibility fallback and reference implementation. WebGL2 is the primary
rendering path for textured strokes.

## Pointer capture

```ts
import { coalescedInkInputsFromPointerEvent } from "@bevelo/ink";

canvas.addEventListener("pointermove", (event) => {
  points.push(...coalescedInkInputsFromPointerEvent(event));
});
```

Pointer pressure, tilt-derived altitude/azimuth, timestamps and input type are normalized, while the
host keeps ownership of element-relative coordinates, camera transforms and stroke lifecycle.

## Pure planning

```ts
import { inkBrush, planInkStroke } from "@bevelo/ink/core";

const plan = planInkStroke(stroke, inkBrush("crayon"));
```

The pure API never touches DOM, globals, clocks or randomness. It resolves smoothing,
pressure, altitude, velocity and direction response curves into samples, then emits either
filled vector polygons or positioned texture stamps. Seeds make procedural texture variants
and tiling deterministic.

## Stability

The whole package is `@experimental` and may change in any minor release.
