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
  type GaugeScope,
} from "./gauge-helpers";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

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

const MeterCompoundContext = /* @__PURE__ */ createContext<GaugeScope<MeterPartState> | null>(null);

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
  const { ariaText, shownText } = resolveGaugeTexts(
    resolvedValue,
    resolvedMin,
    resolvedMax,
    percent,
    format,
    locale,
    valueText,
    getValueLabel,
  );
  const handle = usePrimitive(meterPrimitive, definedProps({
    value,
    min,
    max,
    low,
    high,
    optimum,
    label,
    valueText: ariaText,
    showLabel: showLabel === undefined ? (children === undefined ? undefined : true) : showLabel,
  }));
  const state = handle.state as { label?: string };
  const partState: MeterPartState = {
    ...gaugeBaseState(),
    value: resolvedValue,
    min: resolvedMin,
    max: resolvedMax,
    percent,
    text: shownText,
  };
  const resolvedClassName = typeof className === "function" ? className(partState) : className;
  const rootStyle = { "--meter-value": sharePercent(percent), ...style } as CSSProperties;
  const rootProps = {
    ...hostElementProps(rest as Record<string, unknown>),
    ...(resolvedClassName === undefined ? {} : { className: resolvedClassName }),
    style: rootStyle,
  };

  const labelId = useId();
  const [labelled, setLabelled] = useState(false);
  if (children !== undefined) {
    return createElement(
      MeterCompoundContext.Provider,
      { value: { handle, state: partState, labelId, setLabelled } },
      usePart<MeterPartState>(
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
    children: state.label ?? "Meter",
  });
  const bar = usePart(handle, "bar");
  const track = usePart(handle, "track", { children: bar });

  return usePart<MeterPartState>(
    handle,
    "root",
    {
      ...rootProps,
      children: createElement(Fragment, null, labelPart, track),
    },
    withState(render, partState),
  );
}

export function MeterLabel(props: ComponentPropsWithoutRef<"span">): ReactNode {
  return renderGaugeLabel(useContext(MeterCompoundContext), props as Record<string, unknown>);
}

export function MeterTrack(
  props: ComponentPropsWithoutRef<"div"> & {
    readonly render?:
      | RenderProp<PartElementProps<MeterPartState>, MeterPartState>
      | ReactElement
      | undefined;
  },
): ReactNode {
  return renderGaugeTrack(useContext(MeterCompoundContext), props as Record<string, unknown>);
}

export function MeterIndicator(
  props: ComponentPropsWithoutRef<"div"> & {
    readonly render?:
      | RenderProp<PartElementProps<MeterPartState>, MeterPartState>
      | ReactElement
      | undefined;
  },
): ReactNode {
  return renderGaugeIndicator(useContext(MeterCompoundContext), props as Record<string, unknown>);
}

export function MeterValue(
  props: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
    readonly children?: ReactNode | ((state: MeterPartState) => ReactNode);
  },
): ReactNode {
  return renderGaugeValue(
    useContext(MeterCompoundContext),
    "meter-value",
    props as Record<string, unknown>,
  );
}

// The compatibility names for this entry.
export * from "./compat/meter";
