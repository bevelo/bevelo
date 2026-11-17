// A keyboard key, or a chord of keys.
//
// Keys are text (`keys`, or `label` for one key), never markup: a host that
// wants an icon in a keycap passes it as `children`, and loses the chord form.
//
// `element: "direct"` because a kbd is the archetypal inline component: it sits
// inside a sentence, where a wrapper `div` is invalid HTML (`<p>` cannot contain
// a `div`) and would break the line box. The component has no content slot, so
// nothing is lost by letting React own its element.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { kbd } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Kbd = createReactComponent(kbd, { element: "direct", channels: true });

/** Props for `Kbd`. */
export type KbdProps = PropsOfComponent<typeof Kbd>;

export { KbdRoot, KbdKey } from "./kbd-parts";
export type { KbdRootProps } from "./kbd-parts";
