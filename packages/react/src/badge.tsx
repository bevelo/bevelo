// A badge: a short status word or count that sits on another surface.
//
// `children` is React content, portalled into the badge's content slot; `label`
// stays the text-only convenience prop. The component emits no events, so there
// is no event map: a badge is read, not pressed.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { badge } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Badge = createReactComponent(badge, { channels: true });

/** Props for `Badge`. */
export type BadgeProps = PropsOfComponent<typeof Badge>;
