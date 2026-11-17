/**
 * @stable
 */
import { combobox } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` and `onInput` are the canonical schema names; the kit's older `onValueChange` and `onInputChange` still work as aliases.
 *
 * The schema names the event once (@ui-kit/core's ./event-names) and core folds
 * the alias onto it, so the wrapper needs no event map: a host writes either
 * name and gets one call per gesture.
 */
export const Combobox = createReactComponent(combobox);

/** Props for `Combobox`, including the alias prop. */
export type ComboboxProps = PropsOfComponent<typeof Combobox>;
export { ComboboxRoot, ComboboxCreate, ComboboxIcon, ComboboxLabel, ComboboxIndicator, ComboboxStatus, ComboboxTrigger, ComboboxClear } from "./combobox-parts";
export type { ComboboxRootProps } from "./combobox-parts";
