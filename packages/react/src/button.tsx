import { button } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onClick` is the React idiom; the schema calls the callback `onPress`.
 * Both names work; when a host passes both, the React name wins.
 */
export const Button = createReactComponent(button, {
  events: { onClick: "onPress" },
});

/** Props for `Button`, including the `onClick` alias. */
export type ButtonProps = PropsOfComponent<typeof Button>;
