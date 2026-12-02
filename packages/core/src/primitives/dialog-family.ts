// The half of a dialog-family overlay that every configuration shares, headless.
//
// A dialog, an alert dialog, a drawer and a sheet are one family: the same panel
// attributes, the same title/description pair, the same content and panel slots,
// the same backdrop, and the same open/closed value with a reason attached. The
// configurations differ in what they add to the panel (a side and a size, a
// detent) and in which dismissal reasons they can report (`swipe`, `drag`).
// Keeping the shared half here is what stops a drawer's `aria-modal` and a
// dialog's from drifting apart; it is the primitive counterpart of
// `setupDialog`, which the view-based family still uses.
//
// What is *not* here, because the kernel has no element (plan W1-11):
//
// - the layer entry, the inert page, the scroll lock, the focus trap, the focus
//   hand-back and the dismissals. `pushLayer`, `bindDismissals`, `trapFocus` and
//   `rememberFocus` need the panel; the adapter binds them and calls this api's
//   `dismiss(reason)` when one fires.
// - the presence observer. The adapter reports the entry/exit phase through
//   `api.setPhase` / `api.setBackdropPhase`, so `data-starting-style`,
//   `data-ending-style`, `inert` and the deferred `hidden` are still written
//   from one place — this module's attribute builders.
// - the portal. The adapter renders `root` and `backdrop` under the layer root;
//   the kernel only says which parts exist.
//
// The open value is controlled exactly as elsewhere in the kernel: a host
// `open` value is the source of truth, an uncontrolled instance moves itself,
// and every request is reported once with its reason — a controlled host hears
// the request without the primitive writing a value it does not own.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when the first component ships on it.

import type { PrimitiveApiContext, SlotDefinition } from "../primitive";
import { bindDialogBackdrop } from "../bindings/dialog-behavior";
import type { LayerPhase } from "@bevelo/runtime";
import { ENDING_STYLE_ATTRIBUTE, STARTING_STYLE_ATTRIBUTE } from "@bevelo/runtime";
import type { DismissReason } from "@bevelo/runtime";
import type { AttrValue } from "../description";

/**
 * The family's reasons, the same union `components/dialog` reports.
 *
 * Written here rather than imported from the component so a primitive does not
 * depend on a view-based module; the members are identical, so a handler typed
 * with either name is assignable to the other.
 */
export type DialogFamilyReason = DismissReason | "close-press" | "imperative";

/** The options every configuration of the family takes. */
export type DialogFamilyOptions<Reason extends string = DialogFamilyReason> = {
  /** The host's value. A present value makes the panel controlled. */
  open?: boolean;
  /** What is open when the host does not control it. */
  defaultOpen?: boolean;
  /** Modal panels make the page inert and lock scroll; the adapter binds both. */
  modal?: boolean;
  /** When false, Escape and outside presses are deferred, not handled. */
  dismissible?: boolean;
  /** What receives focus when the panel opens; the adapter performs it. */
  initialFocus?: "first" | "panel" | "none";
  /** The panel's name; the configurations that show a title render it as one. */
  label?: string;
  /** The panel's id, and the prefix the title/description ids derive from. */
  id?: string;
  /**
   * A document-unique seed the adapter supplies (React's useId, Solid's
   * createUniqueId) so generated ids agree between a server render and the
   * hydration pass. Never written to the DOM on its own.
   */
  idSeed?: string;
  /** Supporting text rendered in the panel and wired to aria-describedby. */
  description?: string;
  /**
   * Host content, reserved so a composition root does not write it onto the
   * element. The kernel renders no children; the adapter places the host's
   * nodes in the content slot.
   */
  children?: unknown;
  /** Every request, with the reason that caused it. */
  onOpenChange?: (open: boolean, reason: Reason) => void;
};

/** The state every configuration of the family has. */
export type DialogFamilyState = {
  open: boolean;
  /** The panel's entry/exit phase, as the adapter's presence observer reports it. */
  phase: LayerPhase;
  /** The backdrop's own phase: a second element can settle at a different time. */
  backdropPhase: LayerPhase;
};

