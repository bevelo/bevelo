// The drag-and-drop experiments, in reading order.

import type { Experiment } from "../types";
import { experiment as board } from "./dnd-board";
import { experiment as hooks } from "./dnd-hooks";

export const EXPERIMENTS: readonly Experiment[] = [board, hooks];
