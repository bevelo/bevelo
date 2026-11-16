// A keyboard key, or a chord of keys.
//
// Keys are text (`keys`, or `label` for one key), never markup: a host that
// wants an icon in a keycap passes it as `children`, which is the content slot,
// and loses the chord form.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { kbd } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Kbd = createReactComponent(kbd, { channels: true });

/** Props for `Kbd`. */
export type KbdProps = PropsOfComponent<typeof Kbd>;
