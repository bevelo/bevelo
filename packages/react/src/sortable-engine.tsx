/**
 * @stable
 */
import { Fragment, createElement, useEffect, useMemo, useRef } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { createController } from "./controller";
import type { RenderProp } from "./primitive";
import {
  SortableStrictRoot,
  SortableStrictInstructions,
  SortableStrictAnnouncer,
  SortableStrictHandle,
  SortableStrictItem,
} from "./sortable-strict";
import { useStrictSortableHandle } from "./sortable-strict";

// `SortableEngine` is the canonical sortable list, a facade over the strict
// composition: the flat props map onto `SortableStrictRoot` plus one
// `SortableStrictItem` per row. The strict primitive owns the drag, the aria
// wiring, the roving tab stop and the keyboard contract; the adapter binding owns
// every DOM effect; React owns every element. The markup is unchanged: a
// `role=list` root with the visually hidden instructions first and one
// `role=listitem` row per id, the handle glyph inside the row when `handle` is
// asked for.
//
// `ref` is the list element. The component's api (`order`, `activeId`, `overId`,
// `cancel`) is reached through a controller from `createSortableEngineController()`
// passed as the `controller` prop; the strict instance backs it.
//
// `frame` is accepted for source compatibility and no longer read: the motion is
// a declarative CSS transition, so there is no frame loop left to drive.

/** The handle's glyph, which the kernel cannot render: it has no children. */
const HANDLE_GLYPH = "\u28ff";

const EMPTY_ITEMS: readonly string[] = [];

export type SortableEngineOrientation = "vertical" | "horizontal";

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
  orientation?: SortableEngineOrientation | undefined;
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
  render?: RenderProp<Record<string, unknown>, Record<string, unknown>> | undefined;
  /** The list element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives the component's api (`order`, `activeId`, `overId`, `cancel`) while mounted. */
  controller?: Controller<SortableEngineApi>;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** The list renders its own rows; a host has no content slot here. */
  children?: never;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/**
 * The controller/announce bridge. Rendered inside the strict root so it can reach
 * the instance: the controller's api reads through it, and a host `announce`
 * callback sees each announcement as the token advances.
 */
function EngineBridge(props: {
  readonly controller?: Controller<SortableEngineApi> | undefined;
  readonly announce?: ((message: string) => void) | undefined;
}): null {
  const handle = useStrictSortableHandle();
  const instance = handle.instance;

  const api = useMemo<SortableEngineApi>(() => ({
    order: () => [...instance.api.order()],
    activeId: () => instance.get().activeId,
    overId: () => instance.get().overId,
    cancel: () => instance.api.cancel(),
  }), [instance]);
  useControllerAttach(props.controller as never, api as never);

  const announce = props.announce;
  const seen = useRef(-1);
  useEffect(() => {
    if (announce === undefined) return undefined;
    const publish = (): void => {
      const current = instance.get();
      if (current.announcementToken !== seen.current) {
        seen.current = current.announcementToken;
        if (current.announcement !== undefined && current.announcement !== "") {
          announce(current.announcement);
        }
      }
    };
    publish();
    return instance.subscribe(publish);
  }, [instance, announce]);

  return null;
}

export function SortableEngine(props: SortableEngineProps): ReactElement {
  const {
    items = EMPTY_ITEMS,
    onSortChange,
    orientation,
    activationDistance,
    autoScroll,
    handle = false,
    disabled,
    label,
    id,
    keyboardInstructions,
    animateGaps,
    gapDurationMs,
    frame: _frame,
    reducedMotion,
    announce,
    render,
    ref: hostRef,
    controller,
    className,
    style,
    children: _children,
    ...element
  } = props;

  const rows: ReactNode[] = [];
  for (const [index, rowId] of items.entries()) {
    rows.push(
      createElement(
        SortableStrictItem,
        { key: rowId, index },
        handle === true
          ? createElement(
              Fragment,
              null,
              createElement(SortableStrictHandle, { index }, HANDLE_GLYPH),
              rowId,
            )
          : rowId,
      ),
    );
  }

  return createElement(
    SortableStrictRoot,
    {
      items: [...items],
      ...(onSortChange === undefined ? {} : { onSortChange }),
      ...(orientation === undefined ? {} : { orientation }),
      ...(activationDistance === undefined ? {} : { activationDistance }),
      ...(autoScroll === undefined ? {} : { autoScroll }),
      ...(handle === false ? {} : { handleOnly: true }),
      ...(disabled === undefined ? {} : { disabled }),
      ...(label === undefined ? {} : { label }),
      ...(id === undefined ? {} : { id }),
      ...(keyboardInstructions === undefined ? {} : { keyboardInstructions }),
      ...(animateGaps === undefined ? {} : { animateGaps }),
      ...(gapDurationMs === undefined ? {} : { gapDurationMs }),
      ...(reducedMotion === undefined ? {} : { reducedMotion }),
      ...element,
      ...(className === undefined ? {} : { className }),
      ...(style === undefined ? {} : { style }),
      ...(render === undefined ? {} : { render: render as never }),
      ...(hostRef === undefined ? {} : { ref: hostRef }),
    },
    createElement(EngineBridge, { controller, ...(announce === undefined ? {} : { announce }) }),
    createElement(SortableStrictInstructions, null),
    announce === undefined ? createElement(SortableStrictAnnouncer, null) : null,
    ...rows,
  ) as ReactElement;
}

SortableEngine.displayName = "sortable-engine";

/** A controller for a `SortableEngine`: its api, once the list is mounted. */
export function createSortableEngineController(): Controller<SortableEngineApi> {
  return createController<SortableEngineApi>();
}
