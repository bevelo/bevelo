// Hover/focus popup intent as a composable DOM behavior. The schedule contract
// owns delay cancellation, the platform probe owns the hover-capability fact,
// and this behavior owns what a host should not rederive: pointer versus focus
// intent, coarse-pointer gating, panel re-entry cancelling a close, controlled
// open state, and optional aria-describedby wiring. Positioning, dismissal and
// presence remain separate popup behaviors.
//
// @experimental — the shape may change in any minor release.

import { hoverCapability } from "@bevelo/dom";
import { resolveSchedule } from "../primitives/tooltip";
import type { Schedule, ScheduleHandle } from "../primitives/tooltip";
import { createInstanceId } from "../id";
import { pointInSafeRect, pointInSafeTraversal } from "../foundation/safe-traversal";
import type { SafeTraversalRect } from "../foundation/safe-traversal";

/** Geometry tuning for safe pointer traversal. */
export interface HoverPopupSafeTraversalOptions {
  /** Pixels of forgiveness around the target edge. Defaults to 4. */
  readonly buffer?: number;
}

/** Options for {@link createHoverPopup}. */
export interface HoverPopupOptions {
  /** Controlled open value, or a getter re-read by gestures. Undefined means uncontrolled. */
  readonly open?: boolean | (() => boolean | undefined);
  /** Initial uncontrolled open value. */
  readonly defaultOpen?: boolean;
  /** Milliseconds before hover/focus intent opens. Defaults to 300. */
  readonly openDelay?: number;
  /** Milliseconds after the last intent leaves before close. Defaults to 150. */
  readonly closeDelay?: number;
  /** Platform fact. Defaults to the document's shared hover-capability probe. */
  readonly canHover?: () => boolean;
  /** Whether focus intent opens the popup. Defaults to true. */
  readonly openOnFocus?: boolean;
  /** Whether the panel describes the anchor through aria-describedby. Use for tooltip-like popups. */
  readonly describesAnchor?: boolean;
  /** Hide a bound closed panel with the hidden attribute. Defaults to true. */
  readonly hiddenWhenClosed?: boolean;
  /** Keeps the popup open while the pointer travels through the triangle between anchor and panel. */
  readonly safeTraversal?: boolean | HoverPopupSafeTraversalOptions;
  /** The clock delays run on. Defaults to setTimeout. */
  readonly schedule?: Schedule;
  /** Reports every requested open change. Controlled hosts answer by changing `open`. */
  readonly onOpenChange?: (open: boolean) => void;
}

/** The handle a hover-popup behavior returns. */
export interface HoverPopupBinding {
  /** Whether the popup is open now, controlled value first. */
  isOpen(): boolean;
  /** Opens after openDelay, cancelling a pending close. */
  show(): void;
  /** Closes after closeDelay, cancelling a pending open. */
  hide(): void;
  /** Opens now, without a delay. */
  open(): void;
  /** Closes now, without a delay. */
  close(): void;
  /** Cancels a pending delay without changing open. */
  cancel(): void;
  /** Wires the anchor's pointer and focus intent. */
  bindAnchor(element: HTMLElement): () => void;
  /** Wires the panel's hover/focus presence and relationship attributes. */
  bindPanel(element: HTMLElement): () => void;
  /** Re-reads controlled state and rewrites relationship attributes. */
  refresh(): void;
  /** Removes listeners and cancels pending time. */
  dispose(): void;
}

function controlledOpen(input: HoverPopupOptions["open"]): boolean | undefined {
  return typeof input === "function" ? input() : input;
}

function delayOf(milliseconds: number | undefined, fallback: number): number {
  return typeof milliseconds === "number" && Number.isFinite(milliseconds)
    ? Math.max(0, milliseconds)
    : fallback;
}

function initialTokens(element: HTMLElement, attribute: string, initial: WeakMap<HTMLElement, readonly string[]>): readonly string[] {
  let tokens = initial.get(element);
  if (tokens === undefined) {
    tokens = (element.getAttribute(attribute) ?? "").split(/\s+/).filter(Boolean);
    initial.set(element, tokens);
  }
  return tokens;
}

function touchLike(event: PointerEvent): boolean {
  return event.pointerType === "touch";
}

/**
 * Creates popup intent state. Creation is inert; no listener exists until the
 * host binds the anchor and panel elements it rendered.
 *
 * The hover gate applies only to pointer intent. Keyboard focus still opens on
 * a coarse device because focus is not a hover gesture and the popup may be the
 * control's only accessible description.
 */
