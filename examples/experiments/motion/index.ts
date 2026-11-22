// The motion experiments, in reading order.
//
// Each file exports `experiment` (its metadata plus its component), so this list is the
// only place that knows the order — and adding one is an import and a line.

import type { Experiment } from "../types";
import { experiment as presence } from "./motion-presence";
import { experiment as stagger } from "./motion-stagger";
import { experiment as layoutMorph } from "./motion-layout-morph";
import { experiment as layoutReorder } from "./motion-layout-reorder";
import { experiment as gesture } from "./motion-gesture";
import { experiment as dragBounds } from "./motion-drag-bounds";
import { experiment as scroll } from "./motion-scroll";
import { experiment as svgPath } from "./motion-svg-path";
import { experiment as springLab } from "./motion-spring-lab";
import { experiment as inview } from "./motion-inview";
import { experiment as playback } from "./motion-playback";
import { experiment as viewPair } from "./motion-view-pair";
import { experiment as pathMorph } from "./motion-path-morph";
import { experiment as shapeCycle } from "./motion-shape-cycle";
import { experiment as pinch } from "./motion-pinch";
import { experiment as waapi } from "./motion-waapi";

export const EXPERIMENTS: readonly Experiment[] = [
  presence,
  stagger,
  layoutMorph,
  layoutReorder,
  gesture,
  dragBounds,
  scroll,
  inview,
  svgPath,
  springLab,
  playback,
  viewPair,
  pathMorph,
  shapeCycle,
  pinch,
  waapi,
];
