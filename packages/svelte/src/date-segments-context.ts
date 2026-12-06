// The context a segmented `DateInput` hands its `DateInputSegment`s: whether
// the field is disabled, where each segment's input registers for focus moves,
// and the keydown handler that runs the segment reducer.
//
// Internal: not exported from any public subpath.

import type { DateSegment } from "@bevelo/core";
import { createContextScope } from "./headless.svelte.js";

export interface DateSegmentsContext {
  readonly disabled: () => boolean;
  readonly register: (type: string, node: HTMLInputElement | null) => void;
  readonly keydown: (segment: DateSegment, event: KeyboardEvent) => void;
}

export const [setDateSegmentsContext, getDateSegmentsContext] =
  createContextScope<DateSegmentsContext>("date-input-segments");
