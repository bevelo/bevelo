import { autocomplete } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` and `onInput` are the React idioms; the schema
 * calls the callbacks `onValueChange` and `onQueryChange`. Both names work:
 * a host writes either, and the React name wins when both are passed.
 */
export const Autocomplete = createReactComponent(autocomplete, {
  events: { onChange: "onValueChange", onInput: "onQueryChange" },
});

/** Props for `Autocomplete`, including the `onChange` and `onInput` aliases. */
export type AutocompleteProps = PropsOfComponent<typeof Autocomplete>;
