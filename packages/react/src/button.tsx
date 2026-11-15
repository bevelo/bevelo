import { button } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onClick` is the React idiom; the schema calls the callback `onPress`.
 * Both names work; when a host passes both, the React name wins.
 *
 * `children` is React content, not a description: the adapter portals it into the
 * button's content slot, so `<Button><Icon name="check" /></Button>` renders a
 * real icon component whose state React owns. A Child[] tree is still accepted and
 * takes the description channel, exactly as before slots existed.
 */
export const Button = createReactComponent(button, {
  events: { onClick: "onPress" },
});

/** Props for `Button`, including the `onClick` alias. */
export type ButtonProps = PropsOfComponent<typeof Button>;
