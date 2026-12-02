import { describe, expect, it } from "vite-plus/test";
import * as motion from "../src/index";

// Guards the package contract: everything the package documents is reachable from
// the entry point, and nothing else leaks alongside it. A module can be fully
// tested by importing it directly and still be missing from the public surface,
// which is the failure this file exists for.

const surface = motion as unknown as Record<string, unknown>;

const functions = [
  "animate",
  "animateView",
  "applyTransform",
  "composeOrigin",
  "composePathDash",
  "composeSvgTransform",
  "composeTransform",
  "createDragMotion",
  "createGestureState",
  "createGroup",
  "createInView",
  "createManualScheduler",
  "createPinchGesture",
  "createPresence",
  "createPresenceGroup",
  "createScene",
  "createScheduler",
  "createScrollSource",
  "createSpringValue",
  "createStage",
  "createStyleWriter",
  "createSvgStage",
  "createSvgWriter",
  "createTimeline",
  "createTrack",
  "createValueTrack",
  "createWaapiDriver",
  "cssRunner",
  "cubicBezier",
  "defaultPolicy",
  "delaySegment",
  "easeEmphasis",
  "easeEnter",
  "easeExit",
  "easeIn",
  "easeInOut",
  "easeInOutCubic",
  "easeMove",
  "easeOut",
  "easeOutBack",
  "easeOutCubic",
  "easeOutExpo",
  "easeOutQuint",
  "easePop",
  "easeSpringSettle",
  "flip",
  "flipTransform",
  "formatChannelValue",
  "formatCssValue",
  "formatDOMValue",
  "framesFromEasing",
  "framesFromSpring",
  "inertiaSegment",
  "instantSegment",
  "isOriginChannel",
  "isSvgAttribute",
  "isTransformChannel",
  "keyframesSegment",
  "layoutAnimation",
  "linear",
  "linearEasing",
  "measure",
  "mixValue",
  "morphPath",
  "parallel",
  "parseValue",
  "presenceGroupStep",
  "presenceStep",
  "processFrameLoop",
  "readDOMValue",
  "repeatSegment",
  "resolveEase",
  "resolvePolicy",
  "sampleFrames",
  "segmentCssEasing",
  "sequence",
  "solveSpring",
  "springEasing",
  "springFromDuration",
  "springRunner",
  "springSegment",
  "stagger",
  "tween",
  "tweenSegment",
] as const;

/** Exports that are data, not functions, and still part of the pinned surface. */
const data = ["DEFAULT_SPRING", "POLICY_KINDS", "SVG_ATTRIBUTE_NAMES"] as const;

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

  it.each(data)("exports %s as data", (name) => {
    expect(surface[name]).toBeDefined();
  });

  it("exports nothing else", () => {
    const expected = new Set<string>([...functions, ...data]);
    for (const key of Object.keys(surface)) {
      expect(expected.has(key)).toBe(true);
    }
    expect(Object.keys(surface).length).toBe(expected.size);
  });
});
