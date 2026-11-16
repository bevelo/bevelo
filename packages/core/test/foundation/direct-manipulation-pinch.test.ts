import { describe, expect, it } from "vite-plus/test";
import {
  contactPair,
  pinchGesture,
  pinchOf,
  pinchTransform,
} from "../../src/foundation/direct-manipulation/pinch";
import type { Contact, ContactPair } from "../../src/foundation/direct-manipulation/pinch";
import { IDENTITY_TRANSFORM, mapPoint } from "../../src/foundation/direct-manipulation/transform";

const contact = (id: number, x: number, y: number): Contact => ({ id, x, y });

/** A pair with the ids the tests name, so a mismatch is visible. */
const pair = (first: Contact, second: Contact): ContactPair => ({ first, second });

function expectPoint(actual: { x: number; y: number }, expected: { x: number; y: number }): void {
  expect(actual.x).toBeCloseTo(expected.x, 10);
  expect(actual.y).toBeCloseTo(expected.y, 10);
}

describe("contactPair", () => {
  it("takes the two lowest pointer ids, in id order", () => {
    const found = contactPair([contact(2, 100, 0), contact(1, 0, 0)]);
    expect(found?.first).toEqual(contact(1, 0, 0));
    expect(found?.second).toEqual(contact(2, 100, 0));
  });

  it("does not re-anchor on a third finger", () => {
    const found = contactPair([contact(3, 50, 50), contact(1, 0, 0), contact(2, 100, 0)]);
    expect(found?.first.id).toBe(1);
    expect(found?.second.id).toBe(2);
  });

  it("drops a contact with no usable position", () => {
    const found = contactPair([contact(1, Number.NaN, 0), contact(2, 10, 10), contact(3, 20, 20)]);
    expect(found?.first.id).toBe(2);
    expect(found?.second.id).toBe(3);
  });

  it("treats a repeated pointer id as one finger", () => {
    const found = contactPair([contact(1, 0, 0), contact(1, 10, 10), contact(2, 100, 0)]);
    expect(found?.first).toEqual(contact(1, 0, 0));
    expect(found?.second.id).toBe(2);
  });

  it("answers undefined for fewer than two fingers", () => {
    expect(contactPair([])).toBeUndefined();
    expect(contactPair([contact(1, 0, 0)])).toBeUndefined();
    expect(contactPair([contact(1, Number.NaN, 0)])).toBeUndefined();
  });

  it("orders by id, not by sign", () => {
    const found = contactPair([contact(2, 0, 0), contact(-1, 10, 0)]);
    expect(found?.first.id).toBe(-1);
    expect(found?.second.id).toBe(2);
  });
});

describe("pinchOf", () => {
  it("measures a spread as a scale about the untouched midpoint", () => {
    const start = pair(contact(1, 0, 0), contact(2, 100, 0));
    const current = pair(contact(1, 0, 0), contact(2, 200, 0));
    const pinch = pinchOf(start, current);
    expect(pinch).toBeDefined();
    if (pinch === undefined) {
      return;
    }
    expect(pinch.scale).toBe(2);
    expect(pinch.rotation).toBe(0);
    expectPoint(pinch.origin, { x: 50, y: 0 });
    expectPoint({ x: pinch.x, y: pinch.y }, { x: 50, y: 0 });
  });

  it("measures a two-finger drag as the midpoint's travel", () => {
    const start = pair(contact(1, 0, 0), contact(2, 100, 0));
    const current = pair(contact(1, 10, 10), contact(2, 110, 10));
    const pinch = pinchOf(start, current);
    expect(pinch).toBeDefined();
    if (pinch === undefined) {
      return;
    }
    expect(pinch.scale).toBe(1);
    expect(pinch.rotation).toBe(0);
    expectPoint({ x: pinch.x, y: pinch.y }, { x: 10, y: 10 });
  });

  it("measures a turn of the chord as a rotation", () => {
    const start = pair(contact(1, 0, 0), contact(2, 100, 0));
    const current = pair(contact(1, 20, 10), contact(2, 20, 110));
    const pinch = pinchOf(start, current);
    expect(pinch).toBeDefined();
    if (pinch === undefined) {
      return;
    }
    expect(pinch.rotation).toBeCloseTo(90, 10);
    expect(pinch.scale).toBeCloseTo(1, 10);
    expectPoint(pinch.origin, { x: 50, y: 0 });
    expectPoint({ x: pinch.x, y: pinch.y }, { x: -30, y: 60 });
  });

  it("takes the short way round", () => {
    const start = pair(contact(1, 0, 0), contact(2, 100, 0));
    const angle = (350 * Math.PI) / 180;
    const current = pair(contact(1, 0, 0), {
      id: 2,
      x: Math.cos(angle) * 100,
      y: Math.sin(angle) * 100,
    });
    const pinch = pinchOf(start, current);
    expect(pinch?.rotation).toBeCloseTo(-10, 10);
  });

  it("reports no scale when the fingers started on the same pixel", () => {
    const start = pair(contact(1, 5, 5), contact(2, 5, 5));
    const current = pair(contact(1, 0, 0), contact(2, 10, 0));
    const pinch = pinchOf(start, current);
    expect(pinch).toBeDefined();
    if (pinch === undefined) {
      return;
    }
    // Infinity here would collapse everything on the page; "no change yet" is the
    // only answer a caller can act on.
    expect(pinch.scale).toBe(1);
    expect(pinch.rotation).toBe(0);
    expectPoint(pinch.origin, { x: 5, y: 5 });
    expectPoint({ x: pinch.x, y: pinch.y }, { x: 0, y: -5 });
  });

  it("answers undefined when the fingers are not the same two", () => {
    const start = pair(contact(1, 0, 0), contact(2, 100, 0));
    expect(pinchOf(start, pair(contact(1, 0, 0), contact(3, 100, 0)))).toBeUndefined();
    expect(pinchOf(start, pair(contact(2, 0, 0), contact(1, 100, 0)))).toBeUndefined();
  });


  it("answers undefined when a midpoint overflows", () => {
    // Two finite contacts can still add up to Infinity; the guard is what keeps
    // that from becoming a NaN scale in a transform.
    const huge = pair(contact(1, 1e308, 0), contact(2, 1e308, 0));
    expect(pinchOf(huge, huge)).toBeUndefined();
  });
  it("answers undefined for a broken contact", () => {
    const start = pair(contact(1, 0, 0), contact(2, 100, 0));
    const broken = pair(contact(1, Number.NaN, 0), contact(2, 100, 0));
    expect(pinchOf(start, broken)).toBeUndefined();
  });
});

