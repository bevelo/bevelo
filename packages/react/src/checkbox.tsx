/**
 * @stable
 */
import { checkbox } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` is the canonical schema name; the kit's older `onCheckedChange` still works as an alias.
 *
 * The schema names the event once (@ui-kit/core's ./event-names) and core folds
 * the alias onto it, so the wrapper needs no event map: a host writes either
 * name and gets one call per gesture.
 */
export const Checkbox = createReactComponent(checkbox);

/** Props for `Checkbox`, including the alias prop. */
export type CheckboxProps = PropsOfComponent<typeof Checkbox>;

export { CheckboxRoot, CheckboxIndicator } from "./checkbox-parts";
export type { CheckboxRootProps } from "./checkbox-parts";
