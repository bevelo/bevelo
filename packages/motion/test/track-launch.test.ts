/** @vitest-environment jsdom */
// track.launch() — the seam a throw needs.
//
// A gesture moves a value with jump(), which is right while the pointer owns it: no travel to
// interpolate, and no velocity a next segment should inherit. On release the host knows where
// the element was let go and how fast, and the travel has to continue from there. Before this
// the only ways were to re-target through jump() (velocity zeroed, throw gone) or to sample an
// inertia segment by hand inside a frame job — engine work in a component file.
//
// What is pinned here: the launch value is what the frame that starts the segment reports, the
// velocity is carried into the segment, a launch requests its own frame, a gesture taking the
// value back disarms one, reduced motion lands instead of travelling, and a NaN from the pointer
// stream degrades to "no velocity" rather than a vanishing element.

import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createManualFrameLoop } from "@ui-kit/runtime";
import { createStage } from "../src/live/stage";
import { createTrack } from "../src/live/track";

const element = (): HTMLElement => {
  const node = document.createElement("div");
  document.body.append(node);
  return node;
};

let x = 0;

beforeEach(() => {
  x = 0;
  document.body.replaceChildren();
});

describe("track.launch", () => {
  it("starts the segment from the launched value and velocity, not from rest", () => {
    const loop = createManualFrameLoop();
    const stage = createStage(element(), {
      frame: loop,
      policy: { type: "spring", stiffness: 400, damping: 20 },
    });
    const track = stage.track({ name: "x", intent: () => 0, role: "transform" });
    track.jump(120);

    // A throw: released at 120px moving at 2000px/s, travelling back to the intent (0).
    track.launch({ velocity: 2000 });
    // Armed but not started: the value on screen is still the release value, and the track is
    // not at rest — a released throw is not settled for the frame before it starts.
    expect(track.value()).toBe(120);
    expect(track.settled).toBe(false);

    loop.advance(16);
    // The first sampled frame reports the launch value: the segment's elapsed time is 0.
    expect(track.value()).toBe(120);
    // ... and it is moving, in the direction of the velocity it was given.
    expect(track.velocity()).toBeGreaterThan(0);

    loop.advance(16);
    expect(track.value()).toBeGreaterThan(120);
  });

  it("asks for its own frame, so a release needs no host request", () => {
    const loop = createManualFrameLoop();
    const stage = createStage(element(), { frame: loop });
    const track = stage.track({ name: "x", intent: () => 0, role: "transform" });
    track.jump(60);
    // Drain: nothing is scheduled after the jump's frame.
    loop.advance(16);
    const before = loop.stats.frames;

    track.launch({ velocity: 1000 });
    // The launch itself is demand: the next advance must run a frame.
    loop.advance(16);
    expect(loop.stats.frames).toBeGreaterThan(before);
    expect(track.settled).toBe(false);
  });

  it("travels to an explicit target instead of the intent", () => {
    const loop = createManualFrameLoop();
    const stage = createStage(element(), {
      frame: loop,
      policy: { type: "spring", stiffness: 300, damping: 30 },
    });
    const track = stage.track({ name: "x", intent: () => 0, role: "transform" });
    track.jump(0);

    // A fling that ends nowhere near the intent's target.
    track.launch({ velocity: 3000, to: 240 });
    for (let frame = 0; frame < 200 && !track.settled; frame += 1) loop.advance(16);
    expect(track.value()).toBe(240);
    expect(track.settled).toBe(true);
  });

  it("is disarmed by a gesture that takes the value back", () => {
    const loop = createManualFrameLoop();
    const stage = createStage(element(), { frame: loop });
    const track = stage.track({ name: "x", intent: () => 0, role: "transform" });

    track.jump(50);
    track.launch({ velocity: 4000 });
    // A second pointer down before the frame ran: the throw never happened.
    track.jump(10);

    loop.advance(16);
    // No travel from the armed launch: the gesture owns the value again.
    expect(track.value()).toBe(10);
    expect(track.velocity()).toBe(0);
  });

  it("lands instead of travelling when the user asked for reduced motion", () => {
    const loop = createManualFrameLoop();
    const stage = createStage(element(), { frame: loop, reducedMotion: () => true });
    const track = stage.track({ name: "x", intent: () => 240, role: "transform" });
    track.jump(0);

    track.launch({ velocity: 5000 });
    expect(track.value()).toBe(240);
    expect(track.velocity()).toBe(0);
    expect(track.settled).toBe(true);
  });

  it("ignores a non-finite field rather than poisoning the segment", () => {
    const loop = createManualFrameLoop();
    const stage = createStage(element(), {
      frame: loop,
      policy: { type: "spring", stiffness: 200, damping: 100 },
    });
    const track = stage.track({ name: "x", intent: () => 100, role: "transform" });
    track.jump(0);

    // A pointer stream that produced NaN: the launch must still be a launch.
    track.launch({ velocity: Number.NaN });
    loop.advance(16);
    expect(Number.isFinite(track.value())).toBe(true);
    for (let frame = 0; frame < 400 && !track.settled; frame += 1) loop.advance(16);
    expect(track.value()).toBe(100);
  });

  it("keeps continuity when the intent changes mid-throw", () => {
    const loop = createManualFrameLoop();
    const stage = createStage(element(), {
      frame: loop,
      policy: { type: "spring", stiffness: 400, damping: 20 },
    });
    const track = stage.track({ name: "x", intent: () => x, role: "transform" });

    x = 0;
    track.launch({ value: 0, velocity: 3000, to: 200 });
    loop.advance(16);
    loop.advance(16);
    const moving = track.value();
    expect(moving).toBeGreaterThan(0);

    // The host re-targets while the throw is in the air: the new segment starts from the value
    // on screen and the velocity behind it, which is the whole interruption rule.
    x = 40;
    stage.request();
    loop.advance(16);
    expect(track.value()).toBeGreaterThanOrEqual(moving);
  });


  it("uses the policy the launch names, not the track's own", () => {
    const loop = createManualFrameLoop();
    const stage = createStage(element(), {
      frame: loop,
      // The lane's own curve: a stiff spring, which would come straight back.
      policy: { type: "spring", stiffness: 600, damping: 40 },
    });
    const track = stage.track({ name: "x", intent: () => 0, role: "transform" });
    track.jump(120);

    // A throw: the inertia curve is a property of this gesture, so it overrides the lane's
    // registration-time policy for this travel only.
    // Inertia coasts and takes ~1s to come to rest; the lane's own spring would be back at 0
    // within a couple of hundred ms, so the direction of travel is the assertion.
    track.launch({ velocity: 3000, policy: { type: "inertia" } });
    loop.advance(16);
    loop.advance(16);
    // Inertia carries the value forward; a spring to 0 would already be pulling it back.
    expect(track.value()).toBeGreaterThan(120);

    // And the lane's own policy is still a spring for the next state-driven change.
    expect(track.velocity()).toBeGreaterThan(0);
  });
  it("reports the launched velocity before the first frame", () => {
    const track = createTrack({ name: "x", intent: () => 0 });
    track.launch({ value: 10, velocity: 1500 });
    expect(track.value()).toBe(10);
    expect(track.velocity()).toBe(1500);
  });

  it("is a no-op launch with no input: a segment from here to the intent at rest", () => {
    const loop = createManualFrameLoop();
    const stage = createStage(element(), { frame: loop });
    const track = stage.track({ name: "y", intent: () => 0, role: "transform" });
    track.jump(30);

    track.launch();
    expect(track.settled).toBe(false);
    for (let frame = 0; frame < 400 && !track.settled; frame += 1) loop.advance(16);
    expect(track.value()).toBe(0);
  });
});
