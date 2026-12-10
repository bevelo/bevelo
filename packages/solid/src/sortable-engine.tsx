// The canonical sortable list on Solid, a facade over the strict composition:
// the flat props map onto `SortableStrictRoot` plus one `SortableStrictItem` per
// row. The strict primitive owns the drag, the aria wiring, the roving tab stop
// and the keyboard contract; the adapter binding owns every DOM effect; Solid
// owns every element. The markup: a `role=list` root with the
// visually hidden instructions first and one `role=listitem` row per id, the
// handle glyph inside the row when `handle` is asked for.
//
// `ref` is the list element. The imperative surface (`cancel`, `order`) is
// reached through the `controller` prop; the strict instance backs it.
//
// `frame` is accepted and ignored: the motion is a declarative CSS transition, so
// there is no frame loop to drive.
//
// @stable — follows semver.

import { For, createEffect, onCleanup, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import type { PrimitiveSortableStrictRootPartState } from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import type { HeadlessPartRender } from "./headless";
import {
  SortableStrictRoot,
  SortableStrictInstructions,
  SortableStrictAnnouncer,
  SortableStrictHandle,
  SortableStrictItem,
  useStrictSortableHandle,
} from "./sortable-strict";

/** The handle's glyph, which the kernel cannot render: it has no children. */
const HANDLE_GLYPH = "\u28ff";

const EMPTY_ITEMS: readonly string[] = [];

/** The api a controller receives. */
export interface SortableEngineApi {
  order(): string[];
  activeId(): string | undefined;
  overId(): string | undefined;
  cancel(): void;
}

export type SortableEngineProps = {
  /** The rows' ids, in the order to render them; the host owns this order. */
  items?: readonly string[];
  /** Called once per drag with the id order the drag settled on. */
  onSortChange?: ((ids: string[]) => void) | undefined;
  /** The axis the list runs along, and the axis a gap opens on. */
  orientation?: "vertical" | "horizontal" | undefined;
  /** Pointer travel, in pixels, that turns a press into a drag. */
  activationDistance?: number | undefined;
  /** Edge scrolling while a drag is in flight. */
  autoScroll?: boolean | undefined;
  /** Drag only from each row's handle element. */
  handle?: boolean | undefined;
  disabled?: boolean | undefined;
  /** Accessible name for the list. */
  label?: string | undefined;
  /** Id prefix for the instructions element; generated when absent. */
  id?: string | undefined;
  /** The keyboard contract announced through aria-describedby. */
  keyboardInstructions?: string | undefined;
  /** Whether the rows a drag displaces animate to their new slots. */
  animateGaps?: boolean | undefined;
  /** How long a gap closing takes, in milliseconds. 0 means instant. */
  gapDurationMs?: number | undefined;
  /** Accepted for compatibility; the motion is declarative and no frame source is read. */
  frame?: unknown;
  /** Overrides the platform's reduced-motion answer. */
  reducedMotion?: boolean | undefined;
  /** Where a keyboard move is announced. Defaults to the list's own live region. */
  announce?: ((message: string) => void) | undefined;
  /** Replace the list's element. It receives the part's props and state. */
  render?: HeadlessPartRender<PrimitiveSortableStrictRootPartState> | undefined;
  /** The list element. A function or a `{ current }` box. */
  ref?: unknown;
  /** Receives the component's api (`order`, `activeId`, `overId`, `cancel`) while mounted. */
  controller?: Controller<SortableEngineApi>;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  /** The list renders its own rows; a host has no content slot here. */
  children?: never;
} & {
  [key: `data-${string}`]: string | number | boolean | undefined;
  [key: `aria-${string}`]: string | number | boolean | undefined;
};

/**
 * The controller/announce bridge. Rendered inside the strict root so it can
 * reach the instance: the controller's api reads through it, and a host
 * `announce` callback sees each announcement as the token advances.
 */
function EngineBridge(props: {
  readonly controller?: Controller<SortableEngineApi> | undefined;
  readonly announce?: ((message: string) => void) | undefined;
}): null {
  const handle = useStrictSortableHandle();
  const instance = handle.instance;
  const api: SortableEngineApi = {
    order: () => [...instance.api.order()],
    activeId: () => instance.get().activeId,
    overId: () => instance.get().overId,
    cancel: () => instance.api.cancel(),
  };
  useControllerAttach(props.controller, api);

  let seen = -1;
  createEffect(() => {
    const announce = props.announce;
    if (announce === undefined) return;
    const publish = (): void => {
      const current = instance.get();
      if (current.announcementToken !== seen) {
        seen = current.announcementToken;
        if (current.announcement !== undefined && current.announcement !== "") {
          announce(current.announcement);
        }
      }
    };
    publish();
    const stop = instance.subscribe(publish);
    onCleanup(stop);
  });

  return null;
}

export function SortableEngine(props: SortableEngineProps): JSX.Element {
  const [local, element] = splitProps(props, [
    "items",
    "onSortChange",
    "orientation",
    "activationDistance",
    "autoScroll",
    "handle",
    "disabled",
    "label",
    "id",
    "keyboardInstructions",
    "animateGaps",
    "gapDurationMs",
    "frame",
    "reducedMotion",
    "announce",
    "render",
    "ref",
    "controller",
    "children",
  ]);
  const items = (): readonly string[] => local.items ?? EMPTY_ITEMS;

  return (
    <SortableStrictRoot
      items={[...items()]}
      onSortChange={local.onSortChange}
      orientation={local.orientation}
      activationDistance={local.activationDistance}
      autoScroll={local.autoScroll}
      handleOnly={local.handle === true ? true : undefined}
      disabled={local.disabled}
      label={local.label}
      id={local.id}
      keyboardInstructions={local.keyboardInstructions}
      animateGaps={local.animateGaps}
      gapDurationMs={local.gapDurationMs}
      reducedMotion={local.reducedMotion}
      {...element}
      render={local.render}
      ref={local.ref}
    >
      <EngineBridge controller={local.controller} announce={local.announce} />
      <SortableStrictInstructions />
      {local.announce === undefined ? <SortableStrictAnnouncer /> : null}
      <For each={items()}>
        {(rowId, index) => (
          <SortableStrictItem index={index()}>
            {local.handle === true
              ? [<SortableStrictHandle index={index()}>{HANDLE_GLYPH}</SortableStrictHandle>, rowId]
              : rowId}
          </SortableStrictItem>
        )}
      </For>
    </SortableStrictRoot>
  );
}

/** A controller for a `SortableEngine`: its api, once the list is mounted. */
export function createSortableEngineController(): Controller<SortableEngineApi> {
  return createController<SortableEngineApi>();
}
