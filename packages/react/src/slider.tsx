import { slider } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` is the React idiom; the schema calls the callback `onValueChange`.
 * Both names work; when a host passes both, the React name wins.
 */
export const Slider = createReactComponent(slider, {
  events: { onChange: "onValueChange" },
});

/** Props for `Slider`, including the `onChange` alias. */
export type SliderProps = PropsOfComponent<typeof Slider>;
