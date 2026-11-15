import { switchControl } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

// `switch` is a reserved word in core, so the component is exported as switchControl.

/**
 * `onChange` is the React idiom; the schema calls the callback `onCheckedChange`.
 * Both names work; when a host passes both, the React name wins.
 */
export const Switch = createReactComponent(switchControl, {
  events: { onChange: "onCheckedChange" },
});

/** Props for `Switch`, including the `onChange` alias. */
export type SwitchProps = PropsOfComponent<typeof Switch>;
