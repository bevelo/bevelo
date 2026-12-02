// Public surface of @bevelo/motion.
//
// Layering, top to bottom: clock (time as an input) -> easing/spring/keyframes
// (pure motion maths) -> animate (the loop) -> orchestration (many motions in
// time) -> presence (mount/unmount state) -> layout (FLIP over a real element's
// rect), then the engine below. Helpers and tuning constants that only these
// modules need stay unexported.
//
// Stability: the pure curves (easing, spring, keyframes) are @stable and follow
// semver. Everything else, the loop, orchestration, presence, layout, timeline,
// the segment engine and the live layer (stages, scenes, SVG, drag motion), is
// @experimental and may change in any minor release.

export {
  createManualScheduler,
  createScheduler,
  type ManualScheduler,
  type Scheduler,
} from "./clock";

export {
  cubicBezier,
  easeEmphasis,
  easeEnter,
  easeExit,
  easeIn,
  easeInOut,
  easeInOutCubic,
  easeMove,
  easeOut,
  easeOutBack,
  easeOutCubic,
  easeOutExpo,
  easeOutQuint,
  easePop,
  easeSpringSettle,
  linear,
  linearEasing,
  type Easing,
} from "./easing";

export {
  DEFAULT_SPRING,
  solveSpring,
  springEasing,
  springFromDuration,
  type SpringConfig,
  type SpringSolution,
} from "./spring";

export {
  framesFromEasing,
  framesFromSpring,
  sampleFrames,
  type Keyframe,
} from "./keyframes";

export {
  animate,
  type AnimateOptions,
  type Animation,
  type Driver,
  type EasingAnimateOptions,
  type SpringAnimateOptions,
} from "./animate";

export {
  parallel,
  sequence,
  stagger,
  tween,
  type OrchestrationOptions,
  type ParallelOptions,
  type SequenceOptions,
  type StaggerFrom,
  type StaggerOptions,
  type Step,
  type TweenOptions,
} from "./orchestration";

// Presence: a four-state pure step, a single element and a keyed group on top of it, and
// two runners (CSS animations, or a spring value). Spring value and flip run on the
// runtime frame loop and import none of the stage, scene or animate machinery.
export {
  createPresence,
  createPresenceGroup,
  cssRunner,
  presenceGroupStep,
  presenceStep,
  type Presence,
  type PresenceEntry,
  type PresenceEvent,
  type PresenceGroup,
  type PresenceGroupEntry,
  type PresenceGroupEvent,
  type PresenceGroupOptions,
  type PresenceGroupState,
  type PresenceMode,
  type PresenceOptions,
  type PresenceRunner,
  type PresenceSnapshot,
  type PresenceState,
} from "./live/presence";
export {
  createSpringValue,
  springRunner,
  type SpringRunnerOptions,
  type SpringValue,
  type SpringValueOptions,
} from "./live/spring-value";
export { flip, type FlipOptions, type FlipRun } from "./live/flip";

export {
  applyTransform,
  flipTransform,
  layoutAnimation,
  measure,
  type LayoutElement,
  type LayoutOptions,
  type LayoutRect,
  type LayoutSnapshot,
  type LayoutTransform,
} from "./layout";

export {
  createTimeline,
  type Timeline,
  type TimelineOptions,
} from "./timeline";

