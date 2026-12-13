// The canvas experiment group.
//
// Seven files in the reading order: the camera, the board, its three specialised boards (connectors,
// text, and the shadow-opacity-export board), the picture board, and the sheet. They share a group rather
// than living under Motion because the subject is not the motion engine — it is the foundation underneath
// a surface, whether that is a camera over a board or a window over a million cells.
//
// The board files share one host, under ./support: the session hook, the element model, the renderer and
// the chrome. Each board file is therefore only what makes it different from the plain board.

import type { Experiment } from "../types";
import { experiment as camera } from "./canvas-camera";
import { experiment as grid } from "./grid-sheet";
import { experiment as board } from "./canvas-board";
import { experiment as connectors } from "./canvas-connectors";
import { experiment as text } from "./canvas-text";
import { experiment as exportBoard } from "./canvas-export";
import { experiment as image } from "./canvas-image";
import { experiment as features } from "./canvas-features";
import { experiment as ink } from "./ink-brushes";

export const EXPERIMENTS: readonly Experiment[] = [camera, board, connectors, text, exportBoard, image, features, ink, grid];
