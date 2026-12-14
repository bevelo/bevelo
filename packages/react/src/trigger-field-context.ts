import { createContext } from "react";
import type { TriggerSessionEditor, TriggerTokenSink } from "@bevelo/core/trigger-session";

// The editor a composed host provides to the trigger menu inside it, such as
// the editable text of a `TokenInput`. A `TriggerMenuInput` or the `editor` prop
// takes precedence over it. Internal: the composed hosts publish it, the
// trigger menu reads it.
export const TriggerEditorContext = /* @__PURE__ */ createContext<TriggerSessionEditor | null>(null);

// The token sink a composed host such as `TokenInput` publishes. A trigger menu
// inside it inserts its choices as tokens instead of text.
export const TriggerTokenContext = /* @__PURE__ */ createContext<TriggerTokenSink | null>(null);
