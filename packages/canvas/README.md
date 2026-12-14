# @bevelo/canvas

A canvas engine over a document port. The host supplies the document (any store that
answers `list`, `get`, `has`, `set` and `subscribe`) and a renderer; the engine owns the
camera, culling, hit testing, dirty-rect repaints and optional WebGPU/WebGL2 backend dispatch. A tool layer (`createCanvasSession`)
turns pointer input into document writes for select, pen, shapes, text, connectors and
more. There is no storage, no sync, no frame loop and no history: those stay with the host.

## Install

```sh
pnpm add @bevelo/canvas
```

## Usage

```ts
import { createCanvasEngine, drawRect, memoryDocument, type MemoryElement } from "@bevelo/canvas";

const document = memoryDocument<MemoryElement>({
  elements: [{ id: "a", order: "V", bounds: { x: 40, y: 40, width: 120, height: 80 } }],
});

const engine = createCanvasEngine({
  document,
  canvas: globalThis.document.querySelector("canvas")!,
  renderer: {
    draw: (ctx, element) => drawRect(ctx, element.bounds, { fill: "#e2e2e0", stroke: "#171717", strokeWidth: 1 }),
  },
});

engine.paint();                               // call again after each change
engine.hitAt({ x: 60, y: 60 });               // "a"
```

`memoryDocument` is the canonical implementation of the port; an adapter over a real
store can run the same conformance suite (`test/conformance.ts`).


## Renderer architecture

GPU rendering is split the same way at every backend boundary. A scene render pipe encodes elements
into batch data and decides whether a frame is a full upload, a retained reuse or a small set of
instance-buffer patches. Backend executors consume that plan and own only device/context state,
textures, buffers, shaders, pipelines and draw submission. Capability probing and fallback selection
stay outside both layers, so renderer behavior does not diverge between WebGPU, WebGL2 and Canvas2D.

## Stability

The whole package is `@experimental` and may change in any minor release.

## Docs

Source and examples live in the repository at https://github.com/bevelo/bevelo
(`examples/experiments/canvas`).
