import { button } from "@ui-next/core";
import { createReactComponent } from "./component";

/** A button. `onPress` may return a Promise: the button stays pending until it
 * settles, and presses are refused meanwhile. `ref` gives the instance, whose
 * api has `press()`, `pending` and `error`. */
export const Button = createReactComponent(button);
