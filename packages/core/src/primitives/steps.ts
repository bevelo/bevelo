// The steps primitive: a sequence, the position derived from it, and the parts.
//
// Older, current and upcoming are derived from the position of `current` in
// `items`, never stored beside it, so a sequence that gains an entry cannot
// disagree with the counts the user reads. The derivation is the view-based
// component's (`stepIndexOf`, `stepStateAt`), imported here so there is one
// implementation.
//
// A step is a button only while the host passes `onSelect`: a step that can be
// skipped to and one that cannot are different promises. The primitive says so
// through the root state's `interactive` and through the step part's attributes
// (`type`/`disabled`/`aria-disabled` appear only in that mode); the wrapper picks
// the tag, because a slot's tag is static and the mode is not.
//
// The indicator's number and the label text are the wrapper's children: a slot
// carries attributes, not content (plan W1-14). Each part is addressed by the
// step's position.

//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.
import { definePrimitive } from "../primitive";
import type { PartAddress } from "../primitive";
import { stepIndexOf, stepStateAt } from "./steps-logic";
import type { StepItem, StepState } from "./steps-logic";

export type PrimitiveStepsOptions = {
  items?: readonly StepItem[];
  /** The id of the step the user is on. */
  current?: string;
  orientation?: "horizontal" | "vertical";
  /** The list's accessible name. */
  label?: string;
  /** Makes every step a button; the host decides whether it may be pressed. */
  onSelect?: (id: string) => void;
};

export type PrimitiveStepsState = {
  items: readonly StepItem[];
  currentIndex: number;
  count: number;
  /** Whether the host can be told a step was pressed. */
  interactive: boolean;
};

const NO_ITEMS: readonly StepItem[] = [];

function itemsOf(options: PrimitiveStepsOptions): readonly StepItem[] {
  return options.items ?? NO_ITEMS;
}

function positionOf(address: PartAddress): number {
  return address.index ?? 0;
}

function itemAt(
  options: PrimitiveStepsOptions,
  address: PartAddress,
): StepItem | undefined {
  return itemsOf(options)[positionOf(address)];
}

function stateAt(
  options: PrimitiveStepsOptions,
  address: PartAddress,
): StepState {
  const index = positionOf(address);
  const currentIndex = stepIndexOf(itemsOf(options), options.current ?? "");
  return stepStateAt(index, currentIndex);
}

export const stepsPrimitive = definePrimitive<PrimitiveStepsOptions, PrimitiveStepsState>({
  name: "steps",
  defaults: {
    items: NO_ITEMS,
    current: "",
    orientation: "horizontal",
    label: "Steps",
  },
  options: {
    items: "value",
    current: "string",
    orientation: "string",
    label: "string",
    onSelect: "callback",
  },
  state: (options) => ({
    items: itemsOf(options),
    currentIndex: stepIndexOf(itemsOf(options), options.current ?? ""),
    count: itemsOf(options).length,
    interactive: options.onSelect !== undefined,
  }),
  sync: (options) => ({
    items: itemsOf(options),
    currentIndex: stepIndexOf(itemsOf(options), options.current ?? ""),
    count: itemsOf(options).length,
    interactive: options.onSelect !== undefined,
  }),
  slots: (_state, options) => {
    const orientation = options.orientation ?? "horizontal";
    const currentIndex = stepIndexOf(itemsOf(options), options.current ?? "");
    return {
      root: {
        tag: "nav",
        state: () => ({
          currentIndex,
          count: itemsOf(options).length,
          interactive: options.onSelect !== undefined,
          orientation,
        }),
        attrs: () => ({
          "data-slot": "steps",
          "data-orientation": orientation,
          "aria-label": (options.label ?? "Steps") === "" ? undefined : options.label,
        }),
      },
      list: {
        tag: "ol",
        attrs: () => ({ "data-slot": "steps-list" }),
      },
      item: {
        tag: "li",
        when: (_current, current, address) => itemAt(current, address) !== undefined,
        state: (_current, current, address) => ({
          item: itemAt(current, address),
          position: positionOf(address),
          state: stateAt(current, address),
        }),
        attrs: () => ({ "data-slot": "steps-item" }),
      },
      step: {
        // A div by default: without `onSelect` a step is not a control. A
        // wrapper or host passes `tag: "button"` in interactive mode.
        tag: "div",
        when: (_current, current, address) => itemAt(current, address) !== undefined,
        state: (_current, current, address) => {
          const item = itemAt(current, address);
          return {
            item,
            position: positionOf(address),
            state: stateAt(current, address),
            currentIndex,
            interactive: current.onSelect !== undefined,
            disabled: item?.disabled === true,
          };
        },
        attrs: (_current, current, address) => {
          const item = itemAt(current, address);
          const stepState = stateAt(current, address);
          const interactiveNow = current.onSelect !== undefined;
          return {
            ...(interactiveNow
              ? {
                  type: "button",
                  "aria-disabled": item?.disabled === true ? "true" : undefined,
                  disabled: item?.disabled === true ? true : undefined,
                }
              : {}),
            "data-slot": "steps-step",
            "data-part": "step",
            "data-state": stepState,
            "data-disabled": item?.disabled === true ? "" : undefined,
            "aria-current": stepState === "current" ? "step" : undefined,
          };
        },
        on: (_current, current, ctx, address) => ({
          click: () => {
            const item = itemAt(current, address);
            if (item === undefined || item.disabled === true) {
              return;
            }
            ctx.emit("onSelect", item.id);
          },
        }),
      },
      indicator: {
        tag: "span",
        when: (_current, current, address) => itemAt(current, address) !== undefined,
        state: (_current, current, address) => ({
          number: positionOf(address) + 1,
          state: stateAt(current, address),
        }),
        attrs: (_current, current, address) => ({
          "data-slot": "steps-indicator",
          "data-part": "indicator",
          // Complete and current are marked on the indicator too, so the
          // stylesheet can paint a check without reading the row's state.
          "data-state": stateAt(current, address),
          "aria-hidden": "true",
        }),
      },
      labels: {
        tag: "span",
        when: (_current, current, address) => itemAt(current, address) !== undefined,
        attrs: () => ({ "data-slot": "steps-labels", "data-part": "labels" }),
      },
      label: {
        tag: "span",
        when: (_current, current, address) => itemAt(current, address) !== undefined,
        state: (_current, current, address) => ({ label: itemAt(current, address)?.label }),
        attrs: () => ({ "data-slot": "steps-label", "data-part": "label" }),
      },
      description: {
        tag: "span",
        when: (_current, current, address) => {
          const item = itemAt(current, address);
          return item?.description !== undefined && item.description !== "";
        },
        state: (_current, current, address) => ({
          description: itemAt(current, address)?.description,
        }),
        attrs: () => ({ "data-slot": "steps-description", "data-part": "description" }),
      },
    };
  },
});
