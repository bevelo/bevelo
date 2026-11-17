/**
 * @stable
 */
import { button } from "@ui-kit/core";
import { createReactComponent, hostChannelProps } from "./component";
import type { PropsOfComponent } from "./component";
import type { ReactNode } from "react";
import { usePart, usePrimitive } from "./primitive";

/**
 * `onClick` is the canonical schema name; the kit's older `onPress` still works as an alias.
 *
 * The schema names the event once (@ui-kit/core's ./event-names) and core folds
 * the alias onto it, so the wrapper needs no event map: a host writes either
 * name and gets one call per gesture.
 */
export const Button = createReactComponent(button);

/** Props for `Button`, including the alias prop. */
export type ButtonProps = PropsOfComponent<typeof Button>;

/**
 * A button that renders one element, for placement inside a sentence or an inline
 * toolbar.
 *
 * The wrapper `Button` renders `<div><button>…</button></div>` because a button
 * offers a content slot and only the container path can portal host JSX into it.
 * That container is invalid inside a `<p>` and adds a node to every flex row. This
 * surface gives that up for the single node: it takes text and description
 * children, not JSX.
 *
 * The press behaviour is the component's own — the same machine, the same
 * `onClick`/`onPress` alias, the same pending state — because `usePart("root")`
 * renders the element the instance describes, listeners included.
 */
export function InlineButton(props: ButtonProps): ReactNode {
  const handle = usePrimitive(button, props as never);
  return usePart("root", handle, hostChannelProps(props as unknown as Record<string, unknown>) as never);
}
