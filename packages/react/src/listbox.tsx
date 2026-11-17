/**
 * @stable
 */
import { listbox } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` is the canonical schema name; the kit's older `onValueChange` still works as an alias.
 *
 * The schema names the event once (@ui-kit/core's ./event-names) and core folds
 * the alias onto it, so the wrapper needs no event map: a host writes either
 * name and gets one call per gesture.
 */
export const Listbox = createReactComponent(listbox);

/** Props for `Listbox`, including the alias prop. */
export type ListboxProps = PropsOfComponent<typeof Listbox>;

export {
  ListboxIcon,
  ListboxIndicator,
} from "./listbox-parts";
export type { ListboxRootProps } from "./listbox-parts";
