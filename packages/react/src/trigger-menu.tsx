// A trigger button that opens a menu: the three lines most hosts were writing.
//
// This is a composition, not a second implementation. `triggerMenuPrimitive`
// owns the trigger's contract — the open value the panel reports, the decision a
// press makes, the id, the disabled rule and the focus-return rule — and the
// real `Menu` component hosts the panel. That is the headless answer to the
// view-based wrapper's "mount a menu instance into a host div": both components
// exist, neither duplicates the other, and every option a host can pass to the
// panel it can pass here.
//
// Two behaviours are worth naming, because they are the ones the old wrapper got
// right and a naive composition would lose:
//
// - **Escape returns focus to the trigger.** The panel is a layer, so the
//   platform's Escape listener is what closes it; a capture-phase listener here
//   marks the close as "ours" just before that happens. A close by selection
//   marks it in the panel's `onSelect`; an outside press does not, because the
//   pointer already went somewhere else.
// - **A disabled trigger never opens, but always closes.** The policy lives in
//   the primitive's `toggle()`.
//
// The panel is portalled to the layer root, so it is not a DOM child of this
// wrapper (the view-based component moved it into `[data-menu-host]` after
// portalling it). The hook element is still rendered, because it is part of the
// component's markup contract.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { createElement, Fragment, useCallback, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import type { Placement, Schedule } from "@ui-kit/core";
import { triggerMenuPrimitive } from "@ui-kit/core/primitives/trigger-menu";
import type {
  PrimitiveTriggerMenuOptions,
  PrimitiveTriggerMenuRequest,
} from "@ui-kit/core/primitives/trigger-menu";
import type { PrimitiveMenuItem } from "@ui-kit/core/primitives/menu";
import type { ChangeDetails } from "@ui-kit/core";
import type { PartElementProps, RenderProp } from "./primitive";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { Menu, createMenuController } from "./menu";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";

/** The root part's state, as a render function sees it. */
// Shared with every omitting render: the kernel diffs payloads by identity,
// so a fresh fallback array would resynchronize state every pass.
const EMPTY_ITEMS: readonly never[] = [];

export interface TriggerMenuPartState {
  readonly open: boolean;
  readonly disabled: boolean;
  readonly state: "open" | "closed";
}

/** The imperative surface a `TriggerMenu` controller carries. */
export interface TriggerMenuApi {
  /** Opens the panel. */
  open(): void;
  /** Closes the panel and every open submenu. */
  close(): void;
  /** Opens a closed panel, or closes an open one. */
  toggle(): void;
  /** Whether the panel is on screen right now. */
  isOpen(): boolean;
  /** Moves focus back to the trigger. */
  focus(): void;
}

