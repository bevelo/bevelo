import { INK_BRUSHES } from "../pure/brushes";
import { brushReach, samplesBounds } from "../pure/geometry";
import { createStrokeBuilder } from "../pure/stroke";
import type { InkStampWalker } from "../pure/stamps";
import type { BrushId, InkInput, InkSample, InkStroke, Rect } from "../pure/types";
import type { InkGpu, InkGpuTarget } from "./gpu";
import { blendOf, finishLayer, paintCoverage, prepareCoverage, walkerFor, type InkLayer } from "./paint";
import { context2d, defaultCanvasFactory, type InkCanvas, type InkCanvasFactory, type InkContext } from "./surface";

/** What a stroke being drawn looks like. */
export interface InkLiveStrokeOptions {
  readonly brush: BrushId;
  readonly color: string;
  readonly opacity: number;
  readonly size: number;
  readonly nibAngle?: number;
  readonly seed: number;
  /** Device pixels per world unit when the stroke starts; the live layer is painted at this density. */
  readonly scale: number;
  readonly createCanvas?: InkCanvasFactory;
  /** The GPU rasteriser to paint with, usually `sharedInkGpu()`; absent paints with Canvas2D. */
  readonly gpu?: InkGpu;
  /** The longest side of the live layer in pixels. */
  readonly maxSide?: number;
}

/**
 * A stroke being drawn. Each `draw` paints only the samples added since the last one, onto a layer
 * that grows in steps as the stroke leaves it; the cost of a frame does not grow with the stroke.
 * The short stretch the smoothing has not settled yet is painted fresh each frame on top, so the
 * line reaches the pointer.
 */
export interface InkLiveStroke {
  /** Adds pointer samples; cheap, paints nothing until `draw`. */
  add(...inputs: readonly InkInput[]): void;
  /** Paints the stroke so far onto `ctx`, whose transform maps world units to device pixels. */
  draw(ctx: InkContext): void;
  /** Whether another frame is needed for transient brush growth. */
  readonly animating: boolean;
  /** The finished stroke, exit taper applied, or undefined if it had no samples. Pass the release samples so end-duration responses see stationary holds. */
  finish(id: string, release?: readonly InkInput[]): InkStroke | undefined;
  /** Cancels and releases any GPU targets and intermediate buffers without producing a stroke. */
  dispose(): void;
  /** The world box the stroke covers so far, for a host's dirty rectangle. */
  readonly bounds: Rect;
}

const MARGIN = 0.5;

