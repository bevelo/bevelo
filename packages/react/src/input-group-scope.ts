// The slot a text input in an input group publishes its clear action into, so a
// clear button placed beside the input in the same group clears it. Internal to
// the react package: the group and its input share it, the package does not export it.

import { createContext } from "react";

export type InputGroupScope = { clear: () => void } | null;

export const InputGroupScopeContext = createContext<{ current: InputGroupScope } | null>(null);
