/**
 * @stable
 */
import { passwordInput } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` is the canonical schema name; the kit's older `onValueChange` still works as an alias.
 *
 * The schema names the event once (@ui-kit/core's ./event-names) and core folds
 * the alias onto it, so the wrapper needs no event map: a host writes either
 * name and gets one call per gesture.
 */
export const PasswordInput = createReactComponent(passwordInput);

/** Props for `PasswordInput`, including the alias prop. */
export type PasswordInputProps = PropsOfComponent<typeof PasswordInput>;

export {
  PasswordInputCapsLock,
  PasswordInputStrength,
} from "./password-input-parts";
export type { PasswordInputRootProps } from "./password-input-parts";
