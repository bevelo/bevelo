import { describe, expect, it } from "vite-plus/test";
import { createValueTrack } from "../src/live/bundle";
import type { ValueTrackSpec } from "../src/live/bundle";
import type { ResolvedPolicy, SegmentInput } from "../src/pure/types";

/** A spec whose intent the test flips by hand. */
function spec(initial: string): { spec: ValueTrackSpec; set(text: string): void } {
  let text = initial;
  return {
    spec: { name: "color", intent: () => text },
    set(next: string) {
      text = next;
    },
  };
}

describe("createValueTrack", () => {
  it("mounts at the intent with no travel", () => {
    const { spec: s } = spec("#fff");
    const track = createValueTrack(s);
    expect(track.value()).toBe("rgba(255, 255, 255, 1)");
    expect(track.settled).toBe(true);
  });

  it("animates a colour retarget through rgba lanes and lands exactly", () => {
    const { spec: s, set } = spec("#fff");
    const track = createValueTrack(s, { policy: { type: "tween", durationMs: 100 } });
    set("#000");
    track.sample(0);
    track.sample(50);
    const mid = track.value();
    expect(mid).toMatch(/^rgba\(\d+, \d+, \d+, 1\)$/);
    expect(mid).not.toBe("rgba(255, 255, 255, 1)");
    expect(mid).not.toBe("rgba(0, 0, 0, 1)");
    track.sample(100);
    expect(track.value()).toBe("rgba(0, 0, 0, 1)");
    expect(track.settled).toBe(true);
  });

  it("interpolates units and keeps the target's unit", () => {
    const { spec: s, set } = spec("0px");
    const track = createValueTrack(s, { policy: { type: "tween", durationMs: 100 } });
    set("100%");
    track.sample(0);
    track.sample(50);
    expect(track.value()).toMatch(/^\d+(\.\d+)?%$/);
    track.sample(100);
    expect(track.value()).toBe("100%");
  });

  it("animates a box shadow between hex colours without producing invalid CSS", () => {
    const { spec: s, set } = spec("5px 5px 50px #e2e8f0");
    const track = createValueTrack(s, { policy: { type: "tween", durationMs: 100, ease: "linear" } });
    set("5px 5px 5px #000");
    track.sample(0);
    track.sample(50);
    expect(track.value()).toBe("5px 5px 27.5px rgba(113, 116, 120, 1)");
    track.sample(100);
    expect(track.value()).toBe("5px 5px 5px rgba(0, 0, 0, 1)");
  });

  it("carries each lane's measured velocity into a launch", () => {
    const inputs: SegmentInput[] = [];
    const policy: ResolvedPolicy = {
      kind: "tween",
      build(input) {
        inputs.push(input);
        return {
          durationMs: 100,
          at: (elapsed) => ({
            value: input.from + (input.to - input.from) * (elapsed / 100),
            velocity: 100,
          }),
          done: (elapsed) => elapsed >= 100,
        };
      },
    };
    const track = createValueTrack({ name: "x", intent: () => "0px", policy });
    track.launch({ value: "10px", to: "0px" });
    track.sample(0);
    track.sample(50);
    track.launch({ to: "100px" });
    track.sample(50);
    expect(inputs.at(-1)?.velocity).toBe(100);
  });

  it("jumps when the shapes cannot share lanes", () => {
    const { spec: s, set } = spec("10px");
    const track = createValueTrack(s);
    set("auto");
    track.sample(0);
    expect(track.value()).toBe("auto");
    expect(track.settled).toBe(true);
  });

  it("recovers lanes after a jump", () => {
    const { spec: s, set } = spec("#fff");
    const track = createValueTrack(s, { policy: { type: "tween", durationMs: 100 } });
    set("auto");
    track.sample(0);
    expect(track.value()).toBe("auto");
    set("#000");
    track.sample(0);
    track.sample(100);
    expect(track.value()).toBe("rgba(0, 0, 0, 1)");
  });

  it("plays CSS text through its intermediate stops and segment times", () => {
    let frames = true;
    const track = createValueTrack({
      name: "width",
      intent: () => "100px",
      keyframes: () => frames ? {
        type: "keyframes",
        values: ["0px", "50px", "200px", "100px"],
        durationMs: 200,
        ease: "linear",
        times: [0, 0.1, 0.9, 1],
      } : undefined,
    });
    track.sample(0);
    expect(track.value()).toBe("0px");
    track.sample(100);
    expect(track.value()).toBe("125px");
    track.sample(200);
    expect(track.value()).toBe("100px");
    expect(track.settled).toBe(true);
    frames = false;
  });

  it("notifies subscribers with the formatted value", () => {
    const { spec: s, set } = spec("#fff");
    const track = createValueTrack(s);
    const seen: string[] = [];
    track.subscribe((value) => seen.push(value));
    set("#000");
    track.sample(0);
    expect(seen.at(-1)).toBe("rgba(255, 255, 255, 1)");
  });
});
