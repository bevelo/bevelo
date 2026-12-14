# @bevelo/ink

Freehand ink for a canvas board: pressure and texture brushes, paint-bucket fill, lasso selection, pixel and
object erasers and a ruler. Strokes are plain data; ink turns pointer samples into strokes,
paints them through a raster cache on WebGPU, WebGL2 or Canvas2D, whichever the browser has, and answers the
geometric questions an editor asks — what a lasso takes, what an eraser touches, which area a
fill closes. There is no storage, no history and no frame loop: those stay with the host.

## Install

```sh
pnpm add @bevelo/ink
```

## Usage

```ts
import { createInkRenderer, createLiveStroke, inkInputsFromPointer, requestInkGpu, type InkStroke } from "@bevelo/ink";

let strokes: InkStroke[] = [];
const gpu = await requestInkGpu(); // WebGPU, else WebGL2, else undefined
const renderer = createInkRenderer(gpu === undefined ? { gpu: false } : { gpu }); // Canvas2D without a GPU
let live: ReturnType<typeof createLiveStroke> | undefined;

canvas.onpointerdown = (event) => {
  live = createLiveStroke({ brush: "crayon", color: "#2e9e5b", opacity: 1, size: 30, seed: Date.now(), scale: devicePixelRatio, ...(gpu === undefined ? {} : { gpu }) });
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
| `pen`, `pencil`, `crayon` | Vector ribbon sections bent along the path, with small-width sections and terminal caps where the source art has them |
| `basic`, `basicRounded`, `basicSquare` | Solid vector ribbon bodies; rounded and square variants use distinct terminal sections |
| `chalk`, `dryBrush`, `featheredBrush` | Textured vector ribbon sections bent along the path |
| `fineliner` | Constant round line |
| `marker` | Chisel tip held flat: translucent, darker where it runs thin or crosses itself, multiplied over what is below |
| `fountain` | Oval nib at a fixed angle |
| `calligraphy` | Flat reed: thick and thin by direction, its fibres showing in the ribbon |
| `watercolor` | Soft wash dabs that build up where the stroke slows or crosses itself |

Ribbon atlases are embedded vector sections rasterised at first use. Particle textures are generated procedurally from fixed seeds.

## Pieces

- **Pure** (no DOM): `createStrokeBuilder`/`buildSamples`, `INK_BRUSHES`, `createStampWalker`,
  geometry (`hitStroke`, `lassoTakesStroke`, `pathTouchesStroke`, `snapToRuler`), ribbon tiling and terminal-section emission, document edits
  (`erasePixels`, `removeStrokes`, `recolorStrokes`, `transformStrokes`, groups),
  `fillRegion`, `selectionOutline` and a `createSpatialIndex`.
- **Live**: `createInkRenderer` (a byte-bounded cache keyed by stroke object; zoom re-rasterises a
  few strokes per frame), `createLiveStroke` (paints only new samples each frame), and
  `inkInputsFromPointer` (coalesced events, pressure, tilt).
- **Raster pipeline**: brush sections and particle textures are assets; `createStampWalker` and the
  instance packer feed one backend-neutral raster target. That target owns coverage/provisional state
  and emits explicit stamp, sweep, copy and finish commands. WebGPU and WebGL2 executors in
  `live/backends` own only device, texture, buffer, shader and draw execution, while Canvas2D remains
  the compatibility fallback.
- **GPU selection**: `requestInkGpu` uses WebGPU where the browser has it, else WebGL2;
  `createInkWebGpu` and `createInkGpu`/`sharedInkGpu` select one backend directly.

Edits return new objects only for the strokes they change, so a renderer that caches by identity
redraws exactly those.
