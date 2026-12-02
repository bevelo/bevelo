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
  format?:
    | (Intl.NumberFormatOptions & { readonly style?: string | undefined })
    | ((value: number) => string)
    | Record<string, unknown>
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
  /** Whether the value is shown as text next to the bar. */
  showValue?: boolean | undefined;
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

export interface ProgressPartState extends Omit<PrimitiveState, "value"> {
  readonly value: number | undefined;
  readonly min: number;
  readonly max: number;
  readonly percent: number | undefined;
  readonly text: string;
  readonly status: "indeterminate" | "progress" | "complete";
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
    render,
    ...rest
  } = props;
  const value = rawValue === null ? undefined : rawValue;
  const resolvedMin = min ?? 0;
  const resolvedMax = max ?? 100;
  const span = Math.max(1, resolvedMax - resolvedMin);
  const percent =
    value === undefined
      ? undefined
      : Math.max(0, Math.min(100, ((value - resolvedMin) / span) * 100));
  const formattedNumber =
    value === undefined
      ? ""
      : typeof format === "function"
        ? format(value)
        : format
          ? new Intl.NumberFormat(locale, format as Intl.NumberFormatOptions).format(value)
          : new Intl.NumberFormat(locale).format(value);
  const computedText =
    valueText ??
    (value !== undefined && getValueLabel
      ? getValueLabel(value, {
          min: resolvedMin,
          max: resolvedMax,
          formatted: formattedNumber,
          percent,
        })
      : value !== undefined && format
        ? formattedNumber
        : undefined);
  const handle = usePrimitive(progressPrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
    ...(label === undefined ? {} : { label }),
    ...(computedText === undefined ? {} : { valueText: computedText }),
    ...(showValue === undefined ? {} : { showValue }),
    // A host that composes the parts asked for a ProgressLabel by writing one.
    ...(showLabel === undefined ? (children === undefined ? {} : { showLabel: true }) : { showLabel }),
  });
  const state = handle.state as { label?: string; shown?: string };
  const status: ProgressPartState["status"] =
    value === undefined ? "indeterminate" : value >= resolvedMax ? "complete" : "progress";
  const text = computedText ?? state.shown ?? (percent === undefined ? "" : `${Math.round(percent)}%`);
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
    text,
    status,
  };

  // In compound mode the visible ProgressLabel names the bar: while one renders
  // the root points aria-labelledby at it, which takes precedence over aria-label.
  const labelId = useId();
  const [labelled, setLabelled] = useState(false);
  if (children !== undefined) {
    return createElement(
      ProgressCompoundContext.Provider,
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

  const labelPart = usePart(handle as never, "label", {
    children: state.label ?? "Progress",
  });
  const bar = usePart(handle as never, "bar");
  const track = usePart(handle as never, "track", { children: bar });
  const valuePart = usePart(handle as never, "value", {
    children: state.shown ?? "",
  });

  return usePart<PrimitiveState>(
    handle as never,
    "root",
    {
      ...hostProps(rest as Record<string, unknown>),
      children: createElement(Fragment, null, labelPart, track, valuePart),
    },
    render,
  );
}

export function ProgressLabel(props: ComponentPropsWithoutRef<"span">): ReactNode {
  const ctx = useContext(ProgressCompoundContext);
  const part = ctx === null ? null : usePart(ctx.handle as never, "label", { id: ctx.labelId, ...props });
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
    return usePart(ctx.handle as never, "track", rest, render as never);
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
      ctx.state.percent === undefined ? style : { width: `${ctx.state.percent}%`, ...style };
    return usePart(
      ctx.handle as never,
      "bar",
      {
        ...rest,
        style: widthStyle,
      },
      render as never,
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
  return createElement("span", { "data-part": "value", ...rest }, content);
}

