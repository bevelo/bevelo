// Anchored overlays: the positioning engine plus the overlay components and
// imperative overlay host (`OverlayHost`, `createOverlays`).
//
// @stable — follows semver.
import { createElement, useLayoutEffect, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { AlertDialog } from "./alert-dialog";
import { ToastRegion, type ToastRegionProps } from "./toast";

export {
  computePosition,
  DEFAULT_OFFSET,
  DEFAULT_PADDING,
  PLACEMENTS,
  positionElement,
} from "@bevelo/core/engines/positioning";
export type {
  Alignment,
  ComputedPosition,
  ComputePositionInput,
  Placement,
  PositionBinding,
  PositionElementOptions,
  Rect,
  Side,
} from "@bevelo/core/engines/positioning";
export { Popover, PopoverContent, PopoverTrigger } from "./popover";
export type { PopoverContentProps, PopoverProps, PopoverTriggerProps } from "./popover";
export { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";
export type { TooltipContentProps, TooltipProps, TooltipTriggerProps } from "./tooltip";
export { HoverCard } from "./hover-card";
export type { HoverCardProps } from "./hover-card";

/** One entry registered in an overlays registry. */
export interface OverlayEntry<Data = unknown> {
  readonly id: string;
  readonly type: "toaster" | "confirm" | (string & {});
  readonly data: Data;
}

/** Shared registry coordinating imperative overlays such as toast() and confirm(). */
export interface Overlays {
  subscribe(listener: () => void): () => void;
  entries(): readonly OverlayEntry<unknown>[];
  add<Data = unknown>(
    type: OverlayEntry["type"],
    data: Data,
    id?: string,
  ): () => void;
  remove(id: string): void;
  hasHost(): boolean;
  attachHost(): () => void;
}

const NO_ENTRIES: readonly OverlayEntry<unknown>[] = [];

/** Creates an isolated overlay registry for imperative toast() and confirm() hosts. */
export function createOverlays(): Overlays {
  let list: OverlayEntry<unknown>[] = [];
  let seq = 0;
  let hosts = 0;
  const listeners = new Set<() => void>();
  const notify = () => {
    listeners.forEach((l) => l());
  };

  const remove = (id: string) => {
    const next = list.filter((entry) => entry.id !== id);
    if (next.length !== list.length) {
      list = next;
      notify();
    }
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    entries: () => list,
    add(type, data, customId) {
      const id = customId ?? `overlay-${++seq}`;
      const filtered = list.filter((e) => e.id !== id);
      list = [...filtered, { id, type, data }];
      notify();
      return () => remove(id);
    },
    remove,
    hasHost: () => hosts > 0,
    attachHost() {
      hosts += 1;
      return () => {
        hosts = Math.max(0, hosts - 1);
      };
    },
  };
}

/** Default singleton overlay registry shared across the application. */
export const sharedOverlays: Overlays = createOverlays();
export const overlays = sharedOverlays;

/** Props for `OverlayHost`. */
export interface OverlayHostProps {
  readonly overlays?: Overlays | undefined;
  readonly toast?: Omit<ToastRegionProps, "toaster"> | undefined;
  readonly renderEntry?: ((entry: OverlayEntry<unknown>) => ReactNode) | undefined;
}

/** Renders imperative overlays pushed into `overlays` (or the shared registry). */
export function OverlayHost({
  overlays = sharedOverlays,
  toast,
  renderEntry,
}: OverlayHostProps): ReactNode {
  const entries = useSyncExternalStore(
    overlays.subscribe,
    overlays.entries,
    () => NO_ENTRIES,
  );
  useLayoutEffect(() => overlays.attachHost(), [overlays]);
  return entries.map((entry) => {
    if (renderEntry !== undefined) {
      return renderEntry(entry);
    }
    if (entry.type === "toaster" && entry.data && typeof entry.data === "object" && "toaster" in entry.data) {
      const { toaster } = entry.data as { toaster: ToastRegionProps["toaster"] };
      return createElement(ToastRegion, { key: entry.id, ...toast, toaster });
    }
    if (entry.type === "confirm" && entry.data && typeof entry.data === "object") {
      const data = entry.data as {
        question?: { title?: string; description?: string; confirmLabel?: string; cancelLabel?: string };
        onConfirm?: () => void;
        onCancel?: () => void;
      };
      return createElement(AlertDialog, {
        key: entry.id,
        defaultOpen: true,
        label: data.question?.title,
        description: data.question?.description,
        confirmLabel: data.question?.confirmLabel,
        cancelLabel: data.question?.cancelLabel,
        onConfirm: data.onConfirm,
        onCancel: data.onCancel,
      });
    }
    return null;
  });
}
