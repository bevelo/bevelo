// The canvas experiment group.
//
// Three files: the camera, the board, and the sheet. They share a group rather than living
// under Motion because the subject is not the motion engine — it is the foundation underneath
// a surface, whether that is a camera over a board or a window over a million cells.
//
// The board is the one that exercises the canvas *engine* end to end — a document, a drag, a
// stroke, a camera — while the camera shows the gesture reducer alone and the sheet shows
// two-axis windowing. A fourth (a picture behind the camera, a second replica) would belong
// here beside them.

import type { Experiment } from "../types";
import { experiment as camera } from "./canvas-camera";
import { experiment as grid } from "./grid-sheet";
import { experiment as board } from "./canvas-board";

export const EXPERIMENTS: readonly Experiment[] = [camera, board, grid];
