# @bevelo/ink

Freehand ink for a canvas board: eight brushes, paint-bucket fill, lasso selection, pixel and
object erasers and a ruler. Strokes are plain data; ink turns pointer samples into strokes,
paints them through a raster cache on WebGL2 (or Canvas2D where there is none), and answers the
geometric questions an editor asks — what a lasso takes, what an eraser touches, which area a
fill closes. There is no storage, no history and no frame loop: those stay with the host.

## Install

```sh
pnpm add @bevelo/ink
```

## Usage

```ts
import { createInkRenderer, createLiveStroke, inkInputsFromPointer, sharedInkGpu, type InkStroke } from "@bevelo/ink";

let strokes: InkStroke[] = [];
const renderer = createInkRenderer(); // WebGL2 when available, Canvas2D otherwise
let live: ReturnType<typeof createLiveStroke> | undefined;

canvas.onpointerdown = (event) => {
  live = createLiveStroke({ brush: "crayon", color: "#2e9e5b", opacity: 1, size: 30, seed: Date.now(), scale: devicePixelRatio, gpu: sharedInkGpu() });
  live.add(...inkInputsFromPointer(event, toWorld));
};
canvas.onpointermove = (event) => live?.add(...inkInputsFromPointer(event, toWorld));
canvas.onpointerup = () => {
  const stroke = live?.finish(crypto.randomUUID());
  if (stroke) strokes = [...strokes, stroke];
  live = undefined;
};

function frame(ctx: CanvasRenderingContext2D) {
  // ctx's transform maps world units to device pixels.
  const stale = renderer.draw(ctx, strokes, view);
  live?.draw(ctx);
  if (stale) requestAnimationFrame(() => frame(ctx));
}
```

## Brushes

| Brush | How it paints |
|---|---|
| `pen` | Round nib swept along the line; pressure and speed thin it, both ends taper |
| `fineliner` | Constant round line |
| `marker` | Round nib, multiplied over what is below |
| `pencil` | Graphite dabs through paper grain; tilt widens it |
| `crayon` | Wax dabs dragged along the stroke, streaked, through coarse paper |
| `fountain` | Oval nib at a fixed angle |
| `calligraphy` | Broad oval nib: thick and thin by direction |
| `watercolor` | Soft wash dabs that build up where the stroke slows or crosses itself |

All textures are generated procedurally from fixed seeds at first use.

## Pieces

- **Pure** (no DOM): `createStrokeBuilder`/`buildSamples`, `INK_BRUSHES`, `createStampWalker`,
  geometry (`hitStroke`, `lassoTakesStroke`, `pathTouchesStroke`, `snapToRuler`), document edits
  (`erasePixels`, `removeStrokes`, `recolorStrokes`, `transformStrokes`, groups),
  `fillRegion`, `selectionOutline` and a `createSpatialIndex`.
- **Live**: `createInkRenderer` (a byte-bounded cache keyed by stroke object; zoom re-rasterises a
  few strokes per frame), `createLiveStroke` (paints only new samples each frame),
  `createInkGpu`/`sharedInkGpu` (WebGL2: instanced dabs, an exact distance field for oval nibs,
  one colour pass through the paper) and `inkInputsFromPointer` (coalesced events, pressure, tilt).

Edits return new objects only for the strokes they change, so a renderer that caches by identity
redraws exactly those.
