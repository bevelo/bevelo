// The experiments that use the framer-motion / dnd-kit shaped surface.
//
// These exist to answer "what does my existing component look like on this engine" — so each
// one is written the way the upstream library's docs write it, as closely as the bridge's
// gaps allow, and the gaps are listed in packages/react/src/compat.tsx rather than hidden here.

import type { Experiment } from "../types";
import { experiment as framerShape } from "./framer-shape";
import { experiment as dndkitShape } from "./dndkit-shape";
import { experiment as motionValues } from "./compat-motion-values";
import { experiment as gesturesDrag } from "./compat-gestures-drag";
import { experiment as presenceEcosystem } from "./compat-presence-ecosystem";
import { experiment as scrollLink } from "./compat-scroll-link";
import { experiment as layoutCorrectors } from "./compat-layout-correctors";
import { experiment as presenceVariants } from "./compat-presence-variants";
import { experiment as imperative } from "./compat-imperative";
import { experiment as svg } from "./compat-svg";
import { experiment as motionCreate } from "./compat-motion-create";
import { experiment as gestureVariants } from "./compat-gesture-variants";
import { experiment as presenceSwap } from "./compat-presence-swap";
import { experiment as layoutModes } from "./compat-layout-modes";
import { experiment as animationOrchestration } from "./compat-animation-orchestration";
import { experiment as animationRipple } from "./compat-animation-ripple";
import { experiment as animationValues } from "./compat-animation-values";
import { experiment as keyframes } from "./compat-keyframes";
import { experiment as notifications } from "./compat-notifications";
import { experiment as svgCheckbox } from "./compat-svg-checkbox";
import { experiment as svgShapes } from "./compat-svg-shapes";
import { experiment as svgDrag } from "./compat-svg-drag";
import { experiment as layoutMeasure } from "./compat-layout-measure";
import { experiment as presenceWhen } from "./compat-presence-when";
import { experiment as layoutScroll } from "./compat-layout-scroll";
import { experiment as useSpring } from "./compat-use-spring";
import { experiment as dragSharedLayout } from "./compat-drag-shared-layout";
import { experiment as dragDirectionLock } from "./compat-drag-direction-lock";
import { EXPERIMENTS as OFFICIAL } from "./official";

export const EXPERIMENTS: readonly Experiment[] = [
  ...OFFICIAL,
  framerShape,
  dndkitShape,
  motionValues,
  gesturesDrag,
  presenceEcosystem,
  scrollLink,
  layoutCorrectors,
  presenceVariants,
  imperative,
  svg,
  motionCreate,
  gestureVariants,
  presenceSwap,
  layoutModes,
  animationOrchestration,
  animationRipple,
  animationValues,
  keyframes,
  notifications,
  svgCheckbox,
  svgShapes,
  svgDrag,
  layoutMeasure,
  presenceWhen,
  layoutScroll,
  useSpring,
  dragSharedLayout,
  dragDirectionLock,
];
