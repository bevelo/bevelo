/**
 * @stable
 *
 * The headless path: the primitive owns the role, orientation and name, React
 * owns the element. One `<div>`, with no container around it — a separator is
 * placed between two inline areas and a wrapper would add a block-level node
 * between them.
 */
import type { CSSProperties, ReactNode, Ref } from "react";
import { separatorPrimitive } from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

export type SeparatorProps = {
  orientation?: "horizontal" | "vertical";
  /** A line that is only decoration: no role, no ARIA. Defaults to semantic. */
  decorative?: boolean;
  /** The accessible name of a semantic separator. Ignored when decorative. */
  label?: string;
  className?: string;
  style?: CSSProperties;
  id?: string;
  /** Replaces the root element with the host's own. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState>;
  ref?: Ref<unknown>;
} & Record<`data-${string}`, string | number | boolean | undefined>;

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

export function Separator(props: SeparatorProps): ReactNode {
  const { orientation, decorative, label, render, ...rest } = props;
  const handle = usePrimitive(separatorPrimitive, {
    ...(orientation === undefined ? {} : { orientation }),
    ...(decorative === undefined ? {} : { decorative }),
    ...(label === undefined ? {} : { label }),
  });
  return usePart<PrimitiveState>(
    handle as never,
    "root",
    hostProps(rest as Record<string, unknown>),
    render,
  );
}

export { SeparatorRoot, SeparatorSurface } from "./separator-parts";
export type { SeparatorRootProps } from "./separator-parts";
