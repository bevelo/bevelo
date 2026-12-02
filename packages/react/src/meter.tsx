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
  /** Custom accessible/displayed value formatter. */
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
  className?: string | undefined;
  style?: CSSProperties | undefined;
  id?: string | undefined;
  /** Replaces the root element with the host's own. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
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
    render,
    ...rest
  } = props;
  const resolvedMin = min ?? 0;
  const resolvedMax = max ?? 100;
  const resolvedValue = value ?? resolvedMin;
  const span = Math.max(1, resolvedMax - resolvedMin);
  const percent = Math.max(0, Math.min(100, ((resolvedValue - resolvedMin) / span) * 100));
  const formattedNumber =
    typeof format === "function"
      ? format(resolvedValue)
      : format
        ? new Intl.NumberFormat(locale, format as Intl.NumberFormatOptions).format(resolvedValue)
        : new Intl.NumberFormat(locale).format(resolvedValue);
  const computedText =
    valueText ??
    (getValueLabel
      ? getValueLabel(resolvedValue, {
          min: resolvedMin,
          max: resolvedMax,
          formatted: formattedNumber,
          percent,
        })
      : format
        ? formattedNumber
        : undefined);
  const handle = usePrimitive(meterPrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
    ...(low === undefined ? {} : { low }),
    ...(high === undefined ? {} : { high }),
    ...(optimum === undefined ? {} : { optimum }),
    ...(label === undefined ? {} : { label }),
    ...(computedText === undefined ? {} : { valueText: computedText }),
    // A host that composes the parts asked for a MeterLabel by writing one.
    ...(showLabel === undefined ? (children === undefined ? {} : { showLabel: true }) : { showLabel }),
  });
  const state = handle.state as { label?: string; showLabel?: boolean; valueText?: string };
  const text = computedText ?? (state.valueText || `${Math.round(percent)}%`);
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
    text,
  };

  // In compound mode the visible MeterLabel names the meter: while one is mounted
  // the root points aria-labelledby at it, which takes precedence over aria-label.
  const labelId = useId();
  const [labelled, setLabelled] = useState(false);
  if (children !== undefined) {
    return createElement(
      MeterCompoundContext.Provider,
      { value: { handle, state: partState, labelId, setLabelled } },
      usePart<PrimitiveState>(
        handle as never,
        "root",
        {
          ...hostProps(rest as Record<string, unknown>),
          ...(labelled ? { "aria-labelledby": labelId } : {}),
          children,
        },
        render,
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

  return usePart<PrimitiveState>(
    handle as never,
    "root",
    {
      ...hostProps(rest as Record<string, unknown>),
      children: createElement(Fragment, null, labelPart, track),
    },
    render,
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
    return usePart(ctx.handle as never, "track", rest, render as never);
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
        style: { width: `${ctx.state.percent}%`, ...style },
      },
      render as never,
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
  return createElement("span", { "data-part": "value", ...rest }, content);
}

