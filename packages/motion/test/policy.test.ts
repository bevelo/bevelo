import { describe, expect, it } from "vite-plus/test";
import { defaultPolicy, POLICY_KINDS, resolvePolicy } from "../src/pure/policy";
import { springSegment } from "../src/pure/segment";
import type { Policy, PropertyRole, ResolvedPolicy, SegmentInput } from "../src/pure/types";

const UP: SegmentInput = { from: 0, to: 100, velocity: 0 };
const HOUSE_TWEEN: Policy = { type: "tween", durationMs: 300, ease: [0.25, 0.1, 0.35, 1] };

describe("defaultPolicy", () => {
  it("puts a transform on a spring of 500/25", () => {
    expect(defaultPolicy("transform")).toEqual({ type: "spring", stiffness: 500, damping: 25 });
  });

  it("puts a scale on a stiffer spring, because an overshooting scale reads as a mistake", () => {
    expect(defaultPolicy("scale")).toEqual({ type: "spring", stiffness: 550, damping: 30 });
  });

  it("puts opacity, colour and everything else on the 300 ms house tween", () => {
    for (const role of ["opacity", "color", "other"] as const) {
      expect(defaultPolicy(role)).toEqual(HOUSE_TWEEN);
    }
  });

  it("returns a fresh policy each time, so one caller cannot edit another's default", () => {
    expect(defaultPolicy("opacity")).not.toBe(defaultPolicy("opacity"));
    expect(defaultPolicy("transform")).not.toBe(defaultPolicy("transform"));
  });

  it("falls back to the house tween for a role it does not know", () => {
    // A role name can arrive from a host's config, where the union is not enforced.
    expect(defaultPolicy("stagger" as PropertyRole)).toEqual(HOUSE_TWEEN);
  });
});

describe("resolvePolicy", () => {
  it("resolves the role's default when no policy is given", () => {
    expect(resolvePolicy(undefined, "transform").kind).toBe("spring");
    expect(resolvePolicy(undefined, "scale").kind).toBe("spring");
    expect(resolvePolicy(undefined, "opacity").kind).toBe("tween");
    expect(resolvePolicy(undefined, "color").kind).toBe("tween");
    expect(resolvePolicy(undefined, "other").kind).toBe("tween");
    expect(resolvePolicy().kind).toBe("tween");
  });

  it("lets an explicit policy beat the role's default", () => {
    const resolved = resolvePolicy({ type: "tween", durationMs: 100 }, "transform");
    expect(resolved.kind).toBe("tween");
    expect(resolved.build(UP).durationMs).toBe(100);
  });

  it("returns an already-resolved policy untouched", () => {
    const resolved = resolvePolicy({ type: "instant" });
    expect(resolvePolicy(resolved)).toBe(resolved);
    expect(resolvePolicy(resolved, "transform")).toBe(resolved);
  });

  it("keeps a policy resolved for another role instead of re-resolving it", () => {
    const forOpacity = resolvePolicy({ type: "keyframes", values: [0, 10], durationMs: 500 }, "opacity");
    const reused = resolvePolicy(forOpacity, "transform");
    expect(reused).toBe(forOpacity);
    expect(reused.kind).toBe("keyframes");
    // It builds what it was resolved to, not what the new role would have chosen.
    expect(reused.build(UP).durationMs).toBe(500);
  });

  it("builds a segment of the kind it reports", () => {
    const spring = resolvePolicy({ type: "spring", stiffness: 170, damping: 10 }, "other");
    expect(spring.kind).toBe("spring");
    expect(spring.build(UP).at(100).value).toBe(
      springSegment({ type: "spring", stiffness: 170, damping: 10 }, UP).at(100).value,
    );

    const tween = resolvePolicy(undefined, "opacity");
    expect(tween.kind).toBe("tween");
    expect(tween.build(UP).durationMs).toBe(300);
    expect(tween.build(UP).at(300).value).toBe(UP.to);

    const instant = resolvePolicy({ type: "instant" });
    expect(instant.kind).toBe("instant");
    expect(instant.build(UP).at(0)).toEqual({ value: UP.to, velocity: 0 });
  });

  it("resolves every kind it lists", () => {
    expect(POLICY_KINDS).toEqual(["spring", "tween", "keyframes", "inertia", "instant"]);
    const policies: readonly Policy[] = [
      { type: "spring" },
      { type: "tween" },
      { type: "keyframes", values: [0, 1] },
      { type: "inertia", timeConstant: 400 },
      { type: "instant" },
    ];
    expect(policies.map((policy) => resolvePolicy(policy).kind)).toEqual(POLICY_KINDS);
  });


  it("folds a policy's own delay and repeat into the segment it builds", () => {
    const resolved = resolvePolicy({
      type: "tween",
      durationMs: 100,
      delayMs: 30,
      repeat: 1,
      repeatType: "reverse",
      repeatDelayMs: 10,
    });
    const segment = resolved.build(UP);
    expect(segment.durationMs).toBe(240);
    expect(segment.at(0).value).toBe(UP.from);
    expect(segment.at(240).value).toBe(UP.from);
  });

  it("treats repeat zero as no repeat and still applies the delay", () => {
    const resolved = resolvePolicy({ type: "tween", durationMs: 100, delayMs: 20, repeat: 0 });
    const segment = resolved.build(UP);
    expect(segment.durationMs).toBe(120);
    expect(segment.at(10).value).toBe(UP.from);
    expect(segment.at(120).value).toBe(UP.to);
  });

  it("wraps an already-resolved policy in stage timing without resolving it again", () => {
    const base = resolvePolicy({ type: "instant" });
    expect(resolvePolicy(base, undefined, {})).toBe(base);
    const timed = resolvePolicy(base, undefined, { delayMs: () => 10, repeatType: "reverse" });
    expect(timed).not.toBe(base);
    expect(timed.kind).toBe("instant");
    expect(timed.build(UP).durationMs).toBe(10);
  });

  it("refuses a policy-shaped object that cannot build", () => {
    // A `build` key that is not a function is broken input, and it must fail where
    // the mistake is, not two frames later.
    expect(() => resolvePolicy({ build: true } as unknown as ResolvedPolicy)).toThrow(TypeError);
    expect(() => resolvePolicy({ type: "wipe" } as unknown as Policy)).toThrow(TypeError);
  });
});

describe("resolvePolicy builds", () => {
  it("builds an inertia segment that travels on its release velocity", () => {
    const inertia = resolvePolicy({ type: "inertia", timeConstant: 400 }, "other");
    expect(inertia.kind).toBe("inertia");
    const segment = inertia.build({ from: 0, to: 0, velocity: 100 });
    expect(segment.durationMs).toBeGreaterThan(0);
    expect(segment.at(100).value).toBeGreaterThan(0);
  });

  it("builds a keyframes segment from the list it was resolved with", () => {
    const keyframes = resolvePolicy({ type: "keyframes", values: [0, 10, 5], durationMs: 300 }, "opacity");
    expect(keyframes.kind).toBe("keyframes");
    expect(keyframes.build(UP).at(75).value).toBe(5);
  });
});
