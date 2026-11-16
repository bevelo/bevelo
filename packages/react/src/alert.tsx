// An alert: a message in a bordered surface, which can be dismissed.
//
// `children` portals into the alert's content slot and `leading` is a
// description list (write it with `toChildren`). `onDismiss` is the schema's own
// prop name, so it is forwarded as written and the factory needs no event map;
// the component's dismissal is final, and the host decides when to mount a new
// alert.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { alert } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Alert = createReactComponent(alert, { channels: true });

/** Props for `Alert`. */
export type AlertProps = PropsOfComponent<typeof Alert>;
