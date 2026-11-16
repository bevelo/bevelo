/**
 * @stable
 */
import { button } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onClick` is the canonical schema name; the kit's older `onPress` still works as an alias.
 *
 * The schema names the event once (@ui-kit/core's ./event-names) and core folds
 * the alias onto it, so the wrapper needs no event map: a host writes either
 * name and gets one call per gesture.
 */
export const Button = createReactComponent(button);

/** Props for `Button`, including the alias prop. */
export type ButtonProps = PropsOfComponent<typeof Button>;
