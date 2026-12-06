import { createContext } from "react";
import type { TriggerFieldElement } from "./trigger-menu-session";

// The text field a composed host provides to the trigger menu inside it, such as
// the editor of a `TokenInput`. A `TriggerMenuInput` or the `editor` prop takes
// precedence over it. Internal: the composed hosts publish it, the trigger menu reads it.
export const TriggerFieldContext = createContext<TriggerFieldElement | null>(null);

/** A token a trigger menu's choice becomes, when its host takes tokens. */
export interface TriggerChosenToken {
  readonly type: string | undefined;
  readonly value: string;
  readonly label: string;
}

/** Inserts a chosen token at the caret. `resolve` settles a pending choice. */
export type TriggerTokenSink = (
  token: TriggerChosenToken,
  options: { readonly resolve?: Promise<unknown> | undefined },
) => void;

// The token sink a composed host such as `TokenInput` publishes. A trigger menu
// inside it inserts its choices as tokens instead of text.
export const TriggerTokenContext = createContext<TriggerTokenSink | null>(null);
