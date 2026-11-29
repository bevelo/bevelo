// A context menu, on the headless kernel: the point a host named and the
// zero-sized anchor a panel positions against.
//
// The gestures are not here, and neither is the panel. Right-click, long press
// and Shift+F10 belong to menu's `contextTrigger`; the panel, its items, its
// layers and its focus contract belong to ./menu. What this module adds is the
// other half: a point that a host names from code no DOM area owns — a canvas, a
// row handler, a keyboard command, a shell's native menu callback — and the
// markup that turns it into an anchor (`span` with a fixed position) plus the
// host element the panel is placed beside.
//
// The adapter composes this primitive with ./menu's: `api.attach()` gives this
// api the panel it drives, so `openAt(x, y)` moves the anchor and opens the
// panel in one call, exactly as the view-based component did by mounting a menu
// instance into its host element.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import type { Placement } from "../engines/positioning";
import type {
  PrimitiveMenuItem,
  PrimitiveMenuOpenReason,
} from "./menu";
import type { Schedule } from "./tooltip";

/** The slice of a hosted menu this component drives. */
export interface PrimitiveContextMenuHost {
  open(reason?: PrimitiveMenuOpenReason): void;
  close(): void;
  isOpen(): boolean;
}

export type PrimitiveContextMenuOptions = {
  /** Where the panel opens, in viewport pixels. */
  x?: number;
  y?: number;
  items?: readonly PrimitiveMenuItem[];
  /** The panel's accessible name. Reserved: the hosted menu reads it. */
  label?: string;
  placement?: Placement;
  /** The host's value. A present value makes the panel controlled. */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  onSelect?: (id: string) => void;
  closeOnSelect?: boolean;
  hoverDelay?: number;
  schedule?: Schedule;
  /** Host children, reserved so a composition root does not write them onto the
   * element. The kernel renders none. */
  children?: unknown;
};

export type PrimitiveContextMenuState = {
  x: number;
  y: number;
  /** The last value a hosted panel reported, for `isOpen()` before one exists. */
  open: boolean;
};

export type PrimitiveContextMenuApi = {
  /** Moves the anchor to the point and opens the panel there. */
  openAt(x: number, y: number): void;
  /** Closes the hosted panel, leaving the point where it is. */
  close(): void;
  /** What is on screen right now, controlled prop and hosted panel included. */
  isOpen(): boolean;
  /** The point the anchor is at. */
  point(): { x: number; y: number };
  /**
   * Moves the anchor without opening anything. The adapter calls this when the
   * host's `x`/`y` props change, rather than folding them in `sync`: a point
   * `openAt` moved must survive a re-render that re-sends the same props.
   */
  setPoint(x: number, y: number): void;
  /** Records the hosted panel's open value (the adapter mirrors it). */
  setOpen(open: boolean): void;
  /**
   * Gives this api the panel it drives. The adapter owns the panel's primitive
   * instance, so it is the adapter that attaches and detaches it.
   */
  attach(host: PrimitiveContextMenuHost): () => void;
};

export const contextMenuPrimitive = definePrimitive<
  PrimitiveContextMenuOptions,
  PrimitiveContextMenuState,
  PrimitiveContextMenuApi
>({
  name: "context-menu",
  defaults: {
    x: 0,
    y: 0,
    placement: "bottom-start",
    label: "",
    defaultOpen: false,
    closeOnSelect: true,
    hoverDelay: 120,
  },
  options: {
    x: "number",
    y: "number",
    items: "value",
    label: "string",
    placement: "string",
    open: "boolean",
    defaultOpen: "boolean",
    onOpenChange: "callback",
    onSelect: "callback",
    closeOnSelect: "boolean",
    hoverDelay: "number",
    schedule: "value",
    children: "value",
  },
  state: (options) => ({
    x: options.x ?? 0,
    y: options.y ?? 0,
    open: options.open ?? options.defaultOpen === true,
  }),
  api: ({ get, set, options }) => {
    let host: PrimitiveContextMenuHost | undefined;
    return {
      openAt(x, y): void {
        set({ x, y });
        host?.open("context-menu");
      },
      close(): void {
        host?.close();
      },
      isOpen(): boolean {
        return options().open ?? host?.isOpen() ?? get().open;
      },
      point(): { x: number; y: number } {
        return { x: get().x, y: get().y };
      },
      setPoint(x, y): void {
        set({ x, y });
      },
      setOpen(open): void {
        if (get().open === open) {
          return;
        }
        set({ open });
      },
      attach(next): () => void {
        host = next;
        return () => {
          if (host === next) {
            host = undefined;
          }
        };
      },
    };
  },
  slots: (state, options) => {
    const position = state;
    return {
      // The root is a contents-box host: it must not take space in the host's
      // layout, because the panel is portalled and the anchor is fixed.
      root: {
        tag: "div",
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "context-menu",
          style: "display: contents",
        }),
      },
      anchor: {
        tag: "span",
        state: () => ({ x: position.x, y: position.y }),
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "context-menu-anchor",
          "data-part": "anchor",
          "aria-hidden": "true",
          // A zero-sized marker at the point: the positioner reads its rect, so
          // the panel opens where the host asked without the marker taking space
          // in any layout.
          style:
            "position: fixed; width: 0; height: 0; left: " +
            String(position.x) +
            "px; top: " +
            String(position.y) +
            "px",
        }),
      },
      host: {
        tag: "div",
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "context-menu-host",
          "data-placement": options.placement ?? "bottom-start",
          style: "display: contents",
        }),
      },
    };
  },
});
