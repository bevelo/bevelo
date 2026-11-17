/**
 * @stable
 */
import { command } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Command = createReactComponent(command);

/** Props for `Command`. */
export type CommandProps = PropsOfComponent<typeof Command>;
export { CommandRoot, CommandGroupLabel, CommandOption, CommandItemIcon, CommandOptionLabel, CommandOptionShortcut, CommandStatus, CommandEmpty, CommandPanel, CommandInput, CommandList } from "./command-parts";
export type { CommandRootProps } from "./command-parts";
