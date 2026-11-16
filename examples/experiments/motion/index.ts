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

export const EXPERIMENTS: readonly Experiment[] = [
  presence,
  stagger,
  layoutMorph,
  layoutReorder,
  gesture,
  dragBounds,
  scroll,
  svgPath,
  springLab,
];
