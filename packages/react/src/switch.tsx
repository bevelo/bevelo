/**
 * @stable
 */
import { switchControl } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

// `switch` is a reserved word in core, so the component is exported as switchControl.

/**
 * `onChange` is the canonical schema name; the kit's older `onCheckedChange` still works as an alias.
 *
 * The schema names the event once (@ui-kit/core's ./event-names) and core folds
 * the alias onto it, so the wrapper needs no event map: a host writes either
 * name and gets one call per gesture.
 */
export const Switch = createReactComponent(switchControl);

/** Props for `Switch`, including the alias prop. */
export type SwitchProps = PropsOfComponent<typeof Switch>;

export { SwitchRoot, SwitchThumb } from "./switch-parts";
export type { SwitchRootProps } from "./switch-parts";