// The engine, in three parts: what a segment is (pure maths), what a policy resolves to
// (the defaults), and the live stage that binds tracks to an element.
//
// The maths is pure — no DOM, no clock — so a segment can be asserted at a time in a
// node test; the live half is the only place that touches an element, and it is the only
// thing in the package that assigns `style`.
export {
  inertiaSegment,
  instantSegment,
  keyframesSegment,
  resolveEase,
  springSegment,
  tweenSegment,
} from "./pure/segment";
export { POLICY_KINDS, defaultPolicy, resolvePolicy } from "./pure/policy";
export { delaySegment, repeatSegment } from "./pure/decorators";
export type { RepeatOptions, RepeatType } from "./pure/decorators";
export { mixValue, parseValue } from "./pure/values";
export type {
  Ease,
  EaseName,
  Evaluated,
  InertiaPolicy,
  InstantPolicy,
  KeyframesPolicy,
  ParsedValue,
  Policy,
  PolicyKind,
  PropertyRole,
  ResolvedPolicy,
  Segment,
  SegmentFactory,
  SegmentInput,
  SpringPolicy,
  TweenPolicy,
  TimingOverrides,
} from "./pure/types";
export { composeOrigin, composeTransform, createStage, createStyleWriter, createTrack, createValueTrack, formatChannelValue, formatCssValue, isOriginChannel, isTransformChannel, processFrameLoop, formatDOMValue, readDOMValue } from "./live";
export type { DerivedTrack, LaunchInput, Stage, StageIntent, StageOptions, StyleWriter, Track, TrackSpec } from "./live/types";
export type { ValueKeyframesPolicy, ValueLaunchInput, ValueTrack, ValueTrackSpec } from "./live/bundle";

// A group is the schedule over child stages: one play, ordered releases, and time as
// frames rather than timers. It is not a second animation system — every child keeps its
// own stage, tracks and policy, and the group only gates when their targets may change.
export { createGroup } from "./live/group";
export type {
  Group,
  GroupDirection,
  GroupOptions,
  GroupPlayOptions,
  GroupTarget,
  GroupWhen,
} from "./live/group";
// Gesture state: hover, press and focus as *state*, not as values. A host's intent function
// reads `gestures.hovered ? raised : rest`, so a `whileHover`/`whileTap` prop family has
// nothing left to say here — it would be a second way to describe an intent that already
// exists. Event -> state only: no frame, no clock, because a gesture that needed a frame to
// notice the pointer moved would report the hover after the frame that reacted to it.
export { createGestureState } from "./live/gesture";
export type { GestureEvent, GesturePoint, GestureSnapshot, GestureState, GestureStateOptions, PanGestureInfo } from "./live/gesture";
export { createPinchGesture } from "./live/pinch";
export type { PinchGesture, PinchGestureOptions, PinchPoint, PinchSnapshot } from "./live/pinch";


// Layout, acceleration, scroll and SVG.
export { createScene } from "./live/scene";
export type { Scene, SceneCancelOptions, SceneMode, SceneOptions, SceneRegisterOptions } from "./live/scene";
export { createWaapiDriver, segmentCssEasing } from "./live/waapi";
export type { WaapiAnimation, WaapiAnimate, WaapiDriver, WaapiDriverOptions, WaapiRun, WaapiRunOptions } from "./live/waapi";
export { createInView, createScrollSource } from "./live/scroll";
export type { InView, InViewOptions, ScrollAxis, ScrollSource, ScrollSourceOptions, ScrollState } from "./live/scroll";
export { SVG_ATTRIBUTE_NAMES, composePathDash, composeSvgTransform, createSvgStage, createSvgWriter, isSvgAttribute } from "./live/svg";
export type { PathDash, SvgPathMetrics, SvgStage, SvgStageOptions, SvgWriterOptions } from "./live/svg";
export { animateView } from "./live/view";
export type {
  ViewKeyframes,
  ViewKeyframesOptions,
  ViewRole,
  ViewTransition,
  ViewTransitionOptions,
  ViewTransitionTarget,
} from "./live/view";
export { morphPath } from "./pure/path";
export type { PathMorph } from "./pure/path";

// A dragged card's motion: lift, a swing with the pointer's speed, and a throw into
// its slot. It takes pointer samples and offsets as facts, so any drag owner can drive it.
export { createDragMotion } from "./live/drag-card";
export type {
  DragFeel,
  DragMotion,
  DragMotionAnimator,
  DragMotionAttachOptions,
  DragMotionFrame,
  DragMotionOptions,
} from "./live/drag-card";
