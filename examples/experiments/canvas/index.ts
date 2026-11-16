// The canvas experiment group.
//
// One file so far: the camera. It is its own group rather than a Motion member because the
// subject is not the motion engine — it is the canvas foundation's camera and the gesture
// reducer that moves it. A second canvas experiment (hit testing, dirty rects, a picture
// behind the camera) belongs here beside it.

import type { Experiment } from "../types";
import { experiment as camera } from "./canvas-camera";

export const EXPERIMENTS: readonly Experiment[] = [camera];
