/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createManualFrameLoop } from "@bevelo/runtime";
import { forall, gen } from "../../../scripts/lib/verify-kit";
import { cubicBezier } from "../src/easing";
import { createGestureState } from "../src/live/gesture";
import { cssRunner } from "../src/live/presence";
import { createScene } from "../src/live/scene";
import { createSpringValue } from "../src/live/spring-value";
import { createTrack } from "../src/live/track";
import { solveSpring } from "../src/spring";

function pointerMouseEvent(
  type: string,
  fields: { pointerId?: number; pointerType?: string; isPrimary?: boolean; button?: number; clientX?: number; clientY?: number },
): MouseEvent {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: fields.button ?? 0,
    clientX: fields.clientX ?? 0,
    clientY: fields.clientY ?? 0,
  });
  Object.defineProperties(event, {
    pointerId: { value: fields.pointerId, configurable: true },
    pointerType: { value: fields.pointerType ?? "mouse", configurable: true },
    isPrimary: { value: fields.isPrimary ?? true, configurable: true },
  });
  return event;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("historical fix regressions (property-based)", () => {
  it("356f7bcb: live/gesture.ts ends press only on press pointerId and button", () => {
    forall(
      gen.record({
        primaryId: gen.int(1, 20),
        events: gen.array(
          gen.record({
            kind: gen.pick(["up", "cancel"] as const),
            foreignPointer: gen.bool(),
            button: gen.int(0, 4),
          }),
          1,
          12,
        ),
      }),
      ({ primaryId, events }) => {
        const el = document.createElement("button");
        document.body.appendChild(el);
        const gestures = createGestureState({ element: el });
        try {
          el.dispatchEvent(
            pointerMouseEvent("pointerdown", {
              pointerId: primaryId,
              pointerType: "mouse",
              isPrimary: true,
              button: 0,
              clientX: 10,
              clientY: 10,
            }),
          );
          if (!gestures.pressed) return false;

          let stillPressed = true;
          for (const ev of events) {
            const pointerId = ev.foreignPointer ? primaryId + 1 : primaryId;
            if (ev.kind === "up") {
              document.body.dispatchEvent(
                pointerMouseEvent("pointerup", {
                  pointerId,
                  pointerType: "mouse",
                  button: ev.button,
                  clientX: 10,
                  clientY: 10,
                }),
              );
              if (!ev.foreignPointer && ev.button === 0) {
                stillPressed = false;
              }
            } else {
              document.body.dispatchEvent(
                pointerMouseEvent("pointercancel", {
                  pointerId,
                  pointerType: "mouse",
                  button: ev.button,
                }),
              );
              if (!ev.foreignPointer) {
                stillPressed = false;
              }
            }
            if (gestures.pressed !== stillPressed) return false;
          }

          if (stillPressed) {
            document.body.dispatchEvent(
              pointerMouseEvent("pointerup", {
                pointerId: primaryId,
                pointerType: "mouse",
                button: 0,
                clientX: 10,
                clientY: 10,
              }),
            );
            if (gestures.pressed) return false;
          }
          return true;
        } finally {
          gestures.dispose();
          el.remove();
        }
      },
      { runs: 100, seed: 0x356f7bcb },
    );
  });

  it("b74fc255: springValue retarget starts from the last sampled value and velocity", () => {
    forall(
      gen.record({
        start: gen.float(-200, 200),
        midTarget: gen.float(-200, 200),
        finalTarget: gen.float(-200, 200),
        frames: gen.int(2, 6),
      }),
      ({ start, midTarget, finalTarget, frames }) => {
        if (Math.abs(midTarget - start) < 5) return true;
        const frame = createManualFrameLoop();
        const sv = createSpringValue(start, { frame, onUpdate: () => {} });
        let firstOutcome: boolean | undefined;
        void sv.to(midTarget).then((res) => {
          firstOutcome = res;
        });
        for (let f = 0; f < frames; f += 1) frame.advance(16);
        const sampledValue = sv.value;
        const sampledVelocity = sv.velocity;

        void sv.to(finalTarget);
        if (sv.value !== sampledValue || sv.velocity !== sampledVelocity) return false;
        void firstOutcome;

        frame.advance(16);
        const expected = solveSpring({
          from: sampledValue,
          to: finalTarget,
          velocity: sampledVelocity,
        }).at(0.016);
        return Math.abs(sv.value - expected) < 1e-5;
      },
      { runs: 80, seed: 0xb74fc255 },
    );
  });

  it("a5427983: track.launch() arms at release value and holds launch target until intent changes", () => {
    forall(
      gen.record({
        initial: gen.float(-100, 100),
        releaseValue: gen.float(-200, 200),
        releaseVelocity: gen.float(-500, 500),
        launchTo: gen.float(-200, 200),
        nextIntent: gen.float(-200, 200),
      }),
      ({ initial, releaseValue, releaseVelocity, launchTo, nextIntent }) => {
        let intent = initial;
        const track = createTrack({ name: "x", role: "transform", intent: () => intent });
        track.launch({ value: releaseValue, velocity: releaseVelocity, to: launchTo });
        if (track.settled) return false;
        const sol = solveSpring({
          stiffness: 500,
          damping: 25,
          from: releaseValue,
          to: launchTo,
          velocity: releaseVelocity,
        });
        const durMs = sol.duration() * 1000;
        track.sample(0);
        if (durMs <= 0) {
          if (Math.abs(track.value() - launchTo) > 1e-9) return false;
        } else {
          if (Math.abs(track.value() - releaseValue) > 1e-9) return false;
        }
        // Sampling again while intent stays unchanged keeps the launch target active.
        track.sample(16);
        const expected = durMs <= 16 ? launchTo : sol.at(0.016);
        if (Math.abs(track.value() - expected) > 1e-5) return false;

        // Changing intent breaks launchLock and retargets cleanly from continuity.
        intent = nextIntent;
        const before = track.value();
        track.sample(32);
        return Number.isFinite(track.value()) && Number.isFinite(before);
      },
      { runs: 100, seed: 0xa5427983 },
    );
  });

  it("a5427983: scene.cancel() lands on identity or freezes offset according to land option", () => {
    forall(
      gen.record({
        x0: gen.int(0, 200),
        y0: gen.int(0, 200),
        dx: gen.int(10, 150),
        dy: gen.int(10, 150),
        land: gen.bool(),
      }),
      ({ x0, y0, dx, dy, land }) => {
        const frame = createManualFrameLoop();
        const el = document.createElement("div");
        document.body.appendChild(el);
        let currentRect = { x: x0, y: y0, width: 80, height: 40 };
        el.getBoundingClientRect = () => ({
          x: currentRect.x,
          y: currentRect.y,
          width: currentRect.width,
          height: currentRect.height,
          top: currentRect.y,
          left: currentRect.x,
          right: currentRect.x + currentRect.width,
          bottom: currentRect.y + currentRect.height,
          toJSON: () => ({}),
        });
        const scene = createScene({ frame, reducedMotion: () => false });
        try {
          scene.register("box", el);
          void scene.commit(() => {
            currentRect = { x: x0 + dx, y: y0 + dy, width: 80, height: 40 };
          });
          if (!scene.projecting || scene.frozen) return false;
          frame.advance(16);
          scene.cancel({ land });
          if (scene.projecting) return false;
          if (scene.frozen !== !land) return false;
          if (land && el.style.transform !== "translate3d(0px, 0px, 0px)") return false;
          if (!land && (el.style.transform === "" || el.style.transform === "translate3d(0px, 0px, 0px)")) {
            return false;
          }
          return true;
        } finally {
          scene.dispose();
          el.remove();
        }
      },
      { runs: 80, seed: 0xa5427984 },
    );
  });

  it("1a5924e6: cssRunner shares one root getAnimations() lookup per frame across elements", async () => {
    const view = document.defaultView!;
    const originalRaf = view.requestAnimationFrame;
    const originalCancel = view.cancelAnimationFrame;
    const originalGetAnimations = (document as unknown as { getAnimations?: unknown }).getAnimations;
    try {
      let trials = 0;
      const cases: Array<{ count: number; activeMask: number }> = [];
      forall(
        gen.record({
          count: gen.int(1, 5),
          activeMask: gen.int(0, 31),
        }),
        (sample) => {
          trials += 1;
          if (trials <= 12) cases.push(sample);
          return true;
        },
        { runs: 12, seed: 0x1a5924e6 },
      );

      let frameTime = 100;
      for (const { count, activeMask } of cases) {
        let nextId = 1;
        let pendingFrame: FrameRequestCallback[] = [];
        view.requestAnimationFrame = (cb) => {
          pendingFrame.push(cb);
          return nextId++;
        };
        view.cancelAnimationFrame = () => {};

        const elements: HTMLElement[] = [];
        const finishes: Array<() => void> = [];
        const activeAnimations: Array<{ effect: { target: Element }; finished: Promise<void> }> = [];
        for (let i = 0; i < count; i += 1) {
          const host = document.createElement("div");
          const child = document.createElement("span");
          host.appendChild(child);
          document.body.appendChild(host);
          elements.push(host);
          if ((activeMask & (1 << i)) !== 0) {
            let resolveAnim: () => void = () => {};
            const finished = new Promise<void>((r) => {
              resolveAnim = r;
            });
            finishes.push(resolveAnim);
            activeAnimations.push({ effect: { target: child }, finished });
          }
        }

        const getAnimations = vi.fn(() => activeAnimations);
        (document as unknown as { getAnimations: unknown }).getAnimations = getAnimations;

        const settled = elements.map(() => false);
        const controllers = elements.map(() => new AbortController());
        elements.forEach((el, idx) => {
          void cssRunner(el, "entering", controllers[idx]!.signal).then(() => {
            settled[idx] = true;
          });
        });

        const frameCallbacks = pendingFrame;
        pendingFrame = [];
        frameTime += 16;
        for (const cb of frameCallbacks) cb(frameTime);
        await Promise.resolve();
        await Promise.resolve();

        expect(getAnimations).toHaveBeenCalledTimes(1);
        for (let i = 0; i < count; i += 1) {
          const hasAnim = (activeMask & (1 << i)) !== 0;
          expect(settled[i]).toBe(!hasAnim);
        }
        for (const resolveAnim of finishes) resolveAnim();
        await vi.waitFor(() => {
          expect(settled.every(Boolean)).toBe(true);
        });
        for (const el of elements) el.remove();
      }
    } finally {
      view.requestAnimationFrame = originalRaf;
      view.cancelAnimationFrame = originalCancel;
      if (originalGetAnimations === undefined) {
        delete (document as unknown as { getAnimations?: unknown }).getAnimations;
      } else {
        (document as unknown as { getAnimations?: unknown }).getAnimations = originalGetAnimations;
      }
    }
  });

  it("72e5c442: solveSpring and cubicBezier endpoints, settling, and monotonicity hold universally", () => {
    forall(
      gen.record({
        stiffness: gen.float(20, 800),
        damping: gen.float(2, 120),
        mass: gen.float(0.5, 4),
        from: gen.float(-300, 300),
        to: gen.float(-300, 300),
        velocity: gen.float(-300, 300),
        eps: gen.pick([0.01, 0.001, 0.0005]),
      }),
      ({ stiffness, damping, mass, from, to, velocity, eps }) => {
        const sol = solveSpring({ stiffness, damping, mass, from, to, velocity });
        const dur = sol.duration(eps);
        return (
          sol.at(0) === from &&
          Math.abs(sol.velocityAt(0) - velocity) <= 1e-6 * Math.max(1, Math.abs(velocity)) &&
          Number.isFinite(dur) &&
          Math.abs(sol.at(dur) - to) <= eps + 1e-12 &&
          Math.abs(sol.velocityAt(dur)) <= eps + 1e-12
        );
      },
      { runs: 150, seed: 0x72e5c442 },
    );

    forall(
      gen.record({
        x1: gen.float(0, 1),
        y1: gen.float(0, 1),
        x2: gen.float(0, 1),
        y2: gen.float(0, 1),
        a: gen.float(0, 1),
        b: gen.float(0, 1),
      }),
      ({ x1, y1, x2, y2, a, b }) => {
        const ease = cubicBezier(x1, y1, x2, y2);
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        return ease(0) === 0 && ease(1) === 1 && ease(lo) <= ease(hi) + 1e-6;
      },
      { runs: 150, seed: 0x72e5c443 },
    );
  });
});
