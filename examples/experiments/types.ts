// What an experiment is.
//
// The component examples next door are *contract* examples: each one is a ComponentDoc the
// docs site renders and the accessibility gate walks. These are the opposite — they are
// demonstrations of the engine's own primitives, with no component contract to satisfy, so
// they are written the way a host writes an app: state, intent, and the engine.
//
// Rejected alternative: folding them into ./src/components. Those files are generated into
// the registry and rendered by the docs generator, which expects a component's variants and
// an API table; a kanban board has neither, and pretending it does would mean teaching the
// generator about a second shape for no reader's benefit.

import type { ComponentType } from "react";

/** The engine halves, the bridge to the libraries' vocabularies, and the canvas camera. */
export type ExperimentGroup = "motion" | "dnd" | "compat" | "canvas" | "behaviors" | "effects" | "virtual";

/** One demonstration. */
export interface Experiment {
  /** Stable id, also the URL query value. */
  readonly id: string;
  readonly group: ExperimentGroup;
  readonly title: string;
  /** One sentence: what to look at, not what the code does. */
  readonly blurb: string;
  /** What to try with the pointer or the keyboard. */
  readonly tryThis?: readonly string[];
  /** The engine surface this exercises, by public name. */
  readonly uses: readonly string[];
  /** The example. It owns its own state; the page only mounts it. */
  readonly Component: ComponentType;
  /** Official Motion source metadata, when this is an unmodified upstream example. */
  readonly official?: boolean;
  readonly category?: string;
  readonly sourceFile?: string;
  readonly dependency?: string;
}
