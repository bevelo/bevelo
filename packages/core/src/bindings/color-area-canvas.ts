// Internal to the colour picker: The painter for a colour picker's area canvas: each pixel is the colour at its
// x and y on the area's two channels, with the third channel as the picker holds
// it and alpha 1. A pixel outside the gamut is clear.
//
// The canvas paints only when what it shows changes: the third channel, the axes,
// the space, the gamut or the size. Moving the thumb alone does not repaint, and
// a repaint runs at most once a frame. Cleanup releases the observer and the frame.
// Without a 2d context (jsdom, a server) the binding does nothing.

import { colorChannels } from "../foundation/color";
import type { ColorGamut } from "../foundation/color";
import type { PrimitiveBoundContext, PrimitiveOptions } from "../primitive";
import { axesOf, channelsOf, DEFAULT_AREA, valueAt } from "../primitives/color-picker-space";
import type { ColorPickerChannel, ColorPickerSpace } from "../primitives/color-picker-space";
import type {
  PrimitiveColorPickerApi,
  PrimitiveColorPickerOptions,
  PrimitiveColorPickerState,
} from "../primitives/color-picker";

/**
 * The most pixels a side is painted with; the browser smooths them over a larger
 * area. It keeps a repaint on every move of the hue well inside a frame.
 */
const MAX_SIDE = 160;

/** How far past 0..1 a channel may be and still be inside the gamut; the foundation's own tolerance. */
const GAMUT_SLACK = 0.0001;

/** Whether a canvas is painted with the Display P3 colour space. */
function paintsP3(gamut: ColorGamut | false): boolean {
  return gamut !== "srgb";
}

/** The image a pixel run is written into, in the colour space the picker's gamut names. */
function imageFor(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  gamut: ColorGamut | false,
): ImageData {
  if (paintsP3(gamut)) {
    try {
      return new ImageData(width, height, { colorSpace: "display-p3" });
    } catch {
      // A browser without Display P3 images paints the same numbers as sRGB.
    }
  }
  return context.createImageData(width, height);
}

/** The channels the picker holds while the area moves: neither axis, nor the alpha. */
function heldChannels(
  space: ColorPickerSpace,
  x: ColorPickerChannel,
  y: ColorPickerChannel,
): readonly ColorPickerChannel[] {
  return channelsOf(space).filter(
    (channel) => channel.key !== x.key && channel.key !== y.key && channel.key !== "alpha",
  );
}

/**
 * Whether the area's pair is one the stylesheet's gradients already paint: HSV
 * saturation and brightness, or HSL saturation and lightness. Those areas leave the
 * canvas clear, as they always did; every other pair is the canvas's to paint.
 */
function coveredByGradient(space: ColorPickerSpace, scope: string | undefined): boolean {
  const pair = scope === undefined || scope === "" ? DEFAULT_AREA[space] : scope;
  return pair === DEFAULT_AREA[space] && (space === "hsv" || space === "hsl");
}

/** Binds an area canvas to its picker and paints it. */
export function bindColorAreaCanvas<Options extends PrimitiveOptions>(
  el: HTMLElement,
  ctx: PrimitiveBoundContext<
    Options & PrimitiveColorPickerOptions,
    PrimitiveColorPickerState,
    PrimitiveColorPickerApi
  >,
): () => void {
  const canvas = el as HTMLCanvasElement;
  let painted = "";
  let frame: number | undefined;

  const paint = (): void => {
    frame = undefined;
    const options = ctx.options() as PrimitiveColorPickerOptions;
    const space = options.space ?? "hsv";
    const gamut = options.gamut ?? "srgb";
    if (coveredByGradient(space, ctx.address().scope)) {
      // Clears what another pair of channels painted before.
      if (painted !== "") {
        canvas.getContext?.("2d")?.clearRect(0, 0, canvas.width, canvas.height);
        painted = "";
      }
      return;
    }
    const context = canvas.getContext?.("2d");
    if (context === null || context === undefined) {
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.min(MAX_SIDE, Math.round(rect.width)));
    const height = Math.max(1, Math.min(MAX_SIDE, Math.round(rect.height)));
    const axes = axesOf(space, ctx.address().scope);
    const point = ctx.get().point;
    const held = heldChannels(space, axes.x, axes.y).map((channel) => channel.read(point));
    const key = [space, gamut, axes.x.key, axes.y.key, ...held, width, height].join("|");
    if (key === painted) {
      return;
    }
    painted = key;
    if (canvas.width !== width) {
      canvas.width = width;
    }
    if (canvas.height !== height) {
      canvas.height = height;
    }
    const image = imageFor(context, width, height, gamut);
    const data = image.data;
    for (let row = 0; row < height; row += 1) {
      const y = valueAt(axes.y, 1 - (height === 1 ? 0 : row / (height - 1)));
      // The row's y is the same for every column, so the point is written once per row.
      const rowPoint = axes.y.write(point, y);
      for (let column = 0; column < width; column += 1) {
        const x = valueAt(axes.x, width === 1 ? 0 : column / (width - 1));
        const at = (row * width + column) * 4;
        const colour = axes.x.write(rowPoint, x);
        // One conversion serves both the gamut test and the pixel: a channel past
        // 0..1 (with the same tolerance isInGamut allows) is outside the gamut.
        const [r, g, b] = colorChannels(colour, gamut === false ? "p3" : gamut);
        if (
          gamut !== false &&
          (r < -GAMUT_SLACK || r > 1 + GAMUT_SLACK || g < -GAMUT_SLACK || g > 1 + GAMUT_SLACK ||
            b < -GAMUT_SLACK || b > 1 + GAMUT_SLACK)
        ) {
          data[at + 3] = 0;
          continue;
        }
        data[at] = Math.round(Math.min(1, Math.max(0, r)) * 255);
        data[at + 1] = Math.round(Math.min(1, Math.max(0, g)) * 255);
        data[at + 2] = Math.round(Math.min(1, Math.max(0, b)) * 255);
        data[at + 3] = 255;
      }
    }
    context.putImageData(image, 0, 0);
  };

  const schedule = (): void => {
    if (frame !== undefined || typeof requestAnimationFrame !== "function") {
      if (frame === undefined) {
        paint();
      }
      return;
    }
    frame = requestAnimationFrame(paint);
  };

  const unsubscribe = ctx.subscribe(schedule);
  const observer =
    typeof ResizeObserver === "function" ? new ResizeObserver(schedule) : undefined;
  observer?.observe(canvas);
  schedule();

  return () => {
    unsubscribe();
    observer?.disconnect();
    if (frame !== undefined && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(frame);
    }
    frame = undefined;
  };
}
