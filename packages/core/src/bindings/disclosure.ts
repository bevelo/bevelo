// DOM binding for one disclosure pair. The foundation owns the open/closed and
// presence decisions; this binding owns the trigger press, the ARIA relationship,
// animation-end listening, and the element attributes. It does not unmount the
// panel: removal is render ownership. `presence().mounted` tells the host when
// the panel may leave the document; while the host keeps it, hidden and inert
// keep a closed panel unreachable.
//
// @experimental — the shape may change in any minor release.

import { openState, resolveOpen, toggleOpen } from "../foundation/disclosure/open";
import { panelPresence, phaseAfter } from "../foundation/disclosure/presence";
import type { DisclosurePhase, PanelPresence } from "../foundation/disclosure/presence";
import { prefersReducedMotion, whenSettled } from "@ui-kit/dom";

/** Options for {@link bindDisclosure}. */
export interface DisclosureBindingOptions {
  /** Controlled open value, or a getter for one. Undefined means uncontrolled. */
  readonly open?: boolean | (() => boolean | undefined);
  /** Initial uncontrolled value. Defaults to false. */
  readonly defaultOpen?: boolean;
  /** Whether open/close uses opening/closing phases. Defaults to true unless reduced motion. */
  readonly animate?: boolean;
  /** Host retention policy reflected in `presence()`. Defaults to false. */
  readonly keepMounted?: boolean;
  readonly reducedMotion?: () => boolean;
  /** Reports every requested change, including controlled requests the binding did not apply. */
  readonly onOpenChange?: (open: boolean) => void;
  /** Reports phase/presence after applied changes and animation ends. */
  readonly onPresence?: (presence: PanelPresence) => void;
}

/** One disclosure pair. */
export interface DisclosureBinding {
  open(): boolean;
  phase(): DisclosurePhase;
  presence(): PanelPresence;
  setOpen(open: boolean): void;
  toggle(): void;
  /** Re-reads a controlled getter after the host renders. */
  refresh(): void;
  dispose(): void;
}

let disclosureIds = 0;

function readControlled(input: DisclosureBindingOptions["open"]): boolean | undefined {
  return typeof input === "function" ? input() : input;
}

/** Binds one trigger to one panel. Disabled triggers remain the host's policy. */
export function bindDisclosure(
  trigger: HTMLElement,
  panel: HTMLElement,
  options: DisclosureBindingOptions = {},
): DisclosureBinding {
  let uncontrolled = options.defaultOpen ?? false;
  let appliedOpen = resolveOpen(readControlled(options.open), uncontrolled);
  let phase: DisclosurePhase = appliedOpen ? "open" : "closed";
  let settleWait: (() => void) | undefined;
  let disposed = false;
  if (panel.id === "") {
    disclosureIds += 1;
    panel.id = `ui-disclosure-${disclosureIds}`;
  }
  trigger.setAttribute("aria-controls", panel.id);

  const controlled = () => readControlled(options.open);
  const open = () => resolveOpen(controlled(), uncontrolled);
  const motionless = () =>
    options.animate === false || (options.reducedMotion?.() ?? prefersReducedMotion(trigger.ownerDocument));
  const presenceFor = () => panelPresence(phase, options.keepMounted === undefined ? {} : { keepMounted: options.keepMounted });

  function write(): void {
    const current = presenceFor();
    trigger.setAttribute("aria-expanded", open() ? "true" : "false");
    trigger.setAttribute("data-state", openState(open()));
    panel.setAttribute("data-state", current.state);
    panel.toggleAttribute("hidden", current.hidden);
    panel.toggleAttribute("inert", current.inert);
    options.onPresence?.(current);
  }

  function applyPhase(nextOpen: boolean): void {
    settleWait?.();
    settleWait = undefined;
    const intermediate = options.animate !== false && !motionless();
    phase = phaseAfter(phase, { kind: nextOpen ? "open" : "close" }, { animate: intermediate });
    write();
    if (phase !== "opening" && phase !== "closing") return;
    const entering = phase === "opening";
    settleWait = whenSettled(panel, () => {
      settleWait = undefined;
      if (disposed) return;
      const before = phase;
      phase = phaseAfter(phase, { kind: entering ? "enter-end" : "exit-end" });
      if (phase !== before) write();
    }, { reducedMotion: motionless() });
  }

  function request(nextOpen: boolean): void {
    options.onOpenChange?.(nextOpen);
    if (controlled() !== undefined) return;
    uncontrolled = nextOpen;
    appliedOpen = nextOpen;
    applyPhase(nextOpen);
  }

  const onClick = (): void => {
    if ((trigger as HTMLButtonElement).disabled || trigger.getAttribute("aria-disabled") === "true") return;
    request(toggleOpen(open()));
  };
  trigger.addEventListener("click", onClick);
  write();

  return {
    open,
    phase: () => phase,
    presence: presenceFor,
    setOpen: request,
    toggle() {
      request(toggleOpen(open()));
    },
    refresh() {
      const next = open();
      if (next !== appliedOpen) {
        appliedOpen = next;
        applyPhase(next);
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      settleWait?.();
      settleWait = undefined;
      trigger.removeEventListener("click", onClick);
    },
  };
}
