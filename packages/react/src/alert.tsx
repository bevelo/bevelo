// An alert: a message in a bordered surface, which can be dismissed.
//
// `children` portals into the alert's content slot and `leading` is a named slot,
// because the core component renders the leading region's element: an icon can
// be written as JSX (`leading={<Icon name="info" />}`) and React mounts it there,
// while a description list or a string still converts. `onDismiss` is the
// schema's own prop name, so it is forwarded as written and the factory needs no
// event map; the component's dismissal is final, and the host decides when to
// mount a new alert.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { alert } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Alert = createReactComponent(alert, { channels: true, slots: ["leading"] });

/** Props for `Alert`. */
export type AlertProps = PropsOfComponent<typeof Alert>;

export { AlertRoot, AlertClose, AlertTitle, AlertDescription, AlertIcon } from "./alert-parts";
export type { AlertRootProps } from "./alert-parts";
