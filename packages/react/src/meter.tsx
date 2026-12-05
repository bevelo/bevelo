/**
 * @stable
 *
 * The headless path: the primitive computes the value's share and the HTML
 * meter state through core's gauge foundation; React owns the elements. One
 * `<div role="meter">` with an optional visible label, a track and a bar inside
 * it, with no container around it (a meter sits beside the number it
 * qualifies).
 */
import { createContext, createElement, Fragment, useContext, useId, useState } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { meterPrimitive } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import { renderElement, useIsomorphicLayoutEffect, type PartElementProps, type PrimitiveState, type RenderProp } from "./primitive";

export type MeterFormatOptions = Intl.NumberFormatOptions & {
  readonly style?: string | undefined;
};

export type MeterProps = {
  value?: number | undefined;
  min?: number | undefined;
  max?: number | undefined;
  /** Below this is the low region; defaults to min. */
  low?: number | undefined;
  /** Above this is the high region; defaults to max. */
  high?: number | undefined;
  /** The best value; defaults to the middle of low and high. */
  optimum?: number | undefined;
  label?: string | undefined;
  /** Human-readable value; ARIA gives it precedence over the number. */
  valueText?: string | undefined;
  /** Number formatting options or custom formatter for the default value text. */
  format?:
    | MeterFormatOptions
    | ((value: number) => string)
    | { readonly style?: string | undefined; readonly [key: string]: unknown }
    | undefined;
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
  /** Whether the accessible name is also rendered as visible text. */
  showLabel?: boolean | undefined;
  children?: ReactNode;
  /** A class name, or one computed from the meter's state. */
  className?: string | ((state: MeterPartState) => string | undefined) | undefined;
  style?: CSSProperties | undefined;
  id?: string | undefined;
  /** Replaces the root element with the host's own. */
  render?: RenderProp<PartElementProps<MeterPartState>, MeterPartState> | undefined;
  ref?: Ref<unknown> | undefined;
} & Record<string, unknown>;

export interface MeterPartState extends Omit<PrimitiveState, "value"> {
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly percent: number;
  readonly text: string;
}

interface MeterCompoundScope {
  readonly handle: unknown;
  readonly state: MeterPartState;
  /** The id a mounted MeterLabel takes, so the root can be named by it. */
  readonly labelId: string;
  readonly setLabelled: (labelled: boolean) => void;
}
const MeterCompoundContext = createContext<MeterCompoundScope | null>(null);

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
 * share of the range, so 3 of 1 to 5 is 50%.
 *
 * With neither a format nor a locale the share is written out directly, so a
 * server and the browser it hydrates in cannot disagree over a runtime locale.
 */
