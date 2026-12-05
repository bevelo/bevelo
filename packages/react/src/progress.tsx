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
import { usePart, usePrimitive } from "./headless";
import { renderElement, useIsomorphicLayoutEffect, type PartElementProps, type PrimitiveState, type RenderProp } from "./primitive";

/** Number formatting options, or a formatter of the value. */
export type ProgressFormatOptions =
  | (Intl.NumberFormatOptions & { readonly style?: string | undefined })
  | ((value: number) => string)
  | Record<string, unknown>;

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

interface ProgressCompoundScope {
  readonly handle: unknown;
  readonly state: ProgressPartState;
  /** The id a mounted ProgressLabel takes, so the root can be named by it. */
  readonly labelId: string;
  readonly setLabelled: (labelled: boolean) => void;
}
const ProgressCompoundContext = createContext<ProgressCompoundScope | null>(null);

/** The host's own props, with the ARIA/data conventions the kit documents. */
function hostProps(props: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined) {
      continue;
    }
    if (name.startsWith("data-")) {
      if (value === false) {
        continue;
      }
      out[name] = value === true ? "" : value;
      continue;
    }
    if (name.startsWith("aria-")) {
      out[name] = value === true ? "true" : value === false ? "false" : value;
      continue;
    }
    out[name] = value;
  }
  return out;
}

/** Where a value sits between the bounds, from 0 to 100, clamped. */
function gaugeShare(value: number, min: number, max: number): number {
  if (max <= min) {
    return value >= max ? 100 : 0;
  }
  return ((Math.min(Math.max(value, min), max) - min) / (max - min)) * 100;
}

/** The share as a CSS length, without the float noise. */
function sharePercent(share: number): string {
  return `${Math.round(share * 1e4) / 1e4}%`;
}

/**
 * The value as text. A function decides for itself, a format of any style but
 * percent reads the value itself, and the default percent style reads the
 * share of the range, so 30 of 0 to 60 is 50%.
 *
 * With neither a format nor a locale the share is written out directly, so a
 * server and the browser it hydrates in cannot disagree over a runtime locale.
 */
function formatGauge(
  value: number,
  share: number,
  format: ProgressFormatOptions | undefined,
  locale: string | undefined,
): string {
  if (typeof format === "function") {
    return format(value);
  }
  if (format === undefined && locale === undefined) {
    return `${Math.round(share)}%`;
  }
  if (format !== undefined && (format as { style?: string }).style !== "percent") {
    return new Intl.NumberFormat(locale, format as Intl.NumberFormatOptions).format(value);
  }
  return new Intl.NumberFormat(
    locale,
    (format as Intl.NumberFormatOptions | undefined) ?? { style: "percent" },
  ).format(share / 100);
}

/** Every part says whether the task is unknown, under way, or done. */
function statusAttrs(status: ProgressPartState["status"]): Record<string, string | undefined> {
  return {
    "data-indeterminate": status === "indeterminate" ? "" : undefined,
    "data-progressing": status === "progressing" ? "" : undefined,
    "data-complete": status === "complete" ? "" : undefined,
  };
}

