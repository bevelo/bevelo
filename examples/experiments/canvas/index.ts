// The canvas experiment group.
//
// Two files: the camera, and the sheet. They share a group rather than living under Motion
// because the subject is not the motion engine — it is the foundation underneath a surface,
// whether that is a camera over a board or a window over a million cells. A third experiment
// (hit testing, dirty rects, a picture behind the camera) belongs here beside them.

import type { Experiment } from "../types";
import { experiment as camera } from "./canvas-camera";
import { experiment as grid } from "./grid-sheet";

export const EXPERIMENTS: readonly Experiment[] = [camera, grid];