function formatGauge(
  value: number,
  share: number,
  format: MeterProps["format"],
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

export function Meter(props: MeterProps): ReactNode {
  const {
    value,
    min,
    max,
    low,
    high,
    optimum,
    label,
    valueText,
    format,
    locale,
    getValueLabel,
    showLabel,
    children,
    className,
    style,
    render,
    ...rest
  } = props;
  const resolvedMin = min ?? 0;
  const resolvedMax = Math.max(resolvedMin, max ?? 100);
  const resolvedValue = value ?? resolvedMin;
  const percent = gaugeShare(resolvedValue, resolvedMin, resolvedMax);
  const formatted = formatGauge(resolvedValue, percent, format, locale);
  // Assistive technology hears the value label where there is one; the readout
  // keeps showing the formatted value.
  const ariaText =
    valueText ??
    (getValueLabel !== undefined
      ? getValueLabel(resolvedValue, {
          min: resolvedMin,
          max: resolvedMax,
          formatted,
          percent,
        })
      : formatted);
  const shownText = valueText ?? formatted;
  const handle = usePrimitive(meterPrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
    ...(low === undefined ? {} : { low }),
    ...(high === undefined ? {} : { high }),
    ...(optimum === undefined ? {} : { optimum }),
    ...(label === undefined ? {} : { label }),
    valueText: ariaText,
    // A host that composes the parts asked for a MeterLabel by writing one.
    ...(showLabel === undefined ? (children === undefined ? {} : { showLabel: true }) : { showLabel }),
  });
  const state = handle.state as { label?: string };
  const partState: MeterPartState = {
    state: "closed",
    disabled: false,
    pending: false,
    busy: false,
    open: false,
    pressed: false,
    checked: false,
    selected: false,
    expanded: false,
    value: resolvedValue,
    min: resolvedMin,
    max: resolvedMax,
    percent,
    text: shownText,
  };
  const resolvedClassName = typeof className === "function" ? className(partState) : className;
  // Anything else that follows the value, like a ring's sweep, reads it here.
  const rootStyle = { "--meter-value": sharePercent(percent), ...style } as CSSProperties;
  const rootProps = {
    ...hostProps(rest as Record<string, unknown>),
    ...(resolvedClassName === undefined ? {} : { className: resolvedClassName }),
    style: rootStyle,
  };

  // In compound mode the visible MeterLabel names the meter: while one is mounted
  // the root points aria-labelledby at it, which takes precedence over aria-label.
  const labelId = useId();
  const [labelled, setLabelled] = useState(false);
  if (children !== undefined) {
    return createElement(
      MeterCompoundContext.Provider,
      { value: { handle, state: partState, labelId, setLabelled } },
      usePart<MeterPartState>(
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

  // The label part exists only when asked for; asking unconditionally keeps the
  // hook order stable and returns null when the primitive hides it.
  const labelPart = usePart(handle as never, "label", {
    children: state.label ?? "Meter",
  });
  const bar = usePart(handle as never, "bar");
  const track = usePart(handle as never, "track", { children: bar });

  return usePart<MeterPartState>(
    handle as never,
    "root",
    {
      ...rootProps,
      children: createElement(Fragment, null, labelPart, track),
    },
    withState(render, partState),
  );
}

export function MeterLabel(props: ComponentPropsWithoutRef<"span">): ReactNode {
  const ctx = useContext(MeterCompoundContext);
  const part = ctx === null ? null : usePart(ctx.handle as never, "label", { id: ctx.labelId, ...props });
  // Name the meter only while the label part actually renders: a hidden label
  // (showLabel={false}) must not leave aria-labelledby pointing at nothing.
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

export function MeterTrack(
  props: ComponentPropsWithoutRef<"div"> & {
    readonly render?:
      | RenderProp<PartElementProps<MeterPartState>, MeterPartState>
      | ReactElement
      | undefined;
  },
): ReactNode {
  const { render, ...rest } = props;
  const ctx = useContext(MeterCompoundContext);
  if (ctx !== null) {
    return usePart(ctx.handle as never, "track", rest, withState(render, ctx.state) as never);
  }
  return renderElement("div", { "data-part": "track", ...rest } as never, render as never);
}

export function MeterIndicator(
  props: ComponentPropsWithoutRef<"div"> & {
    readonly render?:
      | RenderProp<PartElementProps<MeterPartState>, MeterPartState>
      | ReactElement
      | undefined;
  },
): ReactNode {
  const { render, style, ...rest } = props;
  const ctx = useContext(MeterCompoundContext);
  if (ctx !== null) {
    return usePart(
      ctx.handle as never,
      "bar",
      {
        ...rest,
        style: { width: sharePercent(ctx.state.percent), ...style },
      },
      withState(render, ctx.state) as never,
    );
  }
  return renderElement("div", { "data-part": "bar", style, ...rest } as never, render as never);
}

export function MeterValue(
  props: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
    readonly children?: ReactNode | ((state: MeterPartState) => ReactNode);
  },
): ReactNode {
  const { children, ...rest } = props;
  const ctx = useContext(MeterCompoundContext);
  const content =
    typeof children === "function"
      ? ctx
        ? children(ctx.state)
        : null
      : (children ?? ctx?.state.text ?? "");
  // The meter reads its value through aria-valuetext, so the visible readout is
  // kept out of the accessibility tree rather than announced twice.
  return createElement(
    "span",
    {
      "data-part": "value",
      "data-slot": "meter-value",
      "aria-hidden": "true",
      ...rest,
    },
    content,
  );
}
