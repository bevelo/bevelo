// Built-in brush definitions: dynamics, tiling geometry and procedural texture parameters.
// @experimental — may change in any minor release.

import type { InkBrushDefinition, InkBrushId, InkCurvePoint, InkResponseCurve, InkTextureSpec } from "./types";

function curve(input: InkResponseCurve["input"], controls: readonly InkCurvePoint[], output: readonly [number, number], math?: InkResponseCurve["math"]): InkResponseCurve {
  return math === undefined ? { input, controls, output } : { input, controls, output, math };
}

const EMPTY_DYNAMICS = {
  radius: [],
  opacity: [],
  radius2: [],
  threshold: [],
  aspectRatio: [],
  edgeWidth: [],
} as const;

const NO_SMOOTHING = {
  stylus: 0,
  touch: 0,
  velocity: 0,
  direction: 0,
  radius: 0,
} as const;

function texture(overrides: Partial<InkTextureSpec>): InkTextureSpec {
  return {
    tileRatio: 7,
    smallTileRatio: 5,
    smallWidthThreshold: 5,
    variants: 3,
    smallVariants: 3,
    fixedTileWidth: false,
    grain: 0.5,
    fiber: 0.3,
    edgeNoise: 0.25,
    edgeFade: 0.25,
    density: 0.7,
    randomRotation: false,
    initialRandomOffset: true,
    maskMovement: 1,
    maskScale: 0,
    maskDepth: 1,
    blendMode: "sourceOver",
    particleBlendMode: "add",
    ...overrides,
  };
}

function vectorBrush(
  id: InkBrushId,
  label: string,
  cap: "butt" | "round" | "square",
  overrides: Partial<Extract<InkBrushDefinition["rendering"], { readonly kind: "vector" }>> = {},
): InkBrushDefinition {
  return {
    id,
    label,
    defaultWidth: 4,
    minWidth: 0.5,
    maxWidth: 96,
    rendering: {
      kind: "vector",
      cap,
      taperStart: 0,
      taperEnd: 0,
      thinning: 0,
      fixedWidth: true,
      ...overrides,
    },
    dynamics: EMPTY_DYNAMICS,
    smoothing: NO_SMOOTHING,
    supportsCombiningStrokes: true,
  };
}

function textureBrush(
  id: InkBrushId,
  label: string,
  defaultWidth: number,
  textureSpec: Partial<InkTextureSpec>,
  dynamics: Partial<InkBrushDefinition["dynamics"]> = {},
  smoothing: Partial<InkBrushDefinition["smoothing"]> = {},
): InkBrushDefinition {
  return {
    id,
    label,
    defaultWidth,
    minWidth: 0.5,
    maxWidth: 160,
    rendering: {
      kind: "texture",
      texture: texture(textureSpec),
      cap: "round",
    },
    dynamics: { ...EMPTY_DYNAMICS, ...dynamics },
    smoothing: { ...NO_SMOOTHING, ...smoothing },
    supportsCombiningStrokes: false,
  };
}

const forceRamp = [
  { x: 0, y: 0 },
  { x: 0.25, y: 0 },
  { x: 0.75, y: 1 },
  { x: 1, y: 1 },
] as const;