/** Begins a live stroke. */
export function createLiveStroke(options: InkLiveStrokeOptions): InkLiveStroke {
  const factory = options.createCanvas ?? defaultCanvasFactory;
  const brush = INK_BRUSHES[options.brush];
  const nibAngle = options.nibAngle ?? 0;
  const maxSide = Math.max(64, options.maxSide ?? 4096);
  const look = { brush: options.brush, nibAngle, color: options.color, seed: options.seed, size: options.size };
  const builder = createStrokeBuilder(brush, options.size, { minDistance: 0.6 / Math.max(1e-3, options.scale) });
  const reach = brushReach(brush);

  let area: Rect | undefined;
  let scale = options.scale;
  let painted = 0;
  let walker: InkStampWalker | undefined;
  let coverage: InkLayer | undefined;
  let colour: { canvas: InkCanvas; layer: InkLayer } | undefined;
  let gpuRaster: { canvas: InkCanvas; sx: number; sy: number; width: number; height: number } | undefined;
  let dirty = false;
  let tailed = false;
  let animating = false;
  let targetDisposed = false;
  let lastContact: InkInput | undefined;
  let clockOrigin: number | undefined;
  const ingest = (input: InkInput): void => {
    clockOrigin ??= clock();
    if ((input.pressure ?? 0) > 0) lastContact = input;
    builder.add(input);
  };
  const releaseInput = (input: InkInput): InkInput => {
    const contact = lastContact;
    if (input.pressure !== 0 || contact?.pressure === undefined) return input;
    return { ...input, pressure: contact.pressure, ...(contact.kind === undefined ? {} : { kind: contact.kind }) };
  };
  const gpuTarget: InkGpuTarget | undefined = options.gpu?.createTarget();
  const releaseGpuTarget = (): void => {
    if (targetDisposed) return;
    targetDisposed = true;
    gpuTarget?.dispose();
  };
  const onGpu = () => !targetDisposed && gpuTarget !== undefined && options.gpu!.available;

  /**
   * Re-places the layer around `needed` with room to grow. On Canvas2D at an unchanged density the
   * old coverage is copied across, so the stroke so far is not painted again; otherwise (the GPU's
   * shared target, or a layer that hit its largest side) every sample is replayed.
   */
  const relayout = (needed: Rect): void => {
    const grow = Math.max(needed.width, needed.height, options.size * 4) * MARGIN;
    const span = { width: needed.width + grow * 2, height: needed.height + grow * 2 };
    const nextScale = Math.min(options.scale, maxSide / span.width, maxSide / span.height);
    // Origins on the pixel grid, so coverage copied between layers lands on whole pixels.
    const next = {
      x: Math.floor((needed.x - grow) * nextScale) / nextScale,
      y: Math.floor((needed.y - grow) * nextScale) / nextScale,
      ...span,
    };
    if (onGpu()) {
      area = next;
      painted = 0;
      walker = walkerFor(look);
      scale = gpuTarget!.begin(area, nextScale);
      return;
    }
    const width = Math.ceil(next.width * nextScale), height = Math.ceil(next.height * nextScale);
    const make = (): InkLayer => {
      const canvas = factory(width, height);
      return { ctx: context2d(canvas), x: next.x, y: next.y, scale: nextScale, width, height };
    };
    const old = coverage;
    const fresh = make();
    prepareCoverage(fresh);
    if (old !== undefined && nextScale === scale) {
      fresh.ctx.setTransform(1, 0, 0, 1, 0, 0);
      fresh.ctx.drawImage(old.ctx.canvas as InkCanvas, Math.round((old.x - next.x) * scale), Math.round((old.y - next.y) * scale));
    } else {
      painted = 0;
      walker = walkerFor(look);
    }
    area = next;
    scale = nextScale;
    coverage = fresh;
    const target = make();
    colour = { canvas: target.ctx.canvas as InkCanvas, layer: target };
  };

  const contains = (outer: Rect, inner: Rect) =>
    inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;

  const clock = (): number => typeof performance === "undefined" ? Date.now() : performance.now();
  const animationState = (samples: readonly InkSample[]) => {
    const animation = brush.animation;
    if (animation === undefined || clockOrigin === undefined) {
      return { settledEnd: samples.length, animate: (sample: InkSample) => sample, active: () => false };
    }
    const duration = Math.max(1e-6, animation.duration * 1000);
    const now = clock() - clockOrigin;
    let settledEnd = samples.length;
    while (settledEnd > 0 && samples[settledEnd - 1]!.time > now - duration) settledEnd -= 1;
    const animate = (sample: InkSample) => {
      const progress = Math.min(1, Math.max(0, (now - sample.time) / duration));
      const factor = (1 + animation.sizeDelta) * (1 - progress) + progress;
      return { ...sample, width: sample.width * factor, width2: (sample.width2 ?? sample.width) * factor };
    };
    const active = (sample: InkSample) => sample.time > now - duration;
    return { settledEnd, animate, active };
  };

  return {
    get bounds() { return samplesBounds([...builder.samples, ...builder.tail()], reach); },
    get animating() { return animating; },
    add(...inputs) {
      for (const input of inputs) ingest(input);
    },
    draw(ctx) {
      const samples = builder.samples;
      if (samples.length === 0) {
        animating = false;
        return;
      }
      const { settledEnd, animate, active } = animationState(samples);
      const rebase = Math.max(0, settledEnd - 1);
      // The transient tail starts at the last permanently settled sample. Samples inside the
      // brush's width-animation window are repainted each frame rather than baked into coverage.
      const ahead = builder.tail().map(animate);
      const animatingSamples = samples.slice(rebase).map(animate);
      const tail = ahead.length === 0 && settledEnd === samples.length ? undefined : [...animatingSamples, ...ahead];
      if (painted < settledEnd || tail !== undefined) {
        const box = samplesBounds([...samples.slice(Math.max(0, painted - 1), settledEnd), ...(tail ?? [])], reach);
        if (area === undefined || !contains(area, box)) relayout(samplesBounds([...samples.slice(0, settledEnd), ...(tail ?? [])], reach));
      }
      if (painted < settledEnd) {
        if (onGpu()) {
          gpuTarget!.cover(look, samples, painted, settledEnd, walker, false, false);
        } else if (coverage !== undefined) {
          paintCoverage(coverage, factory, look, samples, painted, settledEnd, walker, false);
        }
        painted = settledEnd;
        dirty = true;
      }
      if (area === undefined) {
        animating = tail !== undefined;
        return;
      }
      // The tail's dabs carry on from the settled ones without advancing them.
      const tailWalker = () => walker?.fork(rebase);
      if (onGpu()) {
        if (tail !== undefined) gpuTarget!.cover(look, tail, 1, tail.length, tailWalker(), true, true);
        // The output canvas is shared with every other target, so the colour pass runs each frame.
        gpuRaster = gpuTarget!.finish(look);
        dirty = false;
      } else if (dirty || tail !== undefined || tailed) {
        dirty = false;
        if (coverage !== undefined && colour !== undefined) {
          const target = colour.layer.ctx;
          target.setTransform(1, 0, 0, 1, 0, 0);
          target.globalCompositeOperation = "copy";
          target.drawImage(coverage.ctx.canvas as InkCanvas, 0, 0);
          target.globalCompositeOperation = "source-over";
          if (tail !== undefined) paintCoverage(colour.layer, factory, look, tail, 1, tail.length, tailWalker(), true);
          finishLayer(colour.layer, factory, look, area);
        }
      }
      tailed = tail !== undefined;
      ctx.save();
      ctx.globalAlpha = Math.min(1, Math.max(0, options.opacity));
      ctx.globalCompositeOperation = blendOf(look);
      if (gpuRaster !== undefined && onGpu()) {
        ctx.drawImage(gpuRaster.canvas, gpuRaster.sx, gpuRaster.sy, gpuRaster.width, gpuRaster.height, area.x, area.y, gpuRaster.width / scale, gpuRaster.height / scale);
      } else if (colour !== undefined) {
        ctx.drawImage(colour.canvas, area.x, area.y, colour.layer.width / scale, colour.layer.height / scale);
      }
      ctx.restore();
      animating = brush.animation !== undefined && [...animatingSamples, ...ahead].some(active);
    },
    finish(id, release) {
      if (release !== undefined) for (const input of release) ingest(releaseInput(input));
      releaseGpuTarget();
      const samples = builder.finish();
      if (samples.length === 0) return undefined;
      return {
        id, brush: options.brush, color: options.color, opacity: options.opacity, size: options.size,
        nibAngle, seed: options.seed, samples,
      };
    },
    dispose() {
      releaseGpuTarget();
      coverage = undefined;
      colour = undefined;
      gpuRaster = undefined;
      dirty = false;
      tailed = false;
      animating = false;
    },
  };
}
