import { useEffect, useRef, useState, type JSX } from "react";
import { animate, createPinchGesture, easeOut } from "@ui-kit/motion";
import type { Animation, Driver, PinchGesture, PinchSnapshot } from "@ui-kit/motion";
import { createScheduler } from "@ui-kit/motion";
import type { Experiment } from "../types";

// Motion has drag momentum; the multi-pointer sibling is pinch/resize. The engine
// half is createPinchGesture — it tracks every pointer that starts on the element
// and reports one frozen snapshot: center, distance, scale, rotation, pan, with
// the baseline re-anchored each time the pair reforms. This demo is the honest
// consumer: the snapshot *is* the transform, written straight to the element every
// change, and Reset plays the values back to identity through animate() so the
// release feels sprung rather than snapped.

interface Display {
  scale: number;
  rotation: number;
  x: number;
  y: number;
}

const IDENTITY: Display = { scale: 1, rotation: 0, x: 0, y: 0 };

function prefersReducedMotion(): boolean {
  if (typeof globalThis.matchMedia !== "function") return false;
  return globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function Demo(): JSX.Element {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const pinchRef = useRef<PinchGesture | null>(null);
  const driverRef = useRef<Driver | null>(null);
  const animRef = useRef<Animation | null>(null);
  const displayRef = useRef<Display>({ ...IDENTITY });
  const lastPinchRef = useRef<PinchSnapshot | null>(null);
  const aliveRef = useRef(true);

  const [readout, setReadout] = useState({ active: false, pointers: 0, scale: 1, rotation: 0, distance: 0 });

  const apply = (d: Display): void => {
    displayRef.current = d;
    const box = boxRef.current;
    if (box === null) return;
    if (d.scale === 1 && d.rotation === 0 && d.x === 0 && d.y === 0) {
      box.style.transform = "";
      return;
    }
    box.style.transform =
      `translate(${d.x.toFixed(1)}px, ${d.y.toFixed(1)}px) ` +
      `rotate(${d.rotation.toFixed(1)}deg) scale(${d.scale.toFixed(3)})`;
  };

  useEffect(() => {
    aliveRef.current = true;
    const box = boxRef.current;
    if (box === null) return;
    const pinch = createPinchGesture({ element: box });
    driverRef.current = { scheduler: createScheduler(), reducedMotion: prefersReducedMotion };
    pinchRef.current = pinch;
    const unsubscribe = pinch.onChange((snapshot) => {
      lastPinchRef.current = snapshot;
      if (snapshot.active) {
        apply({
          scale: snapshot.scale,
          rotation: snapshot.rotation,
          x: snapshot.pan.x,
          y: snapshot.pan.y,
        });
      }
      setReadout({
        active: snapshot.active,
        pointers: snapshot.pointerCount,
        scale: Math.round(snapshot.scale * 100) / 100,
        rotation: Math.round(snapshot.rotation * 10) / 10,
        distance: Math.round(snapshot.distance),
      });
    });
    return () => {
      aliveRef.current = false;
      animRef.current?.stop();
      unsubscribe();
      pinch.dispose();
      pinchRef.current = null;
      driverRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reset = (): void => {
    const driver = driverRef.current;
    if (driver === null) return;
    animRef.current?.stop();
    const from = { ...displayRef.current };
    const animation = animate({
      from: 0,
      to: 1,
      easing: easeOut,
      durationMs: 380,
      driver,
      onUpdate: (t) => {
        apply({
          scale: from.scale + (IDENTITY.scale - from.scale) * t,
          rotation: from.rotation + (IDENTITY.rotation - from.rotation) * t,
          x: from.x + (IDENTITY.x - from.x) * t,
          y: from.y + (IDENTITY.y - from.y) * t,
        });
      },
      onComplete: () => {
        apply({ ...IDENTITY });
      },
    });
    animRef.current = animation;
  };

  return (
    <div data-example="motion-pinch">
      <div data-slot="p-stage">
        <div ref={boxRef} data-slot="p-box" data-active={readout.active || undefined}>
          <span data-slot="p-box-label">pinch me</span>
        </div>
        <div data-slot="p-hint">two fingers on the box — spread, twist, drag</div>
      </div>
      <div data-slot="m-panel">
        <div data-slot="m-actions">
          <button type="button" data-slot="m-action" onClick={reset}>
            Reset
          </button>
        </div>
      </div>
      <dl data-slot="m-readout">
        <div data-slot="m-stat">
          <dt>pointers</dt>
          <dd>{readout.pointers}</dd>
        </div>
        <div data-slot="m-stat">
          <dt>scale</dt>
          <dd>{readout.scale}×</dd>
        </div>
        <div data-slot="m-stat">
          <dt>rotation</dt>
          <dd>{readout.rotation}°</dd>
        </div>
        <div data-slot="m-stat">
          <dt>distance</dt>
          <dd>{readout.distance}px</dd>
        </div>
        <div data-slot="m-stat">
          <dt>state</dt>
          <dd>{readout.active ? "pinching" : readout.pointers > 0 ? "one finger" : "rest"}</dd>
        </div>
      </dl>
      <p data-slot="m-note">
        The snapshot is the transform: scale multiplies the baseline distance, rotation is the
        shortest arc from the baseline angle, pan is the midpoint's travel. Lift a finger and the
        pair re-baselines — the next pinch starts from 1× again, not from where the old one ended.
        Needs a touchscreen; on a trackpad, ctrl+scroll is the browser's own pinch and stays its own.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "motion-pinch",
  group: "motion",
  title: "Pinch to resize",
  blurb: "createPinchGesture tracks every pointer on the element and reports center, distance, scale, rotation and pan as one snapshot — the transform is a direct write, and Reset springs back through animate().",
  tryThis: [
    "Two fingers spread apart on the box — scale follows the distance ratio",
    "Twist both fingers — rotation follows the shortest arc",
    "Drag both together — the midpoint pans; lift one finger and the pair re-baselines",
  ],
  uses: ["createPinchGesture", "gesture.onChange", "animate"],
  Component: Demo,
};