/** What the family api offers a part or an adapter. */
export interface DialogFamilyApi<Reason extends string> {
  /** What is on screen right now: the controlled value included. */
  isOpen(): boolean;
  /** Reports an open request. */
  open(): void;
  /** Reports a close request. */
  close(): void;
  /** Flips the current value. */
  toggle(): void;
  /**
   * Closes through the dismissal path: `dismissible` is respected and the
   * answer says whether the request was made.
   */
  dismiss(reason: Reason): boolean;
  /** Closes regardless of `dismissible` (a visible close control). */
  closeWith(reason: Reason): void;
  /** Records the panel's entry/exit phase from the adapter's observer. */
  setPhase(phase: LayerPhase): void;
  /** Records the backdrop's entry/exit phase. */
  setBackdropPhase(phase: LayerPhase): void;
}

/**
 * The family's api. One writer of `open`, so a controlled host's value is never
 * overwritten by a gesture the host refused.
 *
 * `report` is the primitive's own: a drawer and a sheet widen the reason union,
 * and a sheet also narrows every close into `onDismiss`.
 */
export function createDialogFamilyApi<
  Options extends DialogFamilyOptions<Reason>,
  State extends DialogFamilyState,
  Reason extends string,
>(
  context: PrimitiveApiContext<Options, State>,
  report: (open: boolean, reason: Reason) => void,
): DialogFamilyApi<Reason> {
  const isOpen = (): boolean => context.options().open ?? context.get().open;

  const request = (target: boolean, reason: Reason): void => {
    const controlled = context.options().open;
    if (controlled !== undefined) {
      // The host owns the value, so every request is reported — even one that
      // matches what the host already sent. That is the view-based family's
      // rule, and a host that counts requests relies on it.
      report(target, reason);
      return;
    }
    if (context.get().open === target) {
      // The machine has no transition for a request it is already in, so it
      // reports nothing. Calling `close()` twice is one report, not two.
      return;
    }
    // Uncontrolled: the primitive is the writer. `as Partial<State>` because
    // State is the configuration's wider shape; `open` is a member of the part
    // of it this api owns.
    context.set({ open: target } as Partial<State>);
    report(target, reason);
  };

  const closeWith = (reason: Reason): void => {
    request(false, reason);
  };

  return {
    isOpen,
    open() {
      request(true, "imperative" as Reason);
    },
    close() {
      closeWith("imperative" as Reason);
    },
    toggle() {
      request(!isOpen(), "imperative" as Reason);
    },
    dismiss(reason) {
      if (context.options().dismissible === false) {
        // Deferred to the platform: the layer leaves the dismissal unanswered,
        // so Escape stays unprevented and the press reaches the page.
        return false;
      }
      closeWith(reason);
      return true;
    },
    closeWith,
    setPhase(phase) {
      context.set({ phase } as Partial<State>);
    },
    setBackdropPhase(phase) {
      context.set({ backdropPhase: phase } as Partial<State>);
    },
  };
}

/**
 * The panel's id: the host's, or one derived from the adapter's seed.
 *
 * The seed is the SSR/hydration contract: a generated counter would differ
 * between the two renders, while the adapter's useId does not.
 */
export function dialogPanelId(options: { id?: string; idSeed?: string }): string {
  if (options.id !== undefined && options.id !== "") {
    return options.id;
  }
  const seed = options.idSeed !== undefined && options.idSeed !== "" ? options.idSeed : "ui";
  return `${seed}-dialog`;
}

/** The title's id, derived from the panel's so a patch cannot split the pair. */
export function dialogTitleId(options: { id?: string; idSeed?: string }): string {
  return `${dialogPanelId(options)}-title`;
}

/** The description's id, derived from the panel's. */
export function dialogDescriptionId(options: { id?: string; idSeed?: string }): string {
  return `${dialogPanelId(options)}-description`;
}

/** Whether the panel renders a title element (and is named by it). */
export function hasDialogTitle(options: { label?: string }): boolean {
  return (options.label ?? "") !== "";
}

/** Whether the panel renders a description element. */
export function hasDialogDescription(options: { description?: string }): boolean {
  return (options.description ?? "") !== "";
}

/**
 * The panel's attributes, shared by every configuration.
 *
 * `hidden` is the closed state, not absence: a closed panel stays in the layer
 * root so its exit can play, and `inert` keeps a screen reader off the layer
 * that is already dismissed. Both are driven by the phase, which only the
 * adapter's observer writes.
 */
