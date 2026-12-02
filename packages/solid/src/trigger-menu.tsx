// The Solid adapter for the trigger-menu primitive.
//
// `triggerMenuPrimitive` owns the trigger's contract — the open value the panel
// reports, what a press decides, the id, the disabled rule and the focus-return
// rule — and the real `Menu` component hosts the panel. The headless answer to
// the view-based wrapper's "mount a menu instance into a host div": both
// components exist, neither duplicates the other.
//
// Escape is a layer dismissal handled by the platform, so a capture-phase
// listener marks the close as one the trigger asked for, just before that
// happens; a close by selection marks it in the panel's `onSelect`; an outside
// press does not.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { createEffect, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import type { Placement, Schedule } from "@bevelo/core";
import { triggerMenuPrimitive } from "@bevelo/core/primitives/trigger-menu";
import type {
  PrimitiveTriggerMenuOptions,
  PrimitiveTriggerMenuRequest,
} from "@bevelo/core/primitives/trigger-menu";
import type { PrimitiveMenuItem, PrimitiveMenuOpenReason } from "@bevelo/core/primitives/menu";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { Menu } from "./menu";
import type { MenuHandle } from "./menu";

/** Host props with a lazy `children` getter, so reading attributes never builds them. */
function lazyHost(
  attrs: Record<string, unknown>,
  children: () => unknown,
): Record<string, unknown> {
  const host: Record<string, unknown> = { ...attrs };
  Object.defineProperty(host, "children", {
    enumerable: true,
    configurable: true,
    get: children,
  });
  return host;
}

/** Creates a value once, however many times the getter is read. */
function once<Value>(create: () => Value): () => Value {
  let cached: { value: Value } | undefined;
  return () => (cached ??= { value: create() }).value;
}

/** The root part's state, as a render function sees it. */
// Shared with every omitting render: the kernel diffs payloads by identity,
// so a fresh fallback array would resynchronize state every pass.
const EMPTY_ITEMS: readonly never[] = [];

export interface TriggerMenuPartState {
  readonly open: boolean;
  readonly disabled: boolean;
  readonly state: "open" | "closed";
}

/** The public imperative surface, the same shape the view-based wrapper had. */
export interface TriggerMenuInstance {
  open(): void;
  close(): void;
  toggle(): void;
  isOpen(): boolean;
  menu(): MenuHandle | null;
  focus(): void;
}

export interface TriggerMenuHandle {
  readonly api: TriggerMenuInstance;
  readonly element: HTMLElement | null;
}

