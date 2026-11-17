/**
 * @stable
 */
import { checkboxGroup } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` is the canonical schema name; the kit's older `onValueChange` still works as an alias.
 *
 * The schema names the event once (@ui-kit/core's ./event-names) and core folds
 * the alias onto it, so the wrapper needs no event map: a host writes either
 * name and gets one call per gesture.
 */
export const CheckboxGroup = createReactComponent(checkboxGroup);

/** Props for `CheckboxGroup`, including the alias prop. */
export type CheckboxGroupProps = PropsOfComponent<typeof CheckboxGroup>;
export { CheckboxGroupRoot, CheckboxGroupIndicator, CheckboxGroupCheckbox, CheckboxGroupGroup } from "./checkbox-group-parts";
export type { CheckboxGroupRootProps } from "./checkbox-group-parts";
