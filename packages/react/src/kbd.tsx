// A keyboard key, or a chord of keys — the headless path.
//
// The primitive owns the attributes and the parts; React owns every element.
// `Kbd` renders the root `<kbd>` with the chord inside it, one `<kbd>` per key
// and a decorative `<span>` between them, which is the markup the view-based
// component rendered. Nothing is wrapped in a container: a kbd is the archetypal
// inline component, and a `<div>` inside a `<p>` is invalid HTML.
//
// Keys are text (`keys`, or `label` for one key), never markup. A host that
// wants an icon in a keycap passes it as `children`, and loses the chord form —
// the documented behaviour of the view-based wrapper.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { createElement } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { kbdPrimitive } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

export type KbdProps = {
  /** A single key label, used when no keys are given. */
  label?: string;
  /** The keys of a chord, in reading order. Blank keys are dropped. */
  keys?: readonly string[];
  /** What sits between two keys of a chord; decorative. */
  separator?: string;
  size?: "sm" | "md";
  className?: string;
  style?: CSSProperties;
  id?: string;
  /** Replaces the root element with the host's own. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState>;
  /** Inside a keycap; using it drops the chord form. */
  children?: ReactNode;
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

/** One key of a chord, addressed by its position in the primitive. */
function ChordKey(props: { handle: unknown; index: number; children: string }): ReactNode {
  return usePart(props.handle as never, "key", { children: props.children }, undefined, {
    index: props.index,
  });
}

/** The decorative separator before a key of a chord. */
function ChordSeparator(props: {
  handle: unknown;
  index: number;
  children: string;
}): ReactNode {
  return usePart(props.handle as never, "separator", { children: props.children }, undefined, {
    index: props.index,
  });
}

export function Kbd(props: KbdProps): ReactNode {
  const { label, keys, separator, size, children, render, ...rest } = props;
  const handle = usePrimitive(kbdPrimitive, {
    ...(label === undefined ? {} : { label }),
    ...(keys === undefined ? {} : { keys }),
    ...(separator === undefined ? {} : { separator }),
    ...(size === undefined ? {} : { size }),
  });
  const state = handle.state as {
    label?: string;
    keys?: readonly string[];
    separator?: string;
  };
  const chordKeys = state.keys ?? [];
  const chordSeparator = state.separator ?? "+";

  let content: ReactNode;
  if (children !== undefined) {
    content = children;
  } else if (chordKeys.length === 0) {
    content = state.label === "" ? undefined : state.label;
  } else {
    const nodes: ReactNode[] = [];
    chordKeys.forEach((key, index) => {
      if (index > 0) {
        nodes.push(
          createElement(ChordSeparator, {
            key: "sep-" + String(index),
            handle,
            index,
            children: chordSeparator,
          }),
        );
      }
      nodes.push(
        createElement(ChordKey, {
          key: "key-" + String(index),
          handle,
          index,
          children: key,
        }),
      );
    });
    content = nodes;
  }

  return usePart<PrimitiveState>(
    handle as never,
    "root",
    { ...hostProps(rest as Record<string, unknown>), children: content },
    render,
  );
}

/** Props for `Kbd`. */
export { KbdRoot, KbdKey } from "./kbd-parts";
export type { KbdRootProps } from "./kbd-parts";
