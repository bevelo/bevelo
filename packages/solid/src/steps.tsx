// Steps: where the user is in a sequence.
//
// The sequence is data; older/current/upcoming are derived from the position of
// `current` in `items`, never stored beside it. A step is a button only while
// `onSelect` is passed, and the primitive reports that mode; this wrapper picks
// the tag and places the number, the label and the description.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { For } from "solid-js";
import type { JSX } from "solid-js";
import { stepsPrimitive } from "@bevelo/core";
import type { PrimitiveOptions, StepItem } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { hostProps } from "./headless-props";

const STEPS_OWNED = ["items", "current", "orientation", "label", "onSelect"] as const;

/** The props `Steps` takes. */
export interface StepsProps {
  items?: readonly StepItem[];
  /** The id of the step the user is on. */
  current?: string;
  orientation?: "horizontal" | "vertical";
  /** The list's accessible name. */
  label?: string;
  /** Makes every step a button; the host decides whether it may be pressed. */
  onSelect?: (id: string) => void;
  class?: string;
  style?: string | JSX.CSSProperties;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}

type PartHandle = HeadlessHandle<PrimitiveOptions, unknown, unknown>;
const NO_ITEMS: readonly StepItem[] = [];

/** One step, created per `<For>` item so its parts share that step's address. */
function stepsRow(
  handle: PartHandle,
  item: StepItem,
  index: number,
  interactive: () => boolean,
): JSX.Element {
  const indicator = usePart(
    handle,
    "indicator",
    () => ({
      get children() {
        return String(index + 1);
      },
    }),
    undefined,
    { index },
  );
  const label = usePart(handle, "label", () => ({ children: item.label }), undefined, { index });
  const description = usePart(
    handle,
    "description",
    () => ({ children: item.description }),
    undefined,
    { index },
  );
  const labels = usePart(
    handle,
    "labels",
    () => ({ children: [label, description] }),
    undefined,
    { index },
  );
  const step = usePart(
    handle,
    "step",
    () => ({ children: [indicator, labels] }),
    undefined,
    {
      index,
      // Read on each tag lookup, so a host that starts passing onSelect turns the
      // rows into buttons without the wrapper re-creating them.
      get tag() {
        return interactive() ? "button" : "div";
      },
    },
  );
  return usePart(handle, "item", () => ({ children: step }), undefined, { index });
}

/**
 * A sequence as an ordered list: an `<ol>` of `<li>`s, each holding a button when
 * the host can be told a step was pressed and a plain element otherwise.
 */
export function Steps(props: StepsProps): JSX.Element {
  const handle = usePrimitive(stepsPrimitive, () => ({
    ...(props.items === undefined ? {} : { items: props.items }),
    ...(props.current === undefined ? {} : { current: props.current }),
    ...(props.orientation === undefined ? {} : { orientation: props.orientation }),
    ...(props.label === undefined ? {} : { label: props.label }),
    ...(props.onSelect === undefined ? {} : { onSelect: props.onSelect }),
  }));
  const items = (): readonly StepItem[] => props.items ?? NO_ITEMS;
  const interactive = (): boolean => props.onSelect !== undefined;
  const trail = (
    <For each={items()}>
      {(item, index) => stepsRow(handle as unknown as PartHandle, item, index(), interactive)}
    </For>
  );
  const list = usePart(handle as never, "list", () => ({ children: trail }));
  return usePart(handle as never, "root", () => ({
    ...hostProps(props as unknown as Record<string, unknown>, STEPS_OWNED),
    children: list,
  }));
}

export {
  StepsDescriptionPart,
  StepsIndicatorPart,
  StepsLabelPart,
  StepsLabelsPart,
  StepsStepPart,
} from "./steps-parts";