export type TriggerMenuProps = {
  triggerLabel?: string | undefined;
  items?: readonly PrimitiveMenuItem[] | undefined;
  placement?: Placement | undefined;
  label?: string | undefined;
  onSelect?: ((id: string) => void) | undefined;
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  closeOnSelect?: boolean | undefined;
  hoverDelay?: number | undefined;
  schedule?: Schedule | undefined;
  disabled?: boolean | undefined;
  id?: string | undefined;
  class?: string | undefined;
  className?: string | undefined;
  style?: JSX.CSSProperties | string | undefined;
  ref?: unknown;
  children?: JSX.Element | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type TriggerHandleInternals = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

const OPTION_KEYS = [
  "triggerLabel",
  "items",
  "placement",
  "label",
  "onSelect",
  "open",
  "defaultOpen",
  "onOpenChange",
  "closeOnSelect",
  "hoverDelay",
  "schedule",
  "disabled",
  "id",
  "class",
  "className",
  "style",
  "ref",
  "children",
] as const;

export function TriggerMenu(props: TriggerMenuProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  let buttonElement: HTMLButtonElement | null = null;
  let menuHandle: MenuHandle | null = null;

  const requestToggle = (request: PrimitiveTriggerMenuRequest): void => {
    if (request === "open") {
      menuHandle?.api.open();
      return;
    }
    menuHandle?.api.close();
  };

  const options = (): Partial<PrimitiveTriggerMenuOptions> => {
    const out: Record<string, unknown> = {
      triggerLabel: local.triggerLabel ?? "Menu",
      items: local.items ?? EMPTY_ITEMS,
      requestToggle,
    };
    if (local.placement !== undefined) out["placement"] = local.placement;
    if (local.label !== undefined && local.label !== "") out["label"] = local.label;
    if (local.open !== undefined) out["open"] = local.open;
    if (local.defaultOpen !== undefined) out["defaultOpen"] = local.defaultOpen;
    if (local.closeOnSelect !== undefined) out["closeOnSelect"] = local.closeOnSelect;
    if (local.hoverDelay !== undefined) out["hoverDelay"] = local.hoverDelay;
    if (local.schedule !== undefined) out["schedule"] = local.schedule;
    if (local.disabled !== undefined) out["disabled"] = local.disabled;
    if (local.id !== undefined) out["id"] = local.id;
    return out as Partial<PrimitiveTriggerMenuOptions>;
  };

  const handle = usePrimitive(triggerMenuPrimitive, options);
  const api = handle.api;

  const openChange = (next: boolean, _reason?: PrimitiveMenuOpenReason): void => {
    const shouldFocus = api.observeOpen(next);
    local.onOpenChange?.(next);
    if (!next && shouldFocus) {
      buttonElement?.focus();
    }
  };

  const select = (selected: string): void => {
    // A command chosen from the trigger returns focus there when the panel
    // closes.
    api.markReturnFocus();
    local.onSelect?.(selected);
  };

  const triggerApi: TriggerMenuInstance = {
    open(): void {
      if (local.disabled === true) {
        return;
      }
      menuHandle?.api.open();
    },
    close(): void {
      if (!api.isOpen()) {
        return;
      }
      api.markReturnFocus();
      menuHandle?.api.close();
    },
    toggle(): void {
      api.toggle();
    },
    isOpen(): boolean {
      return api.isOpen();
    },
    menu(): MenuHandle | null {
      return menuHandle;
    },
    focus(): void {
      buttonElement?.focus();
    },
  };

  createEffect(() => {
    const host = local.ref;
    if (host === undefined || host === null) {
      return;
    }
    const value: TriggerMenuHandle = { api: triggerApi, element: rootElement };
    if (typeof host === "function") {
      (host as (handle: TriggerMenuHandle) => void)(value);
      return;
    }
    (host as { current: TriggerMenuHandle | null }).current = value;
  });

  const panelLabel = local.label === undefined || local.label === ""
    ? local.triggerLabel ?? "Menu"
    : local.label;

  // Created once: an expression inside a children getter is re-read on every
  // reactive flush, and each read would create a second Menu (whose portal would
  // appear beside the first).
  let composed: JSX.Element | undefined;
  const children = (): JSX.Element =>
    (composed ??= [
      usePart(handle as unknown as TriggerHandleInternals, "trigger", {
        ref: (node: HTMLElement | null) => {
          buttonElement = node instanceof HTMLButtonElement ? node : null;
        },
        children: local.triggerLabel ?? "Menu",
      }),
      usePart(handle as unknown as TriggerHandleInternals, "menu-host"),
      <Menu
        ref={(next: MenuHandle | null) => {
          menuHandle = next;
        }}
        anchor={() => buttonElement ?? undefined}
        items={local.items}
        placement={local.placement}
        label={panelLabel}
        open={local.open}
        defaultOpen={local.defaultOpen}
        closeOnSelect={local.closeOnSelect}
        hoverDelay={local.hoverDelay}
        schedule={local.schedule}
        onSelect={select}
        onOpenChange={openChange}
      />,
    ] as unknown as JSX.Element);

  let rootElement: HTMLElement | null = null;
  return usePart(
    handle as unknown as TriggerHandleInternals,
    "root",
    () =>
      lazyHost(
        {
          ...element,
          ref: (node: HTMLElement | null) => {
            rootElement = node;
          },
        },
        once(children),
      ),
  );
}
