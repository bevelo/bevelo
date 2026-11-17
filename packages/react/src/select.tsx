/**
 * @stable
 */
import { select } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` is the canonical schema name; the kit's older `onValueChange` still works as an alias.
 *
 * The schema names the event once (@ui-kit/core's ./event-names) and core folds
 * the alias onto it, so the wrapper needs no event map: a host writes either
 * name and gets one call per gesture.
 */
export const Select = createReactComponent(select);

/** Props for `Select`, including the alias prop. */
export type SelectProps = PropsOfComponent<typeof Select>;
export { SelectRoot, SelectOption, SelectIcon, SelectLabel, SelectIndicator, SelectAll, SelectInput, SelectStatus, SelectListbox, SelectButton } from "./select-parts";
export type { SelectRootProps } from "./select-parts";
