// A loader: a spinner, a visible label, and a delay before it appears.
//
// `onVisibleChange` is the schema's own name, so it is forwarded as written. The
// delay's clock is the `schedule` prop, so a host shares one clock and a test
// moves time without waiting; the live region is mounted for the instance's
// life and only its contents appear after the delay.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { loader } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Loader = createReactComponent(loader, { channels: true });

/** Props for `Loader`. */
export type LoaderProps = PropsOfComponent<typeof Loader>;

export {
  LoaderLabel,
  LoaderStatus,
} from "./loader-parts";
export type { LoaderRootProps } from "./loader-parts";
