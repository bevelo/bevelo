import { passwordInput } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` is the React idiom; the schema calls the callback `onValueChange`.
 * Both names work; when a host passes both, the React name wins.
 */
export const PasswordInput = createReactComponent(passwordInput, {
  events: { onChange: "onValueChange" },
});

/** Props for `PasswordInput`, including the `onChange` alias. */
export type PasswordInputProps = PropsOfComponent<typeof PasswordInput>;
