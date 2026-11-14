import { switchControl } from "@ui-kit/core";
import { createReactComponent } from "./component";


// `switch` is a reserved word in core, so the component is exported as switchControl.
export const Switch = createReactComponent(switchControl);
