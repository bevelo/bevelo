// Public pure surface of @bevelo/ink.
// @experimental — may change in any minor release.

export type {
  InkBrushDefinition,
  InkBrushId,
  InkCurveInput,
  InkCurveMath,
  InkCurvePoint,
  InkDynamics,
  InkInputPoint,
  InkInputType,
  InkLineEndInstance,
  InkLineEndKind,
  InkPaintPlan,
  InkPolygon,
  InkRendering,
  InkResponseCurve,
  InkSample,
  InkSmoothing,
  InkStamp,
  InkStroke,
  InkTextureRendering,
  InkTextureSet,
  InkTextureSpec,
  InkTextureTile,
  InkVectorRendering,
} from "./types";

export { INK_BRUSH_IDS, INK_BRUSHES, inkBrush } from "./brushes";
export { angleDelta, clampOr, createRandom, evaluateControlCurve, evaluateResponse, fractalNoise, hash32, lerp, normalize01, normalizeAngle, valueNoise } from "./math";
export { synthesizeInkSamples } from "./synthesize";
export { vectorInkOutline } from "./outline";
export { planInkPoints, planInkStroke, sampleInkAtDistance, textureInkStamps } from "./layout";
export { lineEndPolygons } from "./line-ends";
export { generateInkTextures } from "./texture";
