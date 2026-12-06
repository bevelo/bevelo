import { createContext } from "react";
import type { TriggerFieldElement } from "./trigger-menu-session";

// The text field a composed host provides to the trigger menu inside it, such as
// the editor of a `TokenInput`. A `TriggerMenuInput` or the `editor` prop takes
// precedence over it. Internal: the composed hosts publish it, the trigger menu reads it.
export const TriggerFieldContext = createContext<TriggerFieldElement | null>(null);
