import { rating } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` is the React idiom; the schema calls the callback `onValueChange`.
 * Both names work; when a host passes both, the React name wins.
 */
export const Rating = createReactComponent(rating, {
  events: { onChange: "onValueChange" },
});

/** Props for `Rating`, including the `onChange` alias. */
export type RatingProps = PropsOfComponent<typeof Rating>;
