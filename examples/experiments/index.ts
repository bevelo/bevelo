// Every experiment, in reading order.
//
// The order is the order a reader should work through them: motion first (state → intent →
// travel), then drag and drop (one controller, one plan), then canvas, behaviours, effects and virtual lists.
// The groups are separate files so an example can be added without editing the other
// groups' lists — the thing that turns "add one demo" into a merge conflict.

import type { Experiment, ExperimentGroup } from "./types";
import { EXPERIMENTS as MOTION } from "./motion/index";
import { EXPERIMENTS as DND } from "./dnd/index";
import { EXPERIMENTS as CANVAS } from "./canvas/index";
import { EXPERIMENTS as BEHAVIORS } from "./behaviors/index";
import { EXPERIMENTS as EFFECTS } from "./effects/index";
import { EXPERIMENTS as VIRTUAL } from "./virtual/index";
import { EXPERIMENTS as QUERY } from "./query/index";

/** All of them, in reading order. */
export const EXPERIMENTS: readonly Experiment[] = [...MOTION, ...DND, ...CANVAS, ...BEHAVIORS, ...EFFECTS, ...VIRTUAL, ...QUERY];

/** The groups, with the sentence that says what each half is. */
export const EXPERIMENT_GROUPS: readonly { id: ExperimentGroup; label: string; blurb: string }[] = [
  { id: "motion", label: "Motion", blurb: "State to intent to travel: springs, groups, layout, gestures, scroll, SVG." },
  { id: "dnd", label: "Drag and drop", blurb: "One controller and one plan: lists, grids, handles, boards, overlays, selections." },
  { id: "canvas", label: "Canvas", blurb: "A camera over a board: wheel, pinch, drag and keys reduced to one transform." },
  { id: "behaviors", label: "Behaviours", blurb: "The interaction factories on plain DOM: move, lasso, repeat." },
  { id: "effects", label: "Effects", blurb: "Design-tip demonstrations: materials, media that reads pixels, motion that never touches layout." },
  { id: "virtual", label: "Virtual lists", blurb: "Windowed scrolling contracts: chat anchoring, grids, and the seams hosts compose with." },
  { id: "query", label: "Query", blurb: "Async server-state caching, pagination, optimistic mutations, and observer contracts." },
];

/** One experiment by id, for a page that takes it from the URL. */
export function experimentById(id: string | null): Experiment | undefined {
  if (id === null) return EXPERIMENTS[0];
  return EXPERIMENTS.find((entry) => entry.id === id);
}

export type { Experiment, ExperimentGroup } from "./types";
