import { checkbox } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` is the React idiom; the schema calls the callback `onCheckedChange`.
 * Both names work; when a host passes both, the React name wins.
 */
export const Checkbox = createReactComponent(checkbox, {
  events: { onChange: "onCheckedChange" },
});

/** Props for `Checkbox`, including the `onChange` alias. */
export type CheckboxProps = PropsOfComponent<typeof Checkbox>;
