import { slider } from "@ui-next/core";
import { createReactComponent } from "./component";

/** A slider. Keyboard, pointer drag, RTL and vertical are the component's own;
 * the adapter only places the element. */
export const Slider = createReactComponent(slider);
