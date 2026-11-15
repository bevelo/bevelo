import { otpInput } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` is the React idiom; the schema calls the callback `onValueChange`.
 * Both names work; when a host passes both, the React name wins.
 */
export const OtpInput = createReactComponent(otpInput, {
  events: { onChange: "onValueChange" },
});

/** Props for `OtpInput`, including the `onChange` alias. */
export type OtpInputProps = PropsOfComponent<typeof OtpInput>;
