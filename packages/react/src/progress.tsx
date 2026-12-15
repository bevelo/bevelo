/**
 * @stable
 *
 * The headless path: the primitive computes the clamp, the share and the
 * indeterminate decision through core's gauge foundation; React owns the
 * elements. One `<div role="progressbar">` with an optional visible label, a
 * track with a bar inside it and an optional value readout, with no container
 * around it (a progress bar lives in compact rows).
 *
 * The composition surface — `ProgressRootPart` and one component per part — is
 * in ./progress-parts.
 */
import { createContext, createElement, Fragment, useContext, useId, useState } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { progressPrimitive } from "@bevelo/core";
import { definedProps, hostElementProps } from "./compound-helpers";
import {
  gaugeBaseState,
  gaugeShare,
  renderGaugeIndicator,
  renderGaugeLabel,
  renderGaugeTrack,
  renderGaugeValue,
  resolveGaugeTexts,
  sharePercent,
  withState,
  type GaugeFormatOptions,
  type GaugeScope,
} from "./gauge-helpers";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

/** Number formatting options, or a formatter of the value. */
export type ProgressFormatOptions = GaugeFormatOptions;

export type ProgressProps = {
  /** The current value; omit or pass null for an indeterminate bar. */
  value?: number | null | undefined;
  min?: number | undefined;
  max?: number | undefined;
  /** Accessible name. */
  label?: string | undefined;
  /** Human-readable value, preferred by assistive technology over the number. */
  valueText?: string | undefined;
  /** Number formatting options or custom formatter for default value text. */
  format?: ProgressFormatOptions | undefined;
  /** Locale for default value formatting. */
  locale?: string | undefined;
  /** The text assistive technology announces instead of the formatted value. */
  getValueLabel?:
    | ((
        value: number,
        details: {
          readonly min: number;
          readonly max: number;
          readonly formatted: string;
          readonly percent?: number | undefined;
        },
      ) => string)
    | undefined;
  /** Whether the value is shown as text next to the bar. */
  showValue?: boolean | undefined;
  /** Whether the accessible name is also rendered as visible text. */
  showLabel?: boolean | undefined;
  children?: ReactNode;
  /** A class name, or one computed from the bar's state. */
  className?: string | ((state: ProgressPartState) => string | undefined) | undefined;
  style?: CSSProperties | undefined;
  id?: string | undefined;
  /** Replaces the root element with the host's own. */
  render?: RenderProp<PartElementProps<ProgressPartState>, ProgressPartState> | undefined;
  ref?: Ref<unknown> | undefined;
} & Record<string, unknown>;

export interface ProgressPartState extends Omit<PrimitiveState, "value"> {
  readonly value: number | undefined;
  readonly min: number;
  readonly max: number;
  readonly percent: number | undefined;
  readonly text: string;
  readonly status: "indeterminate" | "progressing" | "complete";
}

const ProgressCompoundContext = /* @__PURE__ */ createContext<GaugeScope<ProgressPartState> | null>(null);

/** Every part says whether the task is unknown, under way, or done. */
function statusAttrs(status: ProgressPartState["status"]): Record<string, string | undefined> {
  return {
    "data-indeterminate": status === "indeterminate" ? "" : undefined,
    "data-progressing": status === "progressing" ? "" : undefined,
    "data-complete": status === "complete" ? "" : undefined,
  };
}

