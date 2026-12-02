// What a host's `option` slot receives in the list widgets (combobox, select,
// listbox, autocomplete): the option and the flags its row part reports.
//
// Internal: not exported from any public subpath.

import type { ListboxOption } from "@bevelo/core";

/** The `option` slot's props. */
export interface OptionSlotProps {
  readonly option: ListboxOption;
  /** Position among the rendered rows. */
  readonly index: number;
  readonly selected: boolean;
  /** The keyboard's current row. */
  readonly active: boolean;
  readonly disabled: boolean;
}

interface OptionPartState {
  readonly selected?: boolean;
  readonly active?: boolean;
}

/** Slot props for one row, from its option part's state. */
export function optionSlotProps(
  option: ListboxOption,
  index: number,
  state: OptionPartState | undefined,
): OptionSlotProps {
  return {
    option,
    index,
    selected: state?.selected === true,
    active: state?.active === true,
    disabled: option.disabled === true,
  };
}
