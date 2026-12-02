// A keyboard key, or a chord of keys — the Solid headless path.
//
// The primitive owns the attributes and the parts; Solid owns every element.
// `Kbd` renders the root `<kbd>` with the chord inside it, one `<kbd>` per key
// and a decorative `<span>` between them, which is the markup the other adapters
// render. No container: a kbd sits in running text.
//
// Keys are reactive: the chord is an `<Index>` over the primitive's normalised
// keys, so a host that changes `keys` updates the row in place instead of
// recreating the component. Each row reads its key text through an accessor, so
// the text node follows the prop.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { Index, Show, children, splitProps } from "solid-js";
import type { Accessor, JSX } from "solid-js";
import { kbdPrimitive } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";

export type KbdProps = {
  /** A single key label, used when no keys are given. */
  label?: string;
  /** The keys of a chord, in reading order. Blank keys are dropped. */
  keys?: readonly string[];
  /** What sits between two keys of a chord; decorative. */
  separator?: string;
  size?: "sm" | "md";
  class?: string;
  style?: JSX.CSSProperties | string;
  id?: string;
  /** Inside a keycap; using it drops the chord form. */
  children?: JSX.Element;
  ref?: unknown;
} & Record<`data-${string}`, string | number | boolean | undefined>;

/** One key of a chord, addressed by its position in the primitive. */
function ChordKey(props: {
  handle: unknown;
  index: number;
  text: Accessor<string>;
}): JSX.Element {
  return usePart(
    props.handle as never,
    "key",
    () => ({ children: <>{props.text()}</> }),
    undefined,
    { index: props.index },
  );
}

/** The decorative separator before a key of a chord. */
function ChordSeparator(props: {
  handle: unknown;
  index: number;
  text: Accessor<string>;
}): JSX.Element {
  return usePart(
    props.handle as never,
    "separator",
    () => ({ children: <>{props.text()}</> }),
    undefined,
    { index: props.index },
  );
}

export function Kbd(props: KbdProps): JSX.Element {
  const [options, element] = splitProps(props, [
    "label",
    "keys",
    "separator",
    "size",
    "children",
  ]);
  const handle = usePrimitive(kbdPrimitive, () => ({
    ...(options.label === undefined ? {} : { label: options.label }),
    ...(options.keys === undefined ? {} : { keys: options.keys }),
    ...(options.separator === undefined ? {} : { separator: options.separator }),
    ...(options.size === undefined ? {} : { size: options.size }),
  }));
  const state = () =>
    handle.state() as {
      label?: string;
      keys?: readonly string[];
      separator?: string;
    };
  const hostChildren = children(() => options.children);

  const chord = (): JSX.Element => (
    <Index each={state().keys ?? []}>
      {(key, index) => (
        <>
          <Show when={index > 0}>
            <ChordSeparator
              handle={handle}
              index={index}
              text={() => state().separator ?? "+"}
            />
          </Show>
          <ChordKey handle={handle} index={index} text={key} />
        </>
      )}
    </Index>
  );

  return usePart(handle as never, "root", () => ({
    ...(element as Record<string, unknown>),
    children: (
      <Show
        when={hostChildren() !== undefined}
        fallback={
          <Show when={(state().keys?.length ?? 0) > 0} fallback={<>{state().label ?? ""}</>}>
            {chord()}
          </Show>
        }
      >
        {hostChildren()}
      </Show>
    ),
  }));
}
