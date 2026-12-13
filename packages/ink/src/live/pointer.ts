// PointerEvent normalization for ink input capture.
// @experimental — may change in any minor release.

import type { InkInputPoint, InkInputType } from "../pure/types";

function inputType(pointerType: string): InkInputType {
  if (pointerType === "pen" || pointerType === "touch" || pointerType === "mouse") return pointerType;
  return "unknown";
}

function tiltToAltitudeAzimuth(tiltXDegrees: number, tiltYDegrees: number): { altitude: number; azimuth: number } {
  const tiltX = tiltXDegrees * Math.PI / 180;
  const tiltY = tiltYDegrees * Math.PI / 180;
  const tx = Math.tan(tiltX);
  const ty = Math.tan(tiltY);
  const magnitude = Math.hypot(tx, ty);
  if (!Number.isFinite(magnitude) || magnitude < 1e-9) return { altitude: Math.PI / 2, azimuth: 0 };
  return {
    altitude: Math.atan(1 / magnitude),
    azimuth: Math.atan2(ty, tx),
  };
}

/**
 * Convert one PointerEvent into an ink input point. Coordinates are client coordinates;
 * the host remains responsible for camera and element transforms.
 */
export function inkInputFromPointerEvent(event: PointerEvent): InkInputPoint {
  const { altitude, azimuth } = tiltToAltitudeAzimuth(event.tiltX, event.tiltY);
  return {
    x: event.clientX,
    y: event.clientY,
    time: event.timeStamp,
    pressure: event.pressure,
    altitude,
    azimuth,
    inputType: inputType(event.pointerType),
  };
}

/** Convert a pointer event and every available coalesced sample, oldest first. */
export function coalescedInkInputsFromPointerEvent(event: PointerEvent): readonly InkInputPoint[] {
  const coalesced = typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : [];
  const events = coalesced.length > 0 ? coalesced : [event];
  return events.map((sample) => inkInputFromPointerEvent(sample));
}
