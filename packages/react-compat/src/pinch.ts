/**
 * @experimental
 */
import { useRef } from "react";
import { createPinchGesture } from "@bevelo/motion";
import type { PinchSnapshot, Stage } from "@bevelo/motion";
import type { FrameLoop } from "@bevelo/runtime";
import { compatFrame, refuse } from "./internal";
import { useIsomorphicLayoutEffect } from "@bevelo/react/primitive";

export interface PinchLimits {
  readonly min?: number;
  readonly max?: number;
}

export interface PinchInfo {
  readonly point: { readonly x: number; readonly y: number };
  readonly offset: { readonly x: number; readonly y: number };
  readonly scale: number;
  readonly rotate: number;
}

export interface PinchOptions {
  readonly scale?: boolean | PinchLimits;
  readonly rotate?: boolean | (PinchLimits & { readonly snap?: number });
  readonly pan?: boolean;
  readonly elastic?: boolean | number | PinchLimits;
  readonly snapToOrigin?: boolean;
  readonly onStart?: (event: Event, info: PinchInfo) => void;
  readonly onMove?: (event: Event, info: PinchInfo) => void;
  readonly onEnd?: (event: Event, info: PinchInfo) => void;
}

export type PinchChannels = Partial<Record<"scale" | "rotate" | "x" | "y", number>>;
type Options = Exclude<PinchOptions, undefined>;

function numeric(stage: Stage | undefined, name: string, fallback: number): number {
  const current = stage?.value(name);
  if (typeof current === "number") return current;
  if (typeof current === "string" && Number.isFinite(Number.parseFloat(current))) return Number.parseFloat(current);
  return fallback;
}

function limits(option: boolean | (PinchLimits & { readonly snap?: number }) | undefined): PinchLimits & { readonly snap?: number } {
  return typeof option === "object" ? option : {};
}

function resisted(value: number, range: PinchLimits, elastic: number): number {
  const min = range.min ?? Number.NEGATIVE_INFINITY;
  const max = range.max ?? Number.POSITIVE_INFINITY;
  if (value < min) return min + (value - min) * elastic;
  if (value > max) return max + (value - max) * elastic;
  return value;
}

function clamped(value: number, range: PinchLimits): number {
  return Math.min(range.max ?? Number.POSITIVE_INFINITY, Math.max(range.min ?? Number.NEGATIVE_INFINITY, value));
}

export function usePinchProp(
  nodeRef: { readonly current: HTMLElement | SVGElement | null },
  pinch: boolean | PinchOptions | undefined,
  frame: FrameLoop | undefined,
  active: { current: boolean },
  values: { current: PinchChannels },
  stageRef: { readonly current: Stage | undefined },
  request: () => void,
): void {
  const loop = compatFrame(frame);
  const options = useRef<Options>({});
  options.current = typeof pinch === "object" ? pinch : {};
  if ("origin" in options.current || "transition" in options.current) {
    refuse("pinch.origin and pinch.transition are not implemented; use the default focal point and stage spring");
  }
  const enabled = pinch !== undefined && pinch !== false;

  useIsomorphicLayoutEffect(() => {
    const node = nodeRef.current;
    if (!enabled || node === null) return;
    const gesture = createPinchGesture();
    const detach = gesture.attach(node);
    let wasActive = false;
    let origin = { scale: 1, rotate: 0, x: 0, y: 0 };
    let latest: PinchInfo = { point: { x: 0, y: 0 }, offset: { x: 0, y: 0 }, scale: 1, rotate: 0 };
    let wheelScale = 1;
    let wheelTimer: number | undefined;
    const oldTouchAction = node.style.touchAction;
    if (oldTouchAction === "") node.style.touchAction = "none";

    const apply = (snapshot: PinchSnapshot, event?: Event): void => {
      const config = options.current;
      const info: PinchInfo = {
        point: snapshot.center,
        offset: snapshot.pan,
        scale: snapshot.scale,
        rotate: snapshot.rotation,
      };
      if (snapshot.active) {
        if (!wasActive) {
          const stage = stageRef.current;
          origin = {
            scale: numeric(stage, "scale", 1),
            rotate: numeric(stage, "rotate", 0),
            x: numeric(stage, "x", 0),
            y: numeric(stage, "y", 0),
          };
          active.current = true;
          if (event !== undefined) config.onStart?.(event, info);
        }
        wasActive = true;
        latest = info;
        const elastic = typeof config.elastic === "number" ? config.elastic : config.elastic === false ? 0 : 0.35;
        const next: PinchChannels = {};
        if (config.scale !== false) next.scale = resisted(origin.scale * snapshot.scale, limits(config.scale), elastic);
        if (config.rotate !== false) next.rotate = resisted(origin.rotate + snapshot.rotation, limits(config.rotate), elastic);
        if (config.pan !== false) {
          next.x = origin.x + snapshot.pan.x;
          next.y = origin.y + snapshot.pan.y;
        }
        values.current = next;
        const stage = stageRef.current;
        for (const [name, value] of Object.entries(next)) stage?.jump(name, value);
        if (event !== undefined) config.onMove?.(event, info);
      } else if (wasActive) {
        wasActive = false;
        active.current = false;
        const config = options.current;
        const next = { ...values.current };
        if (config.snapToOrigin === true) {
          if ("scale" in next) next.scale = 1;
          if ("rotate" in next) next.rotate = 0;
          if ("x" in next) next.x = 0;
          if ("y" in next) next.y = 0;
        } else {
          if (typeof next.scale === "number") next.scale = clamped(next.scale, limits(config.scale));
          if (typeof next.rotate === "number") {
            const rotation = limits(config.rotate);
            next.rotate = rotation.snap !== undefined && rotation.snap > 0
              ? Math.round(next.rotate / rotation.snap) * rotation.snap
              : clamped(next.rotate, rotation);
          }
        }
        values.current = next;
        if (event !== undefined) config.onEnd?.(event, latest);
      }
      request();
    };

    const stop = gesture.onChange(apply);
    const wheel = (event: Event): void => {
      const fields = event as WheelEvent;
      if (!fields.ctrlKey) return;
      event.preventDefault();
      if (!wasActive) wheelScale = 1;
      const delta = Math.max(-50, Math.min(50, fields.deltaY * (fields.deltaMode ? 16 : 1)));
      wheelScale *= Math.exp(-delta / 100);
      apply({
        active: true,
        pointerCount: 2,
        center: { x: fields.clientX, y: fields.clientY },
        distance: 0,
        scale: wheelScale,
        rotation: 0,
        pan: { x: 0, y: 0 },
      }, event);
      if (wheelTimer !== undefined) window.clearTimeout(wheelTimer);
      wheelTimer = window.setTimeout(() => {
        apply({ active: false, pointerCount: 0, center: latest.point, distance: 0, scale: 1, rotation: 0, pan: { x: 0, y: 0 } }, event);
      }, 150);
    };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => {
      stop();
      detach();
      gesture.dispose();
      node.removeEventListener("wheel", wheel);
      if (wheelTimer !== undefined) window.clearTimeout(wheelTimer);
      active.current = false;
      node.style.touchAction = oldTouchAction;
    };
  }, [enabled, loop, nodeRef, stageRef]);
}
