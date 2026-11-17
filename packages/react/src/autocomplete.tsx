/**
 * @stable
 */
import { autocomplete } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` and `onInput` are the canonical schema names; the kit's older `onValueChange` and `onQueryChange` still work as aliases.
 *
 * The schema names the event once (@ui-kit/core's ./event-names) and core folds
 * the alias onto it, so the wrapper needs no event map: a host writes either
 * name and gets one call per gesture.
 */
export const Autocomplete = createReactComponent(autocomplete);

/** Props for `Autocomplete`, including the alias prop. */
export type AutocompleteProps = PropsOfComponent<typeof Autocomplete>;

export {
} from "./autocomplete-parts";
