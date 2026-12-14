import type { InkInput, Point } from "../pure/types";

/** The parts of a `PointerEvent` ink reads; a real event satisfies it. */
export interface InkPointerEvent {
  readonly clientX: number;
  readonly clientY: number;
  readonly timeStamp: number;
  readonly pointerType: string;
  readonly pressure: number;
  readonly tiltX?: number;
  readonly tiltY?: number;
  readonly altitudeAngle?: number;
  readonly azimuthAngle?: number;
  getCoalescedEvents?(): InkPointerEvent[];
}

const RIGHT = Math.PI / 2;

/** Radians the stylus leans from upright, from whichever of altitude or tilt the platform gives. */
function tiltOf(event: InkPointerEvent): number | undefined {
  if (event.pointerType !== "pen") return undefined;
  if (typeof event.altitudeAngle === "number" && Number.isFinite(event.altitudeAngle)) return Math.max(0, RIGHT - event.altitudeAngle);
  if (typeof event.tiltX !== "number" && typeof event.tiltY !== "number") return undefined;
  const x = ((event.tiltX ?? 0) * Math.PI) / 180, y = ((event.tiltY ?? 0) * Math.PI) / 180;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined;
  return Math.atan(Math.hypot(Math.tan(x), Math.tan(y)));
}

/** Pressure as ink understands it: a mouse has none, and a touch only when the screen measures it. */
function pressureOf(event: InkPointerEvent): number | undefined {
  if (event.pointerType === "pen") return event.pressure;
  // Browsers report 0.5 for a touch whose force they cannot measure, and 0 or 1 on some devices.
  if (event.pointerType === "touch" && event.pressure > 0 && event.pressure < 1 && event.pressure !== 0.5) return event.pressure;
  return undefined;
}

/**
 * The ink inputs one pointer event carries: every coalesced sample the browser batched into it,
 * mapped to world units by `toWorld`. A fast stroke keeps its shape instead of being drawn at
 * frame rate.
 */
export function inkInputsFromPointer(event: InkPointerEvent, toWorld: (clientX: number, clientY: number) => Point): InkInput[] {
  const batch = event.getCoalescedEvents?.() ?? [];
  const events = batch.length > 0 ? batch : [event];
  return events.map((sample) => {
    const point = toWorld(sample.clientX, sample.clientY);
    const pressure = pressureOf(sample);
    const tilt = tiltOf(sample);
    const azimuth = sample.pointerType === "pen" && typeof sample.azimuthAngle === "number" && Number.isFinite(sample.azimuthAngle) ? sample.azimuthAngle : undefined;
    const kind = sample.pointerType === "pen" ? "stylus" as const : sample.pointerType === "touch" && pressure !== undefined ? "forceTouch" as const : "touch" as const;
    return { x: point.x, y: point.y, time: sample.timeStamp, kind, ...(pressure === undefined ? {} : { pressure }), ...(tilt === undefined ? {} : { tilt }), ...(azimuth === undefined ? {} : { azimuth }) };
  });
}
