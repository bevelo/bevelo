/**
 * @stable
 */
import { toggle } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` is the canonical schema name; the kit's older `onPressedChange` still works as an alias.
 *
 * The schema names the event once (@ui-kit/core's ./event-names) and core folds
 * the alias onto it, so the wrapper needs no event map: a host writes either
 * name and gets one call per gesture.
 *
 * `icon` is a named slot: the core toggle renders the icon part's element and
 * records it, so `icon={<Icon name="bold" />}` mounts a kit icon there, and a
 * description list or a string still converts.
 */
export const Toggle = createReactComponent(toggle, { slots: ["icon"] });

/** Props for `Toggle`, including the alias prop. */
export type ToggleProps = PropsOfComponent<typeof Toggle>;
export { ToggleRoot, ToggleSurface, ToggleIcon } from "./toggle-parts";
export type { ToggleRootProps } from "./toggle-parts";