describe("pinchGesture", () => {
  const start = pair(contact(1, 0, 0), contact(2, 100, 0));

  it("is a pinch while both fingers are down", () => {
    const gesture = pinchGesture(start, [contact(1, 0, 0), contact(2, 100, 0)]);
    expect(gesture.kind).toBe("pinch");
    if (gesture.kind !== "pinch") {
      return;
    }
    expect(gesture.pair.first.id).toBe(1);
    expect(gesture.pinch.scale).toBe(1);
  });

  it("becomes a pan anchored at the finger that is left", () => {
    // The pan is anchored at the remaining finger's current position, not at its
    // position when the gesture began: the midpoint already moved by the pinch,
    // and counting the finger's whole travel again would jump.
    const gesture = pinchGesture(start, [contact(1, 30, 40)]);
    expect(gesture).toEqual({ kind: "pan", contact: contact(1, 30, 40) });
    const other = pinchGesture(start, [contact(2, 60, 70)]);
    expect(other).toEqual({ kind: "pan", contact: contact(2, 60, 70) });
  });

  it("is a pan when a finger is replaced by a new one", () => {
    const gesture = pinchGesture(start, [contact(1, 10, 0), contact(3, 90, 0)]);
    expect(gesture).toEqual({ kind: "pan", contact: contact(1, 10, 0) });
  });

  it("ends when no finger is left", () => {
    expect(pinchGesture(start, [])).toEqual({ kind: "ended" });
  });

  it("ends when the pinch cannot be measured at all", () => {
    const huge = pair(contact(1, 1e308, 0), contact(2, 1e308, 0));
    expect(pinchGesture(huge, [huge.first, huge.second])).toEqual({ kind: "ended" });
  });

  it("ends when the only finger left has no position", () => {
    expect(pinchGesture(start, [contact(1, Number.NaN, 0)])).toEqual({ kind: "ended" });
  });

  it("carries the pair it measured, not a fresh one", () => {
    const gesture = pinchGesture(start, [contact(2, 120, 0), contact(1, 20, 0)]);
    expect(gesture.kind).toBe("pinch");
    if (gesture.kind === "pinch") {
      expect(gesture.pair.first.id).toBe(1);
      expect(gesture.pair.second.id).toBe(2);
    }
  });
});

describe("pinchTransform", () => {
  it("maps the fingers' starting positions onto their current ones", () => {
    const start = pair(contact(1, 0, 0), contact(2, 100, 0));
    const current = pair(contact(1, 0, 0), contact(2, 200, 0));
    const pinch = pinchOf(start, current);
    expect(pinch).toBeDefined();
    if (pinch === undefined) {
      return;
    }
    const transform = pinchTransform(pinch);
    expectPoint(mapPoint(transform, { x: 0, y: 0 }), { x: 0, y: 0 });
    expectPoint(mapPoint(transform, { x: 100, y: 0 }), { x: 200, y: 0 });
  });

  it("keeps the content under the fingers when the pinch turns", () => {
    const start = pair(contact(1, 0, 0), contact(2, 100, 0));
    const current = pair(contact(1, 20, 10), contact(2, 20, 110));
    const pinch = pinchOf(start, current);
    expect(pinch).toBeDefined();
    if (pinch === undefined) {
      return;
    }
    const transform = pinchTransform(pinch);
    expectPoint(mapPoint(transform, { x: 0, y: 0 }), { x: 20, y: 10 });
    expectPoint(mapPoint(transform, { x: 100, y: 0 }), { x: 20, y: 110 });
  });

  it("turns and spreads at once", () => {
    const start = pair(contact(1, 0, 0), contact(2, 100, 0));
    const current = pair(contact(1, 20, 10), contact(2, 20, 210));
    const pinch = pinchOf(start, current);
    expect(pinch).toBeDefined();
    if (pinch === undefined) {
      return;
    }
    expect(pinch.scale).toBeCloseTo(2, 10);
    expect(pinch.rotation).toBeCloseTo(90, 10);
    const transform = pinchTransform(pinch);
    expectPoint(mapPoint(transform, { x: 0, y: 0 }), { x: 20, y: 10 });
    expectPoint(mapPoint(transform, { x: 100, y: 0 }), { x: 20, y: 210 });
  });

  it("answers the identity for a pinch with a broken number", () => {
    expect(
      pinchTransform({
        scale: Number.NaN,
        rotation: 0,
        origin: { x: 0, y: 0 },
        x: 0,
        y: 0,
      }),
    ).toBe(IDENTITY_TRANSFORM);
  });
});