/** A render function of the part's own state, for a part that renders it. */
function withState<State>(
  render: RenderProp<PartElementProps<State>, State> | ReactElement | undefined,
  state: State,
): RenderProp<PartElementProps<State>, State> | undefined {
  if (typeof render !== "function") {
    return render as RenderProp<PartElementProps<State>, State> | undefined;
  }
  return (props) => render(props, state);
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
  const formatted =
    value === undefined || percent === undefined
      ? ""
      : formatGauge(value, percent, format, locale);
  // Assistive technology hears the value label where there is one; the readout
  // keeps showing the formatted value.
  const ariaText =
    valueText ??
    (getValueLabel !== undefined && value !== undefined
      ? getValueLabel(value, {
          min: resolvedMin,
          max: resolvedMax,
          formatted,
          percent,
        })
      : formatted);
  const shownText = valueText ?? formatted;
  const handle = usePrimitive(progressPrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
    ...(label === undefined ? {} : { label }),
    valueText: ariaText,
    ...(showValue === undefined ? {} : { showValue }),
    // A host that composes the parts asked for a ProgressLabel by writing one.
    ...(showLabel === undefined ? (children === undefined ? {} : { showLabel: true }) : { showLabel }),
  });
  const state = handle.state as { label?: string };
  const status: ProgressPartState["status"] =
    value === undefined ? "indeterminate" : value >= resolvedMax ? "complete" : "progressing";
  const partState: ProgressPartState = {
    state: "closed",
    disabled: false,
    pending: false,
    busy: false,
    open: false,
    pressed: false,
    checked: false,
    selected: false,
    expanded: false,
    value,
    min: resolvedMin,
    max: resolvedMax,
    percent,
    text: shownText,
    status,
  };
  const flags = statusAttrs(status);
  const resolvedClassName = typeof className === "function" ? className(partState) : className;
  // Anything else that follows the value, like a gradient stop, reads it here.
  const rootStyle =
    percent === undefined
      ? style
      : ({ "--progress-value": sharePercent(percent), ...style } as CSSProperties);
  const rootProps = {
    ...hostProps(rest as Record<string, unknown>),
    ...flags,
    ...(resolvedClassName === undefined ? {} : { className: resolvedClassName }),
    ...(rootStyle === undefined ? {} : { style: rootStyle }),
  };

  // In compound mode the visible ProgressLabel names the bar: while one renders
  // the root points aria-labelledby at it, which takes precedence over aria-label.
  const labelId = useId();
  const [labelled, setLabelled] = useState(false);
  if (children !== undefined) {
    return createElement(
      ProgressCompoundContext.Provider,
      { value: { handle, state: partState, labelId, setLabelled } },
      usePart<ProgressPartState>(
        handle as never,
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

  const labelPart = usePart(handle as never, "label", {
    ...flags,
    children: state.label ?? "Progress",
  });
  const bar = usePart(handle as never, "bar", flags);
  const track = usePart(handle as never, "track", { ...flags, children: bar });
  const valuePart = usePart(handle as never, "value", {
    ...flags,
    children: shownText,
  });

  return usePart<ProgressPartState>(
    handle as never,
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
  const part =
    ctx === null
      ? null
      : usePart(ctx.handle as never, "label", {
          id: ctx.labelId,
          ...statusAttrs(ctx.state.status),
          ...props,
        });
  // Name the bar only while the label part actually renders, so a hidden label
  // never leaves aria-labelledby pointing at nothing.
  const rendered = part !== null && part !== undefined;
  useIsomorphicLayoutEffect(() => {
    if (ctx === null || !rendered) return undefined;
    ctx.setLabelled(true);
    return () => ctx.setLabelled(false);
  }, [ctx?.setLabelled, rendered]);
  if (ctx !== null) {
    return part;
  }
  return createElement("span", { "data-part": "label", ...props });
}

export function ProgressTrack(
  props: ComponentPropsWithoutRef<"div"> & {
    readonly render?:
      | RenderProp<PartElementProps<ProgressPartState>, ProgressPartState>
      | ReactElement
      | undefined;
  },
): ReactNode {
  const { render, ...rest } = props;
  const ctx = useContext(ProgressCompoundContext);
  if (ctx !== null) {
    return usePart(
      ctx.handle as never,
      "track",
      { ...statusAttrs(ctx.state.status), ...rest },
      withState(render, ctx.state) as never,
    );
  }
  return renderElement("div", { "data-part": "track", ...rest } as never, render as never);
}

export function ProgressIndicator(
  props: ComponentPropsWithoutRef<"div"> & {
    readonly render?:
      | RenderProp<PartElementProps<ProgressPartState>, ProgressPartState>
      | ReactElement
      | undefined;
  },
): ReactNode {
  const { render, style, ...rest } = props;
  const ctx = useContext(ProgressCompoundContext);
  if (ctx !== null) {
    const widthStyle =
      ctx.state.percent === undefined
        ? style
        : { width: sharePercent(ctx.state.percent), ...style };
    return usePart(
      ctx.handle as never,
      "bar",
      {
        ...statusAttrs(ctx.state.status),
        ...rest,
        style: widthStyle,
      },
      withState(render, ctx.state) as never,
    );
  }
  return renderElement("div", { "data-part": "bar", style, ...rest } as never, render as never);
}

export function ProgressValue(
  props: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
    readonly children?: ReactNode | ((state: ProgressPartState) => ReactNode);
  },
): ReactNode {
  const { children, ...rest } = props;
  const ctx = useContext(ProgressCompoundContext);
  const content =
    typeof children === "function"
      ? ctx
        ? children(ctx.state)
        : null
      : (children ?? ctx?.state.text ?? "");
  // The bar reads its value through aria-valuetext, so the visible readout is
  // kept out of the accessibility tree rather than announced twice.
  return createElement(
    "span",
    {
      "data-part": "value",
      "data-slot": "progress-value",
      "aria-hidden": "true",
      ...(ctx === null ? {} : statusAttrs(ctx.state.status)),
      ...rest,
    },
    content,
  );
}
