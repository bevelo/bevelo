import { describe, expect, it } from "vite-plus/test";
import * as motion from "../src/index";

// Guards the package contract: everything the spec names is reachable from the
// entry point, and nothing experimental leaks alongside it. A module can be fully
// tested by importing it directly and still be missing from the public surface,
// which is the failure this file exists for.

const surface = motion as unknown as Record<string, unknown>;

const functions = [
  "createScheduler",
  "createManualScheduler",
  "linear",
  "easeIn",
  "easeOut",
  "easeInOut",
  "easeOutCubic",
  "easeInOutCubic",
  "easeOutQuint",
  "easeOutExpo",
  "easeOutBack",
  "cubicBezier",
  "solveSpring",
  "springEasing",
  "sampleFrames",
  "framesFromEasing",
  "framesFromSpring",
  "animate",
  "stagger",
  "sequence",
  "parallel",
  "tween",
  "createPresence",
  "measure",
  "flipTransform",
  "applyTransform",
  "layoutAnimation",
  "createTimeline",
] as const;

describe("public surface", () => {
  it.each(functions)("exports %s as a function", (name) => {
    expect(typeof surface[name]).toBe("function");
  });

  it("exports the default spring as data, not as a hidden implementation detail", () => {
    expect(motion.DEFAULT_SPRING).toEqual({
      stiffness: 170,
      damping: 26,
      mass: 1,
      from: 0,
      to: 1,
      velocity: 0,
    });
  });

  it("exports nothing else", () => {
    const expected = new Set<string>([...functions, "DEFAULT_SPRING"]);
    for (const key of Object.keys(surface)) {
      expect(expected.has(key)).toBe(true);
    }
    expect(Object.keys(surface).length).toBe(expected.size);
  });
});
