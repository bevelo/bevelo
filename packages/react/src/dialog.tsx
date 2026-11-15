import { dialog } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Dialog = createReactComponent(dialog);

/** Props for `Dialog`. */
export type DialogProps = PropsOfComponent<typeof Dialog>;
