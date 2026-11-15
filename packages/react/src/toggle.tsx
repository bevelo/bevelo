import { toggle } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` is the React idiom; the schema calls the callback `onPressedChange`.
 * Both names work; when a host passes both, the React name wins.
 */
export const Toggle = createReactComponent(toggle, {
  events: { onChange: "onPressedChange" },
});

/** Props for `Toggle`, including the `onChange` alias. */
export type ToggleProps = PropsOfComponent<typeof Toggle>;
