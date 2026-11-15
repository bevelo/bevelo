import { textarea } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` is the React idiom; the schema calls the callback `onValueChange`.
 * Both names work; when a host passes both, the React name wins.
 */
export const Textarea = createReactComponent(textarea, {
  events: { onChange: "onValueChange" },
});

/** Props for `Textarea`, including the `onChange` alias. */
export type TextareaProps = PropsOfComponent<typeof Textarea>;