export type TriggerMenuProps = {
  /** Visible text of the button. */
  triggerLabel?: string | undefined;
  /** Commands, separators, groups and submenus, passed to the hosted menu. */
  items?: readonly PrimitiveMenuItem[] | undefined;
  /** Preferred side for the panel; flips when there is no room. */
  placement?: Placement | undefined;
  /** Accessible name of the panel; defaults to the trigger label. */
  label?: string | undefined;
  /** Reports an activated item by id. */
  onSelect?: ((id: string) => void) | undefined;
  /** The host's value. A present value makes the trigger controlled. */
  open?: boolean | undefined;
  /** What is open when the host does not control it. */
  defaultOpen?: boolean | undefined;
  /** Reported whenever the open value changes. */
  onOpenChange?: ((open: boolean, details: ChangeDetails<string>) => void) | undefined;
  /** Whether choosing a command closes the panel. */
  closeOnSelect?: boolean | undefined;
  /** How long a hover waits before a submenu opens, in milliseconds. */
  hoverDelay?: number | undefined;
  /** The clock hover intent and typeahead run on. */
  schedule?: Schedule | undefined;
  /** A disabled trigger is announced but never opens the panel. */
  disabled?: boolean | undefined;
  /** The trigger button's id; generated when absent. */
  id?: string | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  render?: RenderProp<
    PartElementProps<TriggerMenuPartState>,
    TriggerMenuPartState
  > | undefined;
  /** Receives the wrapper element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives the trigger's api while mounted. */
  controller?: Controller<TriggerMenuApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type TriggerHandleInternals = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

export function TriggerMenu(props: TriggerMenuProps): ReactElement {
  const {
    triggerLabel = "Menu",
    items,
    placement,
    label = "",
    onSelect,
    open,
    defaultOpen,
    onOpenChange,
    closeOnSelect,
    hoverDelay,
    schedule,
    disabled,
    id,
    className,
    style,
    render,
    ref: hostRef,
    controller,
    ...element
  } = props;

  const buttonElement = useRef<HTMLButtonElement | null>(null);
  // The panel this trigger opens. Held by the component, not exposed to the host.
  const [menu] = useState(createMenuController);

  const requestRef = useRef<(request: PrimitiveTriggerMenuRequest) => void>(() => {});
  requestRef.current = (request) => {
    if (request === "open") {
      menu.open();
      return;
    }
    menu.close();
  };
  const requestToggle = useCallback((request: PrimitiveTriggerMenuRequest) => {
    requestRef.current(request);
  }, []);

  const options: Record<string, unknown> = {
    triggerLabel,
    items: items ?? EMPTY_ITEMS,
    requestToggle,
  };
  if (placement !== undefined) options["placement"] = placement;
  if (label !== "") options["label"] = label;
  if (open !== undefined) options["open"] = open;
  if (defaultOpen !== undefined) options["defaultOpen"] = defaultOpen;
  if (closeOnSelect !== undefined) options["closeOnSelect"] = closeOnSelect;
  if (hoverDelay !== undefined) options["hoverDelay"] = hoverDelay;
  if (schedule !== undefined) options["schedule"] = schedule;
  if (disabled !== undefined) options["disabled"] = disabled;
  if (id !== undefined) options["id"] = id;

  const handle = usePrimitive(
    triggerMenuPrimitive,
    options as Partial<PrimitiveTriggerMenuOptions>,
  );
  const api = handle.api;
  const controllerApi = useMemo<TriggerMenuApi>(
    () => ({
      open: () => menu.open(),
      close: () => menu.close(),
      toggle: () => {
        if (menu.isOpen()) {
          menu.close();
        } else {
          menu.open();
        }
      },
      isOpen: () => menu.isOpen(),
      focus: () => buttonElement.current?.focus(),
    }),
    [menu],
  );
  useControllerAttach(controller, controllerApi);

  const openChange = useCallback(
    (next: boolean, details: ChangeDetails<string>) => {
      const shouldFocus = api.observeOpen(next);
      onOpenChange?.(next, details);
      if (!next && shouldFocus) {
        buttonElement.current?.focus();
      }
    },
    [api, onOpenChange],
  );

  const select = useCallback(
    (selected: string) => {
      // A command chosen from the trigger returns focus there when the panel
      // closes.
      api.markReturnFocus();
      onSelect?.(selected);
    },
    [api, onSelect],
  );

  const panelLabel = label === "" ? triggerLabel : label;
  const panel = createElement(Menu, {
    controller: menu,
    anchor: () => buttonElement.current ?? undefined,
    items,
    placement,
    label: panelLabel,
    open,
    defaultOpen,
    closeOnSelect,
    hoverDelay,
    schedule,
    onSelect: select,
    onOpenChange: openChange,
  });

  const triggerPart = usePart(handle, "trigger", {
    ref: (node: HTMLElement | null) => {
      buttonElement.current = node instanceof HTMLButtonElement ? node : null;
    },
    children: triggerLabel,
  });
  const hostPart = usePart(handle, "menu-host");

  return usePart(
    handle as unknown as TriggerHandleInternals,
    "root",
    {
      ...element,
      className,
      style,
      ref: hostRef,
      children: createElement(
        Fragment,
        null,
        triggerPart as ReactNode,
        hostPart as ReactNode,
        panel as ReactNode,
      ),
    },
    render as never,
  ) as ReactElement;
}

TriggerMenu.displayName = "trigger-menu";

/** A controller for a `TriggerMenu`: its open state and focus, while mounted. */
export function createTriggerMenuController(): Controller<TriggerMenuApi> {
  return createController<TriggerMenuApi>();
}
