import { input } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` is the React idiom; the schema calls the callback `onValueChange`.
 * Both names work; when a host passes both, the React name wins.
 */
export const Input = createReactComponent(input, {
  events: { onChange: "onValueChange" },
});

/** Props for `Input`, including the `onChange` alias. */
export type InputProps = PropsOfComponent<typeof Input>;