export function createHoverPopup(options: HoverPopupOptions = {}): HoverPopupBinding {
  const instanceId = createInstanceId("hover-popup");
  const schedule = resolveSchedule(options.schedule);
  const openDelay = delayOf(options.openDelay, 300);
  const closeDelay = delayOf(options.closeDelay, 150);
  const initialDescriptions = new WeakMap<HTMLElement, readonly string[]>();

  let uncontrolled = options.defaultOpen === true;
  let anchor: HTMLElement | undefined;
  let panel: HTMLElement | undefined;
  let hoverAnchor = false;
  let hoverPanel = false;
  let focusAnchor = false;
  let focusPanel = false;
  let timer: ScheduleHandle | undefined;
  let generation = 0;
  let disposed = false;
  let traversal: { readonly origin: { readonly x: number; readonly y: number }; readonly target: "anchor" | "panel" } | undefined;
  let removeTraversalListeners: (() => void) | undefined;
  const cleanups = new Set<() => void>();

  const controlled = (): boolean | undefined => controlledOpen(options.open);
  const isOpen = (): boolean => controlled() ?? uncontrolled;
  const canHover = (): boolean => options.canHover?.() ?? hoverCapability(anchor?.ownerDocument.defaultView ?? undefined);

  function write(): void {
    if (panel !== undefined && panel.id === "") {
      panel.id = `${instanceId}-panel`;
    }
    if (anchor !== undefined) {
      anchor.setAttribute("data-state", isOpen() ? "open" : "closed");
      const inherited = initialTokens(anchor, "aria-describedby", initialDescriptions);
      const describedBy = [
        ...inherited,
        ...(options.describesAnchor === true && panel !== undefined ? [panel.id] : []),
      ].filter(Boolean);
      if (describedBy.length > 0) {
        anchor.setAttribute("aria-describedby", [...new Set(describedBy)].join(" "));
      } else {
        anchor.removeAttribute("aria-describedby");
      }
    }
    if (panel !== undefined) {
      panel.setAttribute("data-state", isOpen() ? "open" : "closed");
      panel.toggleAttribute("hidden", options.hiddenWhenClosed !== false && !isOpen());
    }
  }

  function report(open: boolean): void {
    if (isOpen() === open) return;
    if (!open) endTraversal();
    if (controlled() === undefined) {
      uncontrolled = open;
    }
    write();
    options.onOpenChange?.(open);
  }

  function cancel(): void {
    generation += 1;
    timer?.cancel();
    timer = undefined;
  }

  function later(run: () => void, delay: number): void {
    cancel();
    const mine = ++generation;
    timer = schedule(() => {
      if (mine !== generation || disposed) return;
      timer = undefined;
      run();
    }, delay);
  }

  function traversalBuffer(): number {
    return typeof options.safeTraversal === "object" && typeof options.safeTraversal.buffer === "number"
      ? Math.max(0, options.safeTraversal.buffer)
      : 4;
  }

  function rectOf(element: HTMLElement): SafeTraversalRect {
    const rect = element.getBoundingClientRect();
    return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
  }

  function endTraversal(): void {
    traversal = undefined;
    removeTraversalListeners?.();
    removeTraversalListeners = undefined;
  }

  function beginTraversal(event: PointerEvent, source: "anchor" | "panel"): void {
    if (options.safeTraversal !== true && typeof options.safeTraversal !== "object") return;
    if (touchLike(event)) return;
    const sourceElement = source === "anchor" ? anchor : panel;
    const targetElement = source === "anchor" ? panel : anchor;
    if (sourceElement === undefined || targetElement === undefined) return;
    if (event.relatedTarget instanceof Node && targetElement.contains(event.relatedTarget)) return;
    endTraversal();
    traversal = {
      origin: { x: event.clientX, y: event.clientY },
      target: source === "anchor" ? "panel" : "anchor",
    };
    const document = sourceElement.ownerDocument;
    const buffer = traversalBuffer();
    const onPointerMove = (move: PointerEvent): void => {
      if (traversal === undefined || move.pointerType === "touch") return;
      const point = { x: move.clientX, y: move.clientY };
      const sourceRect = rectOf(sourceElement);
      const targetRect = rectOf(targetElement);
      if (pointInSafeRect(point, sourceRect) || pointInSafeRect(point, targetRect, buffer)) {
        endTraversal();
        evaluateIntent();
        return;
      }
      if (!pointInSafeTraversal(point, traversal.origin, targetRect, buffer)) {
        endTraversal();
        evaluateIntent();
        return;
      }
      cancel();
    };
    const onPointerDown = (): void => {
      endTraversal();
      evaluateIntent();
    };
    document.addEventListener("pointermove", onPointerMove, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    removeTraversalListeners = () => {
      document.removeEventListener("pointermove", onPointerMove, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }

  function evaluateIntent(): void {
    if (hoverAnchor || hoverPanel || focusAnchor || focusPanel) {
      endTraversal();
      later(() => report(true), openDelay);
    } else if (traversal !== undefined) {
      cancel();
    } else {
      later(() => report(false), closeDelay);
    }
  }

  function panelContains(node: unknown): boolean {
    return node instanceof Node && panel !== undefined && panel.contains(node);
  }

  function anchorContains(node: unknown): boolean {
    return node instanceof Node && anchor !== undefined && anchor.contains(node);
  }

  function bindAnchor(element: HTMLElement): () => void {
    anchor = element;
    write();
    const onPointerEnter = (event: PointerEvent): void => {
      if (touchLike(event) || !canHover()) return;
      hoverAnchor = true;
      endTraversal();
      evaluateIntent();
    };
    const onPointerLeave = (event: PointerEvent): void => {
      if (touchLike(event)) return;
      hoverAnchor = false;
      beginTraversal(event, "anchor");
      evaluateIntent();
    };
    const onFocusIn = (): void => {
      if (options.openOnFocus === false) return;
      focusAnchor = true;
      evaluateIntent();
    };
    const onFocusOut = (event: FocusEvent): void => {
      if (anchorContains(event.relatedTarget)) return;
      focusAnchor = false;
      evaluateIntent();
    };
    element.addEventListener("pointerenter", onPointerEnter);
    element.addEventListener("pointerleave", onPointerLeave);
    element.addEventListener("focusin", onFocusIn);
    element.addEventListener("focusout", onFocusOut);
    const cleanup = (): void => {
      element.removeEventListener("pointerenter", onPointerEnter);
      element.removeEventListener("pointerleave", onPointerLeave);
      element.removeEventListener("focusin", onFocusIn);
      element.removeEventListener("focusout", onFocusOut);
      if (anchor === element) {
        anchor = undefined;
        hoverAnchor = false;
        focusAnchor = false;
        endTraversal();
      }
      cleanups.delete(cleanup);
    };
    cleanups.add(cleanup);
    return cleanup;
  }

  function bindPanel(element: HTMLElement): () => void {
    panel = element;
    write();
    const onPointerEnter = (event: PointerEvent): void => {
      if (touchLike(event) || !canHover()) return;
      hoverPanel = true;
      endTraversal();
      evaluateIntent();
    };
    const onPointerLeave = (event: PointerEvent): void => {
      if (touchLike(event)) return;
      hoverPanel = false;
      beginTraversal(event, "panel");
      evaluateIntent();
    };
    const onFocusIn = (): void => {
      focusPanel = true;
      cancel();
    };
    const onFocusOut = (event: FocusEvent): void => {
      if (panelContains(event.relatedTarget)) return;
      focusPanel = false;
      evaluateIntent();
    };
    element.addEventListener("pointerenter", onPointerEnter);
    element.addEventListener("pointerleave", onPointerLeave);
    element.addEventListener("focusin", onFocusIn);
    element.addEventListener("focusout", onFocusOut);
    const cleanup = (): void => {
      element.removeEventListener("pointerenter", onPointerEnter);
      element.removeEventListener("pointerleave", onPointerLeave);
      element.removeEventListener("focusin", onFocusIn);
      element.removeEventListener("focusout", onFocusOut);
      if (panel === element) {
        panel = undefined;
        hoverPanel = false;
        focusPanel = false;
        endTraversal();
        write();
      }
      cleanups.delete(cleanup);
    };
    cleanups.add(cleanup);
    return cleanup;
  }

  return {
    isOpen,
    show() {
      later(() => report(true), openDelay);
    },
    hide() {
      later(() => report(false), closeDelay);
    },
    open() {
      cancel();
      report(true);
    },
    close() {
      cancel();
      report(false);
    },
    cancel,
    bindAnchor,
    bindPanel,
    refresh() {
      write();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancel();
      endTraversal();
      for (const cleanup of [...cleanups]) cleanup();
    },
  };
}
