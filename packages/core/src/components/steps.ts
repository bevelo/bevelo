// Steps: where the user is in a sequence.
//
// Older, current and upcoming are derived from the current step's position, not
// stored beside it, so a sequence that gains an entry cannot disagree with the
// counts the user reads. The rejected alternative was per-item "state" data on the
// host's list: two sources of truth for one fact, and the one the user sees is the
// derived one anyway.
//
// A step is a button only when the host passes onSelect, because a step that can
// be skipped to and one that cannot are different promises. A disabled step is
// never a button. The list is a list with one roving tab stop's worth of
// semantics: aria-current="step" names where the user is.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { defineComponent, prop } from "../component";
import type { Description } from "../render";

/** What a step is, relative to where the user is. */
export type StepState = "complete" | "current" | "upcoming";

export interface StepItem {
  readonly id: string;
  readonly label: string;
  /** A second line; optional. */
  readonly description?: string;
  /** A step the user may see but not skip to yet. */
  readonly disabled?: boolean;
}

/** Where the current step sits, or -1 when the current id is not in the list. */
export function stepIndexOf(items: readonly StepItem[], current: string): number {
  return items.findIndex((item) => item.id === current);
}

/** The state of the step at index, given where the user is. */
export function stepStateAt(index: number, currentIndex: number): StepState {
  if (currentIndex < 0) {
    return "upcoming";
  }
  if (index < currentIndex) {
    return "complete";
  }
  return index === currentIndex ? "current" : "upcoming";
}

export const steps = defineComponent({
  name: "steps",
  props: {
    items: prop.list<StepItem>([]),
    /** The id of the step the user is on. */
    current: prop.text(""),
    orientation: prop.choice(["horizontal", "vertical"] as const, "horizontal"),
    /** The list's accessible name. */
    label: prop.text("Steps"),
    /** Makes every step a button; the host decides whether it may be pressed. */
    onSelect: prop.fn<(id: string) => void>(),
  },
  setup({ props }) {
    return {
      view() {
        const p = props();
        const currentIndex = stepIndexOf(p.items, p.current);
        const interactive = p.onSelect !== undefined;
        const children: Description[] = p.items.map((item, index) => {
          const state = stepStateAt(index, currentIndex);
          const content = [
            {
              tag: "span",
              attrs: {
                "data-slot": "steps-indicator",
                "data-part": "indicator",
                // Complete and current are marked on the indicator, so the
                // stylesheet can paint a check without reading the row's state.
                "data-state": state,
                "aria-hidden": "true",
              },
              children: [String(index + 1)],
            },
            {
              tag: "span",
              attrs: { "data-slot": "steps-labels", "data-part": "labels" },
              children: [
                {
                  tag: "span",
                  attrs: { "data-slot": "steps-label", "data-part": "label" },
                  children: [item.label],
                },
                item.description === undefined || item.description === ""
                  ? null
                  : {
                      tag: "span",
                      attrs: { "data-slot": "steps-description", "data-part": "description" },
                      children: [item.description],
                    },
              ],
            },
          ];
          const shared = {
            "data-slot": "steps-step",
            "data-part": "step",
            "data-state": state,
            "data-disabled": item.disabled === true ? "" : undefined,
            "aria-current": state === "current" ? "step" : undefined,
          };
          if (interactive) {
            return {
              tag: "li",
              key: item.id,
              attrs: { "data-slot": "steps-item" },
              children: [
                {
                  tag: "button",
                  attrs: {
                    type: "button",
                    ...shared,
                    "aria-disabled": item.disabled === true ? "true" : undefined,
                    disabled: item.disabled === true ? true : undefined,
                  },
                  on: {
                    click: () => {
                      if (props.peek().items[index]?.disabled === true) {
                        return;
                      }
                      props.peek().onSelect?.(item.id);
                    },
                  },
                  children: content,
                },
              ],
            };
          }
          return {
            tag: "li",
            key: item.id,
            attrs: { "data-slot": "steps-item" },
            children: [{ tag: "div", attrs: shared, children: content }],
          };
        });

        return {
          tag: "nav",
          attrs: {
            "data-slot": "steps",
            "data-orientation": p.orientation,
            "aria-label": p.label === "" ? undefined : p.label,
          },
          children: [
            { tag: "ol", attrs: { "data-slot": "steps-list" }, children },
          ],
        };
      },
    };
  },
});
