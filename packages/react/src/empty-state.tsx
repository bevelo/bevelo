// An empty state: the thing shown where content would be, and nothing arrived.
//
// `children` is React content, portalled into the state's content slot below the
// copy. `icon` and `action` are named slots: the core layout renders the icon and
// the action row and records both, so `action={<Button>Create</Button>}` mounts a
// kit button there, and a description list or a string still converts. The
// component emits no events: an empty state reports nothing, and the moment worth
// announcing is the host's own announcement region.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { emptyState } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const EmptyState = createReactComponent(emptyState, {
  channels: true,
  slots: ["icon", "action"],
});

/** Props for `EmptyState`. */
export type EmptyStateProps = PropsOfComponent<typeof EmptyState>;

export { EmptyStateRoot, EmptyStateIcon, EmptyStateTitle, EmptyStateDescription, EmptyStateAction, EmptyStateEmpty } from "./empty-state-parts";
export type { EmptyStateRootProps } from "./empty-state-parts";