export function dialogPanelAttrs<Reason extends string>(
  family: string,
  options: DialogFamilyOptions<Reason>,
  state: DialogFamilyState,
): Record<string, AttrValue> {
  const open = state.open;
  const exiting = state.phase === "exiting";
  const modal = options.modal === true;
  const dismissible = options.dismissible !== false;
  const titled = hasDialogTitle(options);
  return {
    role: "dialog",
    id: dialogPanelId(options),
    "data-slot": `${family}-content`,
    // A dialog root is a focus landing site, never a tab stop.
    tabindex: -1,
    "aria-modal": modal ? "true" : undefined,
    "aria-labelledby": titled ? dialogTitleId(options) : undefined,
    // A configuration that shows no title keeps the label as the name.
    "aria-label": titled ? undefined : (options.label ?? "") || undefined,
    "aria-describedby": hasDialogDescription(options)
      ? dialogDescriptionId(options)
      : undefined,
    "data-state": open ? "open" : "closed",
    "data-open": open ? "" : undefined,
    "data-role": "dialog",
    "data-modal": modal ? "" : undefined,
    "data-dismissible": dismissible ? "" : undefined,
    [STARTING_STYLE_ATTRIBUTE]: state.phase === "entering" ? "" : undefined,
    [ENDING_STYLE_ATTRIBUTE]: exiting ? "" : undefined,
    inert: exiting ? "" : undefined,
    hidden: open || exiting ? undefined : true,
  };
}

/** The backdrop's attributes; the part exists only on a modal panel. */
export function dialogBackdropAttrs<Reason extends string>(
  family: string,
  _options: DialogFamilyOptions<Reason>,
  state: DialogFamilyState,
): Record<string, AttrValue> {
  const open = state.open;
  const exiting = state.backdropPhase === "exiting";
  return {
    "data-dialog-backdrop": "",
    "data-slot": `${family}-backdrop`,
    "data-state": open ? "open" : "closed",
    "data-open": open ? "" : undefined,
    "aria-hidden": "true",
    [STARTING_STYLE_ATTRIBUTE]: state.backdropPhase === "entering" ? "" : undefined,
    [ENDING_STYLE_ATTRIBUTE]: exiting ? "" : undefined,
    hidden: open || exiting ? undefined : true,
  };
}

/**
 * The family's parts: the backdrop, the title/description pair, and the two
 * slots an adapter fills.
 *
 * A configuration spreads this into its own `slots` and adds its own controls.
 * The order the *host* renders them in is the adapter's; this module only says
 * what each one is.
 */
export function dialogFamilySlots<
  Options extends DialogFamilyOptions<Reason>,
  State extends DialogFamilyState,
  Api extends DialogFamilyApi<Reason>,
  Reason extends string,
>(
  family: string,
  options: Options,
  state: State,
): Record<string, SlotDefinition<Options, State, Api>> {
  return {
    // The faint sheet behind a modal panel. It exists even while closed, so its
    // exit can play; the adapter portals it before the panel.
    backdrop: {
      tag: "div",
      portal: true,
      when: () => options.modal === true,
      attrs: () => dialogBackdropAttrs(family, options, state),
      state: () => ({ state: state.open ? "open" : "closed" }),
      bind: bindDialogBackdrop,
    },
    // The panel's title. A real element, not an aria-label: the panel is named
    // by the heading that labels it.
    title: {
      tag: "h2",
      when: () => hasDialogTitle(options),
      attrs: (): Record<string, AttrValue> => ({
        id: dialogTitleId(options),
        "data-part": "title",
        "data-slot": `${family}-title`,
      }),
      state: () => ({ label: options.label ?? "" }),
    },
    description: {
      tag: "p",
      when: () => hasDialogDescription(options),
      attrs: (): Record<string, AttrValue> => ({
        id: dialogDescriptionId(options),
        "data-part": "description",
        "data-slot": `${family}-description`,
      }),
      state: () => ({ description: options.description ?? "" }),
    },
    // The adapter's target: the host's content lives here, and it exists in
    // both states so React/Solid content keeps its own state across a round
    // trip.
    content: {
      tag: "div",
      attrs: (): Record<string, AttrValue> => ({ "data-slot": "content" }),
    },
    // The panel's own composition slot: empty until a host fills it, and
    // owning no box so it never adds a gap.
    "panel-content": {
      tag: "div",
      attrs: (): Record<string, AttrValue> => ({
        "data-slot": "panel-content",
        style: "display: contents",
      }),
    },
  };
}
