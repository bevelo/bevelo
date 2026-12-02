// The Solid adapter for the loader primitive — the wrapper Solid did not have.
//
// The primitive owns the three-state machine, the delay, the minimum visible
// time and the report; this file places four elements, with the same markup the
// other frameworks render:
//
//   div[data-slot=loader][data-size][data-state][data-visible]
//     span[role=status][aria-live=polite][data-slot=loader-status][data-part=status]
//       span[data-slot=spinner][aria-hidden][data-size]      (while shown)
//       span[data-slot=loader-label][data-part=label]        (while shown, if any)
//
// Solid's `createEffect` is the adapter's half of the clock contract: it runs
// after mount (never during a server render) and re-runs when `loading` changes,
// and the primitive itself remembers the last value it acted on, so an unrelated
// re-render cannot re-arm a running delay or report a second appearance.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import type { JSX } from "solid-js";
import { loaderPrimitive } from "@bevelo/core";
import type { PrimitiveLoaderSize, Schedule } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import { hostProps } from "./headless-props";

export interface LoaderProps {
  /** Whether work is in progress. */
  loading?: boolean;
  /** The words the live region says. */
  label?: string;
  /** How long to stay invisible before showing, in milliseconds. */
  delay?: number;
  /** The least time the loader stays painted once shown, in milliseconds. */
  minDuration?: number;
  /** The clock the minimum reads. Defaults to Date.now. */
  now?: () => number;
  size?: PrimitiveLoaderSize;
  /** The clock the delay runs on. Defaults to setTimeout. */
  schedule?: Schedule;
  /** Reported when the loader paints and when it stops painting. */
  onVisibleChange?: (visible: boolean) => void;
  /** Solid's class spelling. */
  class?: string;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string;
  style?: JSX.CSSProperties | string;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
}

/** The names the wrapper owns: everything else is an element prop. */
const OWNED = ["loading", "label", "delay", "minDuration", "now", "size", "schedule", "onVisibleChange"] as const;

export function Loader(props: LoaderProps): JSX.Element {
  const handle = usePrimitive(
    loaderPrimitive,
    () => ({
      loading: props.loading === true,
      ...(props.label === undefined ? {} : { label: props.label }),
      ...(props.delay === undefined ? {} : { delay: props.delay }),
      ...(props.minDuration === undefined ? {} : { minDuration: props.minDuration }),
      ...(props.now === undefined ? {} : { now: props.now }),
      ...(props.size === undefined ? {} : { size: props.size }),
      ...(props.schedule === undefined ? {} : { schedule: props.schedule }),
      ...(props.onVisibleChange === undefined ? {} : { onVisibleChange: props.onVisibleChange }),
    }),
  );

  // The words the label part renders follow the primitive's default, so the
  // wrapper and the primitive cannot disagree about the copy.
  const text = (): string =>
    props.label ?? (loaderPrimitive.defaults.label as string | undefined) ?? "";
  const spinner = usePart(handle, "spinner");
  const words = usePart(handle, "label", () => ({ children: text() }));
  const status = usePart(handle, "status", () => ({ children: [spinner, words] }));

  return usePart(handle, "root", () => ({
    ...hostProps(props as unknown as Record<string, unknown>, OWNED),
    children: status,
  }));
}
