// A loader: a spinner, a visible label, and a delay before it appears.
//
// The headless path: `loaderPrimitive` owns the three-state machine, the delay,
// the minimum visible time and the report; this file places four elements. The
// whole policy lives in core because it is timing, not markup — see
// packages/core/src/primitives/loader.ts's header for why the adapter calls
// `api.syncLoading()` instead of arming timers itself.
//
// What is preserved from the view-based wrapper, down to the attribute:
//
//   div[data-slot=loader][data-size][data-state][data-visible]
//     span[role=status][aria-live=polite][data-slot=loader-status][data-part=status]
//       span[data-slot=spinner][aria-hidden][data-size]      (while shown)
//       span[data-slot=loader-label][data-part=label]        (while shown, if any)
//
// The live region is mounted for the instance's life and only its contents
// appear after the delay: a region added at the moment it is needed is never
// announced. Host channels (className, style, data-*) land on the root.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { createElement, Fragment } from "react";
import type { CSSProperties, ReactNode } from "react";
import { loaderPrimitive } from "@bevelo/core";
import type { PrimitiveLoaderSize, Schedule } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";

export type LoaderProps = {
  /** Whether work is in progress. Controlled by the host. */
  loading?: boolean | undefined;
  /** The words the live region says. */
  label?: string | undefined;
  /** How long to stay invisible before showing, in milliseconds. */
  delay?: number | undefined;
  /**
   * The least time the loader stays painted once shown, in milliseconds, so a
   * wait that ends just after the delay does not flash a spinner that barely
   * turns. 0 hides as soon as the work ends.
   */
  minDuration?: number | undefined;
  /** The clock the minimum reads. Defaults to Date.now. */
  now?: (() => number) | undefined;
  size?: PrimitiveLoaderSize | undefined;
  /** The clock the delay runs on. Defaults to setTimeout. */
  schedule?: Schedule | undefined;
  /** Reported when the loader paints and when it stops painting. */
  onVisibleChange?: ((visible: boolean) => void) | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

export function Loader(props: LoaderProps): ReactNode {
  const {
    loading = false,
    label,
    delay,
    minDuration,
    now,
    size,
    schedule,
    onVisibleChange,
    className,
    style,
    ...element
  } = props;

  const handle = usePrimitive(loaderPrimitive, {
    loading,
    ...(label === undefined ? {} : { label }),
    ...(delay === undefined ? {} : { delay }),
    ...(minDuration === undefined ? {} : { minDuration }),
    ...(now === undefined ? {} : { now }),
    ...(size === undefined ? {} : { size }),
    ...(schedule === undefined ? {} : { schedule }),
    ...(onVisibleChange === undefined ? {} : { onVisibleChange }),
  });

  // The words the label part renders follow the primitive's default, so the
  // wrapper and the primitive cannot disagree about the copy.
  const text = label ?? (loaderPrimitive.defaults.label as string | undefined) ?? "";
  const spinner = usePart(handle as never, "spinner");
  const words = usePart(handle as never, "label", { children: text });
  const status = usePart(handle as never, "status", {
    children: createElement(Fragment, null, spinner, words),
  });

  return usePart(handle as never, "root", {
    ...element,
    className,
    style,
    children: status,
  });
}

Loader.displayName = "Loader";

export {
  LoaderLabel,
  LoaderStatus,
} from "./loader-parts";
export type { LoaderRootProps } from "./loader-parts";