/** Built-in brush definitions, keyed by public brush id. */
export const INK_BRUSHES: Readonly<Record<InkBrushId, InkBrushDefinition>> = {
  basic: vectorBrush("basic", "Basic", "butt"),
  basicRounded: vectorBrush("basicRounded", "Basic rounded", "round"),
  basicSquare: vectorBrush("basicSquare", "Basic square", "square"),
  pen: textureBrush(
    "pen",
    "Pen",
    4,
    {
      grain: 0.22,
      fiber: 0.16,
      edgeNoise: 0.1,
      edgeFade: 0.12,
      density: 0.94,
      tileRatio: 6.8,
      startRatio: 1.2139240506329114,
      endRatio: 1.2075949367088605,
    },
    {
      radius: [
        curve("velocity", [
          { x: 0, y: 1 },
          { x: 0.35, y: 0.92 },
          { x: 1, y: 0.72 },
        ], [0.78, 1.08]),
        curve("force", forceRamp, [0.88, 1.12]),
      ],
      opacity: [curve("force", forceRamp, [0.86, 1])],
    },
    { stylus: 0.08, touch: 0.12, velocity: 0.05 },
  ),
  pencil: textureBrush(
    "pencil",
    "Pencil",
    4,
    {
      grain: 0.78,
      fiber: 0.38,
      edgeNoise: 0.2,
      edgeFade: 0.2,
      density: 0.72,
      tileRatio: 7.2,
      fixedTileWidth: true,
    },
    {
      radius: [
        curve("altitude", [
          { x: 0, y: 1 },
          { x: 0.55, y: 0.35 },
          { x: 1, y: 0 },
        ], [1, 1.9]),
      ],
      opacity: [
        curve("force", [
          { x: 0, y: 0 },
          { x: 0.5, y: 0.65 },
          { x: 1, y: 1 },
        ], [0.08, 0.82]),
        curve("velocity", [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ], [0.82, 0.45]),
      ],
      edgeWidth: [
        curve("altitude", [
          { x: 0, y: 1 },
          { x: 0.6, y: 0.4 },
          { x: 1, y: 0 },
        ], [0, 0.55]),
      ],
    },
    { stylus: 0.02, touch: 0.16, velocity: 0.05 },
  ),
  crayon: textureBrush(
    "crayon",
    "Crayon",
    30,
    {
      grain: 0.96,
      fiber: 0.55,
      edgeNoise: 0.32,
      edgeFade: 0.32,
      density: 0.66,
      tileRatio: 7.1,
      fixedTileWidth: true,
      randomRotation: true,
      maskScale: 250,
    },
    {
      radius: [
        curve("force", forceRamp, [0.8934081196784973, 1.187938332557678]),
        curve("altitude", forceRamp, [0.2987377345561981, 1]),
        curve("direction", [
          { x: 0, y: 0 },
          { x: 0.2459239130434783, y: 0.005434782608695676 },
          { x: 0.2745728600543478, y: 1 },
          { x: 0.5, y: 1 },
          { x: 0.7254271399456522, y: 1 },
          { x: 0.7771739130434783, y: 0 },
          { x: 1, y: 0 },
        ], [0.6157082915306091, 1]),
      ],
      opacity: [curve("force", forceRamp, [0.0988779813051224, 1])],
    },
    { velocity: 0.06, direction: 0.5 },
  ),
  calligraphy: {
    ...vectorBrush("calligraphy", "Calligraphy", "butt", {
      taperStart: 0.8,
      taperEnd: 0.8,
      thinning: 0.7,
      fixedWidth: false,
      nibAngle: Math.PI / 4,
      nibScale: 0.15,
    }),
    defaultWidth: 14,
    maxWidth: 120,
    dynamics: {
      ...EMPTY_DYNAMICS,
      radius: [],
      opacity: [curve("force", forceRamp, [0.72, 1])],
    },
    smoothing: { ...NO_SMOOTHING, stylus: 0.18, touch: 0.2, direction: 0.55 },
    supportsCombiningStrokes: false,
  },
  chalk: textureBrush(
    "chalk",
    "Chalk",
    18,
    {
      grain: 0.88,
      fiber: 0.5,
      edgeNoise: 0.48,
      edgeFade: 0.42,
      density: 0.58,
      tileRatio: 6.7,
      startRatio: 1.6612903225806452,
      endRatio: 1.6612903225806452,
      randomRotation: true,
    },
    {
      radius: [curve("force", forceRamp, [0.76, 1.18])],
      opacity: [curve("force", forceRamp, [0.32, 0.88])],
    },
    { stylus: 0.04, touch: 0.1, velocity: 0.08 },
  ),
  dryBrush: textureBrush(
    "dryBrush",
    "Dry brush",
    16,
    {
      grain: 0.92,
      fiber: 0.96,
      edgeNoise: 0.68,
      edgeFade: 0.45,
      density: 0.36,
      tileRatio: 8.2,
      randomRotation: true,
      maskMovement: 0.35,
    },
    {
      radius: [
        curve("velocity", [
          { x: 0, y: 0 },
          { x: 0.45, y: 0.35 },
          { x: 1, y: 1 },
        ], [1.08, 0.72]),
      ],
      opacity: [
        curve("velocity", [
          { x: 0, y: 1 },
          { x: 0.4, y: 0.7 },
          { x: 1, y: 0.15 },
        ], [0.78, 0.28]),
      ],
    },
    { stylus: 0.06, touch: 0.1, velocity: 0.12, direction: 0.25 },
  ),
  featheredBrush: textureBrush(
    "featheredBrush",
    "Feathered brush",
    22,
    {
      grain: 0.62,
      fiber: 0.9,
      edgeNoise: 0.86,
      edgeFade: 0.68,
      density: 0.48,
      tileRatio: 7.8,
      randomRotation: false,
      maskMovement: 0.6,
    },
    {
      radius: [curve("force", forceRamp, [0.82, 1.14])],
      opacity: [
        curve("force", forceRamp, [0.28, 0.76]),
        curve("velocity", [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ], [0.85, 0.48]),
      ],
    },
    { stylus: 0.08, touch: 0.14, velocity: 0.1 },
  ),
};

/** Resolve a built-in brush by id. */
export function inkBrush(id: InkBrushId): InkBrushDefinition {
  return INK_BRUSHES[id];
}

/** Every built-in brush id in stable display order. */
export const INK_BRUSH_IDS: readonly InkBrushId[] = [
  "basic",
  "basicRounded",
  "basicSquare",
  "pen",
  "pencil",
  "crayon",
  "calligraphy",
  "chalk",
  "dryBrush",
  "featheredBrush",
];
