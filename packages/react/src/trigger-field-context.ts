import { createContext } from "react";
import type { TextOffsetRange } from "./trigger-menu-match";
import type { TriggerSessionEditor } from "./trigger-menu-session";

// The editor a composed host provides to the trigger menu inside it, such as
// the editable text of a `TokenInput`. A `TriggerMenuInput` or the `editor` prop
// takes precedence over it. Internal: the composed hosts publish it, the
// trigger menu reads it.
export const TriggerEditorContext = createContext<TriggerSessionEditor | null>(null);

/** A token a trigger menu's choice becomes, when its host takes tokens. */
export interface TriggerChosenToken {
  readonly type: string | undefined;
  readonly value: string;
  readonly label: string;
  /** The trigger character the choice was made under. */
  readonly trigger: string;
}

/** Writes a chosen token over the match's range. `resolve` settles a pending choice. */
export type TriggerTokenSink = (
  token: TriggerChosenToken,
  options: { readonly range: TextOffsetRange; readonly resolve?: Promise<unknown> | undefined },
) => void;

// The token sink a composed host such as `TokenInput` publishes. A trigger menu
// inside it inserts its choices as tokens instead of text.
export const TriggerTokenContext = createContext<TriggerTokenSink | null>(null);
