import { combobox } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` and `onInput` are the React idioms; the schema
 * calls the callbacks `onValueChange` and `onInputChange`. Both names work:
 * a host writes either, and the React name wins when both are passed.
 */
export const Combobox = createReactComponent(combobox, {
  events: { onChange: "onValueChange", onInput: "onInputChange" },
});

/** Props for `Combobox`, including the `onChange` and `onInput` aliases. */
export type ComboboxProps = PropsOfComponent<typeof Combobox>;
