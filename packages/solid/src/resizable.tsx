// The Solid wrapper for the resizable panel group, on the headless primitive.
//
// The primitive owns the percentage list, the pair limits, the separator ARIA
// range and both gestures. This file places the panels and separators, and
// hands the primitive the host's content by index.
//
// Solid components run once, so the host's props are read through an accessor:
// a panel list that changes re-seeds the primitive, and a class that changes
// updates the group element without recreating it.
//
// @stable — follows semver.

import { For, Show } from "solid-js";
import type { JSX } from "solid-js";
import { resizablePrimitive } from "@ui-kit/core/primitives/resizable";
import { resizableGroupExtent, resizablePrepareDrag, resizableReleaseDrag } from "@ui-kit/dom";
import type { PrimitiveResizableOptions } from "@ui-kit/core/primitives/resizable";
import type { Child, PrimitiveOptions, ResizablePanel } from "@ui-kit/core";
import { descriptionNodes, hostProps } from "./headless-props";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";

export type ResizableProps = {
  /** Axis the panels are laid out along. */
  direction?: "horizontal" | "vertical";
  /** The panels, in render order. At least two makes separators meaningful. */
  panels?: readonly ResizablePanel[];
  /** Refuses drags and key moves; the separators leave the tab path. */
  disabled?: boolean;
  /** Accessible name of the group. */
  label?: string;
  /** Reports the sizes, in percent, after a gesture commits. */
  onResize?: (sizes: number[]) => void;
  /** One entry per panel, by index: the panel's content. */
  children?: JSX.Element | readonly Child[];
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  id?: string;
  /** Replace the group's element. */
  render?: HeadlessPartRender<Record<string, unknown>>;
  ref?: unknown;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type ResizableHandle = HeadlessHandle<PrimitiveOptions, unknown, unknown>;

/**
 * The panels a host with none gave. A module-level array, not an inline `[]`:
 * the update effect resends options, and a fresh array would read as a change
 * on every run.
 */
const EMPTY_PANELS: readonly ResizablePanel[] = [];

/** The option names this wrapper owns; the rest are element props. */
const OWNED = ["direction", "panels", "disabled", "label", "onResize"] as const;

function isDescriptionChild(value: unknown): boolean {
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    value === null ||
    value === undefined ||
    value === false
  ) {
    return true;
  }
  return typeof value === "object" && "tag" in (value as Record<string, unknown>);
}

function isDescriptionList(value: unknown): value is readonly Child[] {
  return Array.isArray(value) && value.every(isDescriptionChild);
}

/** One panel: its own component, so its part is one hook. */
function PanelAt(props: {
  readonly handle: ResizableHandle;
  readonly index: number;
  readonly content: JSX.Element | undefined;
}): JSX.Element {
  return usePart(
    props.handle,
    "panel",
    () => (props.content === undefined ? {} : { children: props.content }),
    undefined,
    { index: props.index },
  );
}

/** One separator. */
function HandleAt(props: {
  readonly handle: ResizableHandle;
  readonly index: number;
}): JSX.Element {
  return usePart(props.handle, "handle", {}, undefined, { index: props.index });
}

export function Resizable(props: ResizableProps): JSX.Element {
  const handle = usePrimitive(resizablePrimitive, () => {
    const options: Partial<PrimitiveResizableOptions> = {
      direction: props.direction ?? "horizontal",
      panels: props.panels ?? EMPTY_PANELS,
      disabled: props.disabled === true,
      label: props.label ?? "",
      measureGroup: resizableGroupExtent,
      prepareDrag: resizablePrepareDrag,
      releaseDrag: resizableReleaseDrag,
    };
    if (props.onResize !== undefined) options.onResize = props.onResize;
    return options;
  });
  const presented = handle as unknown as ResizableHandle;

  // The host's content, one entry per panel, read when a panel is rendered
  // rather than at setup: a children getter may not have been resolved yet
  // when the component body runs.
  const content = (): readonly (JSX.Element | undefined)[] => {
    const given = props.children;
    if (given === undefined) return [];
    if (isDescriptionList(given)) {
      return given.map((child) => descriptionNodes([child]));
    }
    const nodes = given as JSX.Element;
    return Array.isArray(nodes) ? nodes : [nodes];
  };
  const panels = (): readonly ResizablePanel[] => props.panels ?? EMPTY_PANELS;

  // Built once, not inside the props accessor: the accessor re-runs on every
  // state change, and a fresh `<For>` each time would recreate the panels and
  // move the host's nodes into new elements.
  const view = (
    <For each={panels()}>
      {(_panel, index) => (
        <>
          <Show when={index() > 0}>
            <HandleAt handle={presented} index={index() - 1} />
          </Show>
          <PanelAt handle={presented} index={index()} content={content()[index()]} />
        </>
      )}
    </For>
  );

  return usePart(
    presented,
    "root",
    () => ({
      ...hostProps(props as Record<string, unknown>, OWNED),
      children: view,
    }),
    props.render,
  );
}

export { ResizableRoot, ResizablePanel, ResizableHandle, ResizableSurface } from "./resizable-parts";
