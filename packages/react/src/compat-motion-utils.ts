/**
 * @experimental
 */
import { animate, createScheduler, linear, segmentCssEasing, springFromDuration, springSegment } from "@bevelo/motion";
import type { Animation } from "@bevelo/motion";
import { createBrowserDriver } from "./compat-internal";

export interface ArcOptions {
  readonly strength?: number;
  readonly peak?: number;
  readonly direction?: "cw" | "ccw";
  readonly rotate?: boolean | number;
}

interface Point {
  readonly x: number;
  readonly y: number;
  readonly rotate?: number;
}

type PathInterpolator = (progress: number) => Point;

interface ProjectionDelta {
  readonly x: { readonly translate: number };
  readonly y: { readonly translate: number };
}

export interface MotionPath {
  readonly getSample: (from: Point, to: Point) => PathInterpolator;
  readonly interpolateProjection: (delta: ProjectionDelta) => PathInterpolator | undefined;
  readonly animateValues: (
    getValue: (name: string) => { get(): number; set(value: number): void } | undefined,
    target: Record<string, number>,
    transition: { duration: number },
    delay: number,
    animations: Animation[],
  ) => void;
}

export function isMotionPath(value: unknown): value is MotionPath {
  return typeof value === "object" && value !== null && "getSample" in value && typeof value.getSample === "function";
}

function wrap(min: number, max: number, value: number): number {
  const range = max - min;
  return range === 0 ? min : ((value - min) % range + range) % range + min;
}

export function transformViewBoxPoint(ref: { readonly current: SVGSVGElement | null }): (point: { readonly x: number; readonly y: number }) => { readonly x: number; readonly y: number } {
  return (point) => {
    const svg = ref.current;
    if (svg === null) return point;
    const viewBox = svg.viewBox?.baseVal;
    if (!viewBox || (viewBox.width === 0 && viewBox.height === 0)) return point;
    const bbox = svg.getBoundingClientRect();
    if (bbox.width === 0 || bbox.height === 0) return point;
    const scaleX = viewBox.width / bbox.width;
    const scaleY = viewBox.height / bbox.height;
    const svgX = bbox.left + window.scrollX;
    const svgY = bbox.top + window.scrollY;
    return { x: (point.x - svgX) * scaleX + svgX, y: (point.y - svgY) * scaleY + svgY };
  };
}

function bezierPoint(t: number, origin: number, control: number, target: number): number {
  const inv = 1 - t;
  return inv * inv * origin + 2 * inv * t * control + t * t * target;
}

function tangentAngle(t: number, fromX: number, controlX: number, targetX: number, fromY: number, controlY: number, targetY: number): number {
  const dx = 2 * (1 - t) * (controlX - fromX) + 2 * t * (targetX - controlX);
  const dy = 2 * (1 - t) * (controlY - fromY) + 2 * t * (targetY - controlY);
  return Math.atan2(dy, dx) * (180 / Math.PI);
}

function controlPoint(from: Point, to: Point, strength: number, peak: number): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return { x: from.x, y: from.y };
  const height = strength * distance;
  return {
    x: from.x + dx * peak + (-dy / distance) * height,
    y: from.y + dy * peak + (dx / distance) * height,
  };
}

