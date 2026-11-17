/**
 * @stable
 */
import { input } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` is the canonical schema name; the kit's older `onValueChange` still works as an alias.
 *
 * The schema names the event once (@ui-kit/core's ./event-names) and core folds
 * the alias onto it, so the wrapper needs no event map: a host writes either
 * name and gets one call per gesture.
 */
export const Input = createReactComponent(input);

/** Props for `Input`, including the alias prop. */
export type InputProps = PropsOfComponent<typeof Input>;

export { InputRoot, InputInputWrapper } from "./input-parts";
export type { InputRootProps } from "./input-parts";
