// Shared formatting, state, and part rendering helpers for Progress and Meter.
//
// Internal: not exported from any public subpath.

import { createElement } from "react";
import type { CSSProperties, ReactElement, ReactNode } from "react";
import { idlePartState } from "./compound-helpers";
import { usePart } from "./headless";
import { cachedNumberFormat } from "./intl-cache";
import {
  renderElement,
  useIsomorphicLayoutEffect,
  type PartElementProps,
  type PrimitiveState,
  type RenderProp,
} from "./primitive";

export type GaugeFormatOptions =
  | (Intl.NumberFormatOptions & { readonly style?: string | undefined })
  | ((value: number) => string)
  | Record<string, unknown>;

export interface GaugeScope<State> {
  readonly handle: unknown;
  readonly state: State;
  readonly labelId: string;
  readonly setLabelled: (labelled: boolean) => void;
}

const PERCENT_OPTIONS: Intl.NumberFormatOptions = { style: "percent" };

/** Where a value sits between the bounds, from 0 to 100, clamped. */
export function gaugeShare(value: number, min: number, max: number): number {
  if (max <= min) {
    return value >= max ? 100 : 0;
  }
  return ((Math.min(Math.max(value, min), max) - min) / (max - min)) * 100;
}

/** The share as a CSS length, without the float noise. */
export function sharePercent(share: number): string {
  return `${Math.round(share * 1e4) / 1e4}%`;
}

/**
 * The value as text. With neither a format nor a locale the share is written
 * out directly so SSR and hydration cannot disagree over a runtime locale.
 */
export function formatGauge(
  value: number,
  share: number,
  format: GaugeFormatOptions | undefined,
  locale: string | undefined,
): string {
  if (typeof format === "function") {
    return format(value);
  }
  if (format === undefined && locale === undefined) {
    return `${Math.round(share)}%`;
  }
  if (format !== undefined && (format as { style?: string }).style !== "percent") {
    return cachedNumberFormat(locale, format as Intl.NumberFormatOptions).format(value);
  }
  return cachedNumberFormat(
    locale,
    (format as Intl.NumberFormatOptions | undefined) ?? PERCENT_OPTIONS,
  ).format(share / 100);
}

/** Resolves `ariaText` and visible `shownText` from format/locale/valueText/getValueLabel. */
export function resolveGaugeTexts(
  value: number | undefined,
  min: number,
  max: number,
  percent: number | undefined,
  format: GaugeFormatOptions | undefined,
  locale: string | undefined,
  valueText: string | undefined,
  getValueLabel:
    | ((
        value: number,
        details: {
          readonly min: number;
          readonly max: number;
          readonly formatted: string;
          readonly percent?: number | undefined;
        },
      ) => string)
    | undefined,
): { readonly ariaText: string; readonly shownText: string } {
  const formatted =
    value === undefined || percent === undefined ? "" : formatGauge(value, percent, format, locale);
  const ariaText =
    valueText ??
    (getValueLabel !== undefined && value !== undefined
      ? getValueLabel(value, { min, max, formatted, percent })
      : formatted);
  return { ariaText, shownText: valueText ?? formatted };
}

/** Builds a gauge part state snapshot extending `idlePartState`. */
export function gaugeBaseState(): Omit<PrimitiveState, "value"> {
  return idlePartState();
}

/** A render function of the part's own state, for a part that renders it. */
export function withState<State>(
  render: RenderProp<PartElementProps<State>, State> | ReactElement | undefined,
  state: State,
): RenderProp<PartElementProps<State>, State> | undefined {
  if (typeof render !== "function") {
    return render as RenderProp<PartElementProps<State>, State> | undefined;
  }
  return (props) => render(props, state);
}

/** Shared compound/standalone label part for ProgressLabel and MeterLabel. */
export function renderGaugeLabel<State>(
  ctx: GaugeScope<State> | null,
  props: Record<string, unknown>,
  extraAttrs?: Record<string, unknown>,
): ReactNode {
  const part =
    ctx === null
      ? null
      : usePart(ctx.handle as never, "label", {
          id: ctx.labelId,
          ...extraAttrs,
          ...props,
        });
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

/** Shared compound/standalone track part for ProgressTrack and MeterTrack. */
export function renderGaugeTrack<State>(
  ctx: GaugeScope<State> | null,
  props: Record<string, unknown> & {
    readonly render?: RenderProp<PartElementProps<State>, State> | ReactElement | undefined;
  },
  extraAttrs?: Record<string, unknown>,
): ReactNode {
  const { render, ...rest } = props;
  if (ctx !== null) {
    return usePart(
      ctx.handle as never,
      "track",
      { ...extraAttrs, ...rest },
      withState(render, ctx.state) as never,
    );
  }
  return renderElement("div", { "data-part": "track", ...rest } as never, render as never);
}

/** Shared compound/standalone indicator part for ProgressIndicator and MeterIndicator. */
export function renderGaugeIndicator<State extends { readonly percent: number | undefined }>(
  ctx: GaugeScope<State> | null,
  props: Record<string, unknown> & {
    readonly style?: CSSProperties | undefined;
    readonly render?: RenderProp<PartElementProps<State>, State> | ReactElement | undefined;
  },
  extraAttrs?: Record<string, unknown>,
): ReactNode {
  const { render, style, ...rest } = props;
  if (ctx !== null) {
    const barStyle =
      ctx.state.percent === undefined ? style : { width: sharePercent(ctx.state.percent), ...style };
    return usePart(
      ctx.handle as never,
      "bar",
      { ...extraAttrs, ...rest, style: barStyle },
      withState(render, ctx.state) as never,
    );
  }
  return renderElement("div", { "data-part": "bar", style, ...rest } as never, render as never);
}

/** Shared compound/standalone value readout part for ProgressValue and MeterValue. */
export function renderGaugeValue<State extends { readonly text: string }>(
  ctx: GaugeScope<State> | null,
  slot: string,
  props: Record<string, unknown> & {
    readonly children?: ReactNode | ((state: State) => ReactNode);
  },
  extraAttrs?: Record<string, unknown>,
): ReactNode {
  const { children, ...rest } = props;
  const content =
    typeof children === "function"
      ? ctx
        ? children(ctx.state)
        : null
      : (children ?? ctx?.state.text ?? "");
  return createElement(
    "span",
    {
      "data-part": "value",
      "data-slot": slot,
      "aria-hidden": "true",
      ...(ctx === null ? {} : extraAttrs),
      ...rest,
    },
    content,
  );
}
