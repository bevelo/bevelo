// A breadcrumb: the trail from the root to where the user is.
//
// The trail is data (`items`, `maxItems`, `separator`), because the maths of
// what survives truncation belongs to the component. `onNavigate` is the
// schema's own name; a host that needs a router handler writes it there.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { breadcrumb } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Breadcrumb = createReactComponent(breadcrumb, { channels: true });

/** Props for `Breadcrumb`. */
export type BreadcrumbProps = PropsOfComponent<typeof Breadcrumb>;

export {
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbSeparator,
} from "./breadcrumb-parts";
export type { BreadcrumbRootProps } from "./breadcrumb-parts";
