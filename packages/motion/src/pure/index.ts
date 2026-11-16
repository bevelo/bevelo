// The pure half of the motion engine: no DOM, no clock, no host. Testable in node.
export type {
  Ease, EaseName, Evaluated, InertiaPolicy, InstantPolicy, KeyframesPolicy, ParsedValue,
  Policy, PolicyKind, PropertyRole, ResolvedPolicy, Segment, SegmentFactory, SegmentInput,
  SpringPolicy, TweenPolicy,
} from "./types";
export { springSegment, tweenSegment, keyframesSegment, inertiaSegment, instantSegment, resolveEase, DEFAULT_TWEEN_MS, DEFAULT_EASE } from "./segment";
export { resolvePolicy, defaultPolicy, POLICY_KINDS } from "./policy";
export { parseValue, mixValue } from "./values";
