// The live half of the motion engine: DOM, frames, elements. Tested in jsdom.
export type { DerivedTrack, LaunchInput, Stage, StageIntent, StageOptions, StyleWriter, Track, TrackSpec } from "./types";
export { composeOrigin, composeTransform, createStyleWriter, formatChannelValue, formatCssValue, isOriginChannel, isTransformChannel } from "./writer";
export { processFrameLoop, resetProcessFrameLoop } from "./frame";
export { createTrack } from "./track";
export { createValueTrack } from "./bundle";
export { formatDOMValue, readDOMValue } from "./dom-values";
export type { ValueKeyframesPolicy, ValueLaunchInput, ValueTrack, ValueTrackSpec } from "./bundle";
export { createStage } from "./stage";

// The scene, acceleration, scroll and SVG: the four modules that turn the engine from a
// value animator into the thing a component kit needs (layout, a compositor path,
// scroll-linked motion, and drawing).
export { createScene } from "./scene";
export type { Scene, SceneCancelOptions, SceneMode, SceneOptions, SceneRegisterOptions } from "./scene";
export { DEFAULT_STOPS, createWaapiDriver } from "./waapi";
export type { WaapiAnimation, WaapiAnimate, WaapiDriver, WaapiDriverOptions, WaapiRun, WaapiRunOptions } from "./waapi";
export { createInView, createScrollSource } from "./scroll";
export type { InView, InViewOptions, ScrollAxis, ScrollSource, ScrollSourceOptions, ScrollState } from "./scroll";
export { SVG_ATTRIBUTE_NAMES, composePathDash, composeSvgTransform, createSvgStage, createSvgWriter, isSvgAttribute } from "./svg";
export type { PathDash, SvgPathMetrics, SvgStage, SvgStageOptions, SvgWriterOptions } from "./svg";
