// An empty state: the thing shown where content would be, and nothing arrived.
//
// `children` is React content, portalled into the state's content slot below the
// copy. `icon` and `action` are description lists (write them with
// `toChildren`), and the action is usually a kit button the core renders as a
// child. The component emits no events: an empty state reports nothing, and the
// moment worth announcing is the host's own announcement region.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { emptyState } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const EmptyState = createReactComponent(emptyState, { channels: true });

/** Props for `EmptyState`. */
export type EmptyStateProps = PropsOfComponent<typeof EmptyState>;
