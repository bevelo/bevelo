// An item: one row of a list, with a leading, a content and a trailing region.
//
// `children` is React content, portalled into the row's content slot, which is
// the middle region. `leading` and `trailing` are description lists (write them
// with `toChildren`). The row is presentational - the role belongs to the list
// that owns it - and it emits no events: the control a host puts in the trailing
// region owns the interaction.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { item } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Item = createReactComponent(item, { channels: true });

/** Props for `Item`. */
export type ItemProps = PropsOfComponent<typeof Item>;
