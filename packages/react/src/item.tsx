// An item: one row of a list, with a leading, a content and a trailing region.
//
// `children` is React content, portalled into the row's content slot, which is
// the middle region. `leading` and `trailing` are named slots: the core row renders
// both region elements and records them, so a host writes
// `trailing={<Button>Open</Button>}` and React mounts the control in the trailing
// region; a description list or a string still converts. The row is presentational
// - the role belongs to the list that owns it - and it emits no events: the
// control a host puts in the trailing region owns the interaction.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { item } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Item = createReactComponent(item, {
  channels: true,
  slots: ["leading", "trailing"],
});

/** Props for `Item`. */
export type ItemProps = PropsOfComponent<typeof Item>;

export { ItemRoot, ItemLeading, ItemContent, ItemTitle, ItemDescription, ItemTrailing, ItemMeta } from "./item-parts";
export type { ItemRootProps } from "./item-parts";