export function arc(options: ArcOptions = {}): MotionPath {
  const { strength = 0.5, peak = 0.5, direction, rotate = false } = options;
  const rotationScale = rotate === true ? 1 : typeof rotate === "number" ? rotate : 0;
  let previousBulge: number | undefined;

  const getSample = (from: Point, to: Point): PathInterpolator => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    let signed: number;
    if (direction === "cw") signed = -strength;
    else if (direction === "ccw") signed = strength;
    else {
      const dominant = Math.abs(dx) >= Math.abs(dy) ? dx : dy;
      signed = dominant < 0 ? -strength : strength;
    }
    let control = controlPoint(from, to, signed, peak);
    if (direction === undefined) {
      const vertical = Math.abs(dx) < Math.abs(dy);
      const midX = from.x + dx * peak;
      const midY = from.y + dy * peak;
      const bulge = vertical ? Math.sign(control.x - midX) : Math.sign(control.y - midY);
      if (previousBulge !== undefined && bulge !== 0 && bulge !== previousBulge) {
        signed = -signed;
        control = controlPoint(from, to, signed, peak);
      } else if (bulge !== 0) {
        previousBulge = bulge;
      }
    }
    const startAngle = rotationScale ? tangentAngle(0, from.x, control.x, to.x, from.y, control.y, to.y) : 0;
    const endAngle = rotationScale ? tangentAngle(1, from.x, control.x, to.x, from.y, control.y, to.y) : 0;
    const angleDelta = rotationScale ? wrap(-180, 180, endAngle - startAngle) : 0;

    return (progress) => {
      const point: { x: number; y: number; rotate?: number } = {
        x: bezierPoint(progress, from.x, control.x, to.x),
        y: bezierPoint(progress, from.y, control.y, to.y),
      };
      if (rotationScale) {
        const raw = tangentAngle(progress, from.x, control.x, to.x, from.y, control.y, to.y);
        const baseline = startAngle + angleDelta * progress;
        point.rotate = wrap(-180, 180, raw - baseline) * rotationScale;
      }
      return point;
    };
  };

  return {
    getSample,
    interpolateProjection(delta) {
      const x = delta.x.translate;
      const y = delta.y.translate;
      if (Math.hypot(x, y) < 20) return undefined;
      return getSample({ x, y }, { x: 0, y: 0 });
    },
    animateValues(getValue, target, transition, _delay, animations) {
      const xValue = getValue("x");
      const yValue = getValue("y");
      const xFrom = target.x ?? xValue?.get() ?? 0;
      const yFrom = target.y ?? yValue?.get() ?? 0;
      const xTo = target.x ?? xFrom;
      const yTo = target.y ?? yFrom;
      const interpolate = getSample({ x: xFrom, y: yFrom }, { x: xTo, y: yTo });
      const rotation = interpolate(0).rotate === undefined ? undefined : getValue("pathRotation");
      const playback = animate({
        from: 0,
        to: 1000,
        driver: createBrowserDriver(),
        durationMs: transition.duration * 1000,
        easing: linear,
        onUpdate: (latest: number) => {
          const point = interpolate(latest / 1000);
          xValue?.set(point.x);
          yValue?.set(point.y);
          if (point.rotate !== undefined) rotation?.set(point.rotate);
        },
        onComplete: () => {
          xValue?.set(xTo);
          yValue?.set(yTo);
          rotation?.set(0);
        },
      });
      const stop = playback.stop;
      playback.stop = () => {
        rotation?.set(0);
        stop();
      };
      animations.push(playback);
      delete target.x;
      delete target.y;
    },
  };
}

export function spring(duration: number, bounce: number): string;
export function spring(options: { readonly bounce: number; readonly visualDuration: number; readonly keyframes?: readonly number[] }): { next: (timeMs: number) => { readonly value: number } };
export function spring(arg: number | { readonly bounce: number; readonly visualDuration: number }): unknown {
  const durationMs = typeof arg === "number" ? arg * 1000 : arg.visualDuration;
  const bounce = typeof arg === "number" ? arg : arg.bounce;
  const config = springFromDuration(durationMs, bounce);
  const segment = springSegment({ type: "spring", ...config }, { from: 0, to: 1, velocity: 0 });
  if (typeof arg === "number") return `${segment.durationMs}ms ${segmentCssEasing(segment)}`;
  return { next: (timeMs: number) => ({ value: segment.at(timeMs).value }) };
}

export const frameData = { timestamp: 0, delta: 1000 / 60 };
const scheduler = createScheduler();

export const frame = {
  postRender(callback: () => void): number {
    return scheduler.request((now) => {
      frameData.timestamp = now;
      callback();
    });
  },
  render(callback: () => void): number {
    return scheduler.request(callback);
  },
  read(callback: () => void): number {
    return scheduler.request(callback);
  },
  cancel(handle: number): void {
    scheduler.cancel(handle);
  },
};

export const domAnimation = {};
export const domMax = {};
export const pinchFeatures = {};
