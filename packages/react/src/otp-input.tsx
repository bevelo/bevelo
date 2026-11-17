/**
 * @stable
 */
import { otpInput } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` is the canonical schema name; the kit's older `onValueChange` still works as an alias.
 *
 * The schema names the event once (@ui-kit/core's ./event-names) and core folds
 * the alias onto it, so the wrapper needs no event map: a host writes either
 * name and gets one call per gesture.
 */
export const OtpInput = createReactComponent(otpInput);

/** Props for `OtpInput`, including the alias prop. */
export type OtpInputProps = PropsOfComponent<typeof OtpInput>;

export {
  OtpInputGroup,
  OtpInputSeparator,
} from "./otp-input-parts";
export type { OtpInputRootProps } from "./otp-input-parts";
