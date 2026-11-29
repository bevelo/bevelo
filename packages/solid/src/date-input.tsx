// The Solid adapter for the date-input primitive.
//
// The primitive owns the date, the raw text, the commit rule, the arrow stepping,
// the derived picker name and every attribute; Solid owns the elements and the
// input node a host ref reaches.
//
// Markup is the view-based component's: `div[data-slot="date-input"][data-part="input"]`
// containing the text input and the disclosure button (`button[data-picker-toggle]`
// with a decorative `▾`). The `▾` is placed here because a slot carries
// attributes and not content.
//
// @stable — follows semver.

import { splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { dateInputPrimitive } from "@ui-kit/core";
import type {
  DateInputPartState,
  PrimitiveDateInputOptions,
} from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessPartRender } from "./headless";

/**
 * A civil date. `@ui-kit/date` is not a Solid dependency, so the wrapper names
 * the shape structurally; a host's `CivilDate` from that package is the same type.
 */
interface CivilDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

export type DateInputProps = {
  value?: CivilDate;
  defaultValue?: CivilDate;
  min?: CivilDate;
  max?: CivilDate;
  disabled?: boolean;
  readOnly?: boolean;
  /** Accessible name of the field. */
  label?: string;
  /** BCP 47 tag whose numeric field order `parseDate` uses. */
  locale?: string;
  /** What arrows step from when there is no value; never the host clock. */
  today?: CivilDate;
  /** Whether the picker button is rendered. */
  pickable?: boolean;
  /** Overrides the picker button's accessible name. */
  pickerLabel?: string;
  onChange?: (date: CivilDate | undefined) => void;
  /** Older name for `onChange`; one call per commit either way. */
  onValueChange?: (date: CivilDate | undefined) => void;
  /** Called with the raw text when a commit cannot be parsed or is out of range. */
  onInvalid?: (text: string) => void;
  /** The picker button's only job: say that a panel was requested. */
  onOpenPicker?: () => void;
  id?: string;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<DateInputPartState>;
  /** The text input (the control a label would name). */
  ref?: unknown;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const OPTION_KEYS = [
  "value",
  "defaultValue",
  "min",
  "max",
  "disabled",
  "readOnly",
  "label",
  "locale",
  "today",
  "pickable",
  "pickerLabel",
  "onChange",
  "onValueChange",
  "onInvalid",
  "onOpenPicker",
  "id",
  "render",
  "ref",
] as const;

export function DateInput(props: DateInputProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  // A function, not an object: the adapter reads it inside its update effect, so
  // every prop read here is tracked and a changed option reaches the primitive.
  const options = (): Partial<PrimitiveDateInputOptions> => ({
    ...(local.value === undefined ? {} : { value: local.value }),
    ...(local.defaultValue === undefined ? {} : { defaultValue: local.defaultValue }),
    ...(local.min === undefined ? {} : { min: local.min }),
    ...(local.max === undefined ? {} : { max: local.max }),
    ...(local.today === undefined ? {} : { today: local.today }),
    disabled: local.disabled === true,
    readOnly: local.readOnly === true,
    label: local.label ?? "Date",
    locale: local.locale ?? "en-US",
    pickable: local.pickable !== false,
    pickerLabel: local.pickerLabel ?? "",
    // Both names go in; the kernel folds the alias and calls it once.
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.onValueChange === undefined ? {} : { onValueChange: local.onValueChange }),
    ...(local.onInvalid === undefined ? {} : { onInvalid: local.onInvalid }),
    ...(local.onOpenPicker === undefined ? {} : { onOpenPicker: local.onOpenPicker }),
  });

  const handle = usePrimitive(dateInputPrimitive, options);

  // The `▾` is component-owned content, so it is placed here: the kernel has no
  // content slot (plan W1-14).
  const icon = usePart(handle, "picker-icon", () => ({ children: "\u25be" }));
  const picker = usePart(handle, "picker", () => ({ children: icon }));

  const hostRef = local.ref as
    | ((node: HTMLInputElement | null) => void)
    | { current: HTMLInputElement | null }
    | null
    | undefined;
  const input = usePart(handle, "input", () => ({
    id: local.id,
    ref: (node: HTMLInputElement | null) => {
      if (typeof hostRef === "function") {
        hostRef(node);
      } else if (hostRef !== null && hostRef !== undefined && typeof hostRef === "object") {
        hostRef.current = node;
      }
    },
  }));

  return usePart<DateInputPartState>(
    handle,
    "root",
    () => ({ ...element, children: [input, picker] }),
    local.render,
  );
}
