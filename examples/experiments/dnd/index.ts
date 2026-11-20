// The drag-and-drop experiments, in reading order.
//
// The canonical list is first on purpose: it is the smallest file that shows the whole
// pipeline (registry -> controller -> plan -> every row's own stage), and the eight after it
// each add one thing on top of that shape.

import type { Experiment } from "../types";
import { experiment as sortableList } from "./dnd-sortable-list";
import { experiment as sortableGrid } from "./dnd-sortable-grid";
import { experiment as handle } from "./dnd-handle";
import { experiment as kanban } from "./dnd-kanban";
import { experiment as crossList } from "./dnd-cross-list";
import { experiment as animatedKanban } from "./dnd-animated-kanban";
import { experiment as overlay } from "./dnd-overlay";
import { experiment as multiSelect } from "./dnd-multi-select";
import { experiment as keyboard } from "./dnd-keyboard";
import { experiment as modifiers } from "./dnd-modifiers";
import { experiment as autoscroll } from "./dnd-autoscroll";

export const EXPERIMENTS: readonly Experiment[] = [
  sortableList,
  autoscroll,
  sortableGrid,
  handle,
  kanban,
  crossList,
  animatedKanban,
  overlay,
  multiSelect,
  keyboard,
  modifiers,
];
