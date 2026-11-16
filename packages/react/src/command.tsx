/**
 * @stable
 */
import { command } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Command = createReactComponent(command);

/** Props for `Command`. */
export type CommandProps = PropsOfComponent<typeof Command>;