export function Progress(props: ProgressProps): ReactNode {
  const {
    value: rawValue,
    min,
    max,
    label,
    valueText,
    format,
    locale,
    getValueLabel,
    showValue,
    showLabel,
    children,
    className,
    style,
    render,
    ...rest
  } = props;
  const value = rawValue === null ? undefined : rawValue;
  const resolvedMin = min ?? 0;
  const resolvedMax = Math.max(resolvedMin, max ?? 100);
  const percent = value === undefined ? undefined : gaugeShare(value, resolvedMin, resolvedMax);
  const { ariaText, shownText } = resolveGaugeTexts(
    value,
    resolvedMin,
    resolvedMax,
    percent,
    format,
    locale,
    valueText,
    getValueLabel,
  );
  const handle = usePrimitive(progressPrimitive, definedProps({
    value,
    min,
    max,
    label,
    valueText: ariaText,
    showValue,
    showLabel: showLabel === undefined ? (children === undefined ? undefined : true) : showLabel,
  }));
  const state = handle.state as { label?: string };
  const status: ProgressPartState["status"] =
    value === undefined ? "indeterminate" : value >= resolvedMax ? "complete" : "progressing";
  const partState: ProgressPartState = {
    ...gaugeBaseState(),
    value,
    min: resolvedMin,
    max: resolvedMax,
    percent,
    text: shownText,
    status,
  };
  const flags = statusAttrs(status);
  const resolvedClassName = typeof className === "function" ? className(partState) : className;
  const rootStyle =
    percent === undefined
      ? style
      : ({ "--progress-value": sharePercent(percent), ...style } as CSSProperties);
  const rootProps = {
    ...hostElementProps(rest as Record<string, unknown>),
    ...flags,
    ...(resolvedClassName === undefined ? {} : { className: resolvedClassName }),
    ...(rootStyle === undefined ? {} : { style: rootStyle }),
  };

  const labelId = useId();
  const [labelled, setLabelled] = useState(false);
  if (children !== undefined) {
    return createElement(
      ProgressCompoundContext.Provider,
      { value: { handle, state: partState, labelId, setLabelled } },
      usePart<ProgressPartState>(
        handle,
        "root",
        {
          ...rootProps,
          ...(labelled ? { "aria-labelledby": labelId } : {}),
          children,
        },
        withState(render, partState),
      ),
    );
  }

  const labelPart = usePart(handle, "label", {
    ...flags,
    children: state.label ?? "Progress",
  });
  const bar = usePart(handle, "bar", flags);
  const track = usePart(handle, "track", { ...flags, children: bar });
  const valuePart = usePart(handle, "value", {
    ...flags,
    children: shownText,
  });

  return usePart<ProgressPartState>(
    handle,
    "root",
    {
      ...rootProps,
      children: createElement(Fragment, null, labelPart, track, valuePart),
    },
    withState(render, partState),
  );
}

export function ProgressLabel(props: ComponentPropsWithoutRef<"span">): ReactNode {
  const ctx = useContext(ProgressCompoundContext);
  return renderGaugeLabel(
    ctx,
    props as Record<string, unknown>,
    ctx === null ? undefined : statusAttrs(ctx.state.status),
  );
}

export function ProgressTrack(
  props: ComponentPropsWithoutRef<"div"> & {
    readonly render?:
      | RenderProp<PartElementProps<ProgressPartState>, ProgressPartState>
      | ReactElement
      | undefined;
  },
): ReactNode {
  const ctx = useContext(ProgressCompoundContext);
  return renderGaugeTrack(
    ctx,
    props as Record<string, unknown>,
    ctx === null ? undefined : statusAttrs(ctx.state.status),
  );
}

export function ProgressIndicator(
  props: ComponentPropsWithoutRef<"div"> & {
    readonly render?:
      | RenderProp<PartElementProps<ProgressPartState>, ProgressPartState>
      | ReactElement
      | undefined;
  },
): ReactNode {
  const ctx = useContext(ProgressCompoundContext);
  return renderGaugeIndicator(
    ctx,
    props as Record<string, unknown>,
    ctx === null ? undefined : statusAttrs(ctx.state.status),
  );
}

export function ProgressValue(
  props: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
    readonly children?: ReactNode | ((state: ProgressPartState) => ReactNode);
  },
): ReactNode {
  const ctx = useContext(ProgressCompoundContext);
  return renderGaugeValue(
    ctx,
    "progress-value",
    props as Record<string, unknown>,
    ctx === null ? undefined : statusAttrs(ctx.state.status),
  );
}

// The compatibility names for this entry.
export * from "./compat/progress";
