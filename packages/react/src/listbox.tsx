import { listbox } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` is the React idiom; the schema calls the callback `onValueChange`.
 * Both names work; when a host passes both, the React name wins.
 */
export const Listbox = createReactComponent(listbox, {
  events: { onChange: "onValueChange" },
});

/** Props for `Listbox`, including the `onChange` alias. */
export type ListboxProps = PropsOfComponent<typeof Listbox>;
