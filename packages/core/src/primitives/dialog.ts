// The dialog family, on the headless kernel: dialog and alert dialog.
//
// The primitive owns the open graph, the dismissal policy and every attribute
// the panel, the backdrop and the family's generated chrome carry. It owns no
// element: the portal, the layer, the focus trap, the inert page, the scroll
// lock and the focus hand-back need a node, so an adapter binds them and reports
// the two presence phases back through `api.setPanelPhase` /
// `api.setBackdropPhase`. That split follows ./popover, for the same reason:
// the kernel is DOM-free. What a dialog adds is the
// family contract, which is why it lives here rather than in two copies:
//
//   panel       the root: role=dialog|alertdialog, the ids, aria-modal, the
//               label/description relationship, the state hooks and the
//               deferred `hidden` an exit animation needs.
//   backdrop    a modal dialog's dim, `aria-hidden`, with the same entry/exit
//               attributes as the panel.
//   title       an alert dialog is named by a real h2, so its label is both
//               visible and the accessible name (aria-labelledby).
//   description the supporting paragraph, wired through aria-describedby.
//   content     the adapter's target: the element the host's React/Solid nodes
//               are mounted in.
//   panel-body  the composition seam: a `display: contents` element a host
//               fills with its own parts.
//   actions, cancel, confirm
//               an alert dialog's decision row. The click semantics (report,
//               then close with the family's reason) live here so a host that
//               places the parts and a host that renders the whole component
//               behave the same.
//
// Two policies are the family's own:
//
// - **Deferred dismissal.** `dismiss()` returns false when `dismissible` is
//   false, or for an outside press the dialog does not close on (an alert
//   dialog, a non-modal dialog, `closeOnOutsidePress: false`): the adapter
//   leaves Escape unprevented and an outside press unswallowed, so a page
//   shortcut or the page beneath still sees the gesture.
// - **Controlled open.** A present `open` is the truth the attributes render;
//   every request is reported through `onOpenChange(open, reason)` and the
//   kernel refuses a local write to a controlled field.
//
// The ids are generated once, in `state`, from the adapter's `idSeed` when it
// gives one: the same seed on both sides of a server render produces the same
// ids, and a host that passes `id` spends no generated value at all.
//
// @stable

import { definePrimitive } from "../primitive";
import type { PrimitiveApiContext, PropSchema, SlotDefinition } from "../primitive";
import { bindDialogBackdrop, bindDialogRoot } from "../bindings/dialog-behavior";
import type { AttrValue } from "../description";
import { generateId } from "../id";
import { createDetails, createDismissAttempt } from "../kernel/details";
import type { ChangeDetails, ChangeSource, DismissAttemptDetails } from "../kernel/details";
import { ENDING_STYLE_ATTRIBUTE, STARTING_STYLE_ATTRIBUTE } from "../layer";
import type { LayerPhase } from "../layer";
import type { InitialFocusResolver, PersistentElements } from "../bindings/modal-panel";

/** Why a dialog-family overlay opened or closed. */
export type PrimitiveDialogReason =
  | "escape-key"
  | "outside-press"
  | "back"
  | "close-press"
  | "confirm-press"
  | "trigger-press"
  | "shortcut"
  | "action"
  | "parent-close"
  | "imperative";

/** The callback payload at the primitive boundary: the adapter has already reduced the event to its source. */
export type PrimitiveDialogChangeDetails = Omit<ChangeDetails<PrimitiveDialogReason>, "event">;

/** The refused-dismissal payload at the primitive boundary. */
export type PrimitiveDialogDismissAttemptDetails = Omit<
  DismissAttemptDetails<PrimitiveDialogReason>,
  "event"
>;

/** Plain input facts a DOM binding supplies with an open/close request. */
export interface PrimitiveDialogInput {
  readonly source?: ChangeSource;
}

/**
 * Where focus lands when the panel opens: the first tabbable, the panel, nothing,
 * or the element a resolver picks inside the panel (none found falls back to the first).
 */
export type PrimitiveDialogInitialFocus =
  | "first"
  | "panel"
  | "none"
  | InitialFocusResolver;

export type PrimitiveDialogOptions = {
  /** The host's value. A present value makes the dialog controlled. */
  open?: boolean;
  /** What is open when the host does not control it. */
  defaultOpen?: boolean;
  /** Modal dialogs make the page inert, lock scroll and trap focus. */
  modal?: boolean;
  /** When false, Escape and outside presses are deferred, not handled. */
  dismissible?: boolean;
  /**
   * Whether an outside press closes the dialog. Defaults to closing a modal
   * dialog and leaving a non-modal one open; an alert dialog never closes on one.
   */
  closeOnOutsidePress?: boolean;
  /** What receives focus when the panel opens. */
  initialFocus?: PrimitiveDialogInitialFocus;
  /**
   * The element that opens the dialog. Focus returns to it on close when the
   * element focused before the open is gone, and a non-modal panel sits right
   * after it in the Tab order.
   */
  trigger?: () => object | null | undefined;
  /** The panel's accessible name (an alert dialog shows it as its title). */
  label?: string;
  /** The panel's id and the prefix its description id derives from. */
  id?: string;
  /** Supporting text rendered in the panel and wired through aria-describedby. */
  description?: string;
  /** Host content, reserved so a composition root does not write it on the element. */
  children?: unknown;
  /** Reported whenever a request would change the open value. `details.reason`
   * names the cause and `details.cancel()` keeps the current open when the
   * dialog owns it. */
  onOpenChange?: (open: boolean, details: PrimitiveDialogChangeDetails) => void;
  /**
   * Reported when `dismissible` is false and the user asked to leave anyway —
   * an Escape or an outside press the dialog is refusing. The host uses it to
   * warn about unsaved work; `details.cancel` does not exist because the close
   * never happened to begin with.
   */
  onDismissAttempt?: (details: PrimitiveDialogDismissAttemptDetails) => void;
  /** The adapter's stable per-instance seed for generated ids. */
  idSeed?: string;
  /** Whether the panel and backdrop stay where they are written, not in the top layer. */
  inline?: boolean;
  /**
   * Elements that stay usable while a modal panel is open: not inert, reachable by
   * the focus trap, and a press on them is not an outside press.
   */
  persistentElements?: PersistentElements;
  // Alert-dialog's own options. A dialog ignores them; they are optional so the
  // family can share one definition body without a second option type.
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm?: () => void;
  onCancel?: () => void;
};

/** An alert dialog takes the family options and nothing else. */
export type PrimitiveAlertDialogOptions = PrimitiveDialogOptions;

export type PrimitiveDialogState = {
  open: boolean;
  panelPhase: LayerPhase;
  backdropPhase: LayerPhase;
  /** The panel's id, generated once so an id reference survives every render. */
  panelId: string;
};

export type PrimitiveDialogPartState = {
  open: boolean;
  modal: boolean;
  dismissible: boolean;
  initialFocus: PrimitiveDialogInitialFocus;
  phase: LayerPhase;
  /** Open, or closing: the panel keeps its element (and its exit) while it fades. */
  showing: boolean;
  state: "open" | "closed";
};

export type PrimitiveDialogApi = {
  isOpen(): boolean;
  open(reason?: PrimitiveDialogReason, input?: PrimitiveDialogInput): void;
  /**
   * Asks to close. True when the close went ahead: the dialog was open and the
   * host did not cancel `onOpenChange`. A controlled dialog stays open until its
   * host writes `open`, but its close still went ahead.
   */
  close(reason?: PrimitiveDialogReason, input?: PrimitiveDialogInput): boolean;
  toggle(reason?: PrimitiveDialogReason, input?: PrimitiveDialogInput): void;
  /**
   * A dismissal that respects `dismissible`. True when the close went ahead;
   * false when it was deferred, the dialog was already closed, or the host
   * canceled it.
   */
  dismiss(reason: PrimitiveDialogReason, input?: PrimitiveDialogInput): boolean;
  /** Records the phase the adapter's presence observer reports for the panel. */
  setPanelPhase(phase: LayerPhase): void;
  /** Records the phase the adapter's presence observer reports for the backdrop. */
  setBackdropPhase(phase: LayerPhase): void;
};

/** One configuration of the family. */
interface DialogFamilyConfig {
  readonly role: "dialog" | "alertdialog";
  /** The stem of the family's `data-slot` names. */
  readonly family: string;
  /** Whether the panel shows its label as a title and is named by it. */
  readonly titled: boolean;
  /** Whether the panel is a decision with its own two buttons. */
  readonly alert: boolean;
}

const DIALOG: DialogFamilyConfig = {
  role: "dialog",
  family: "dialog",
  titled: false,
  alert: false,
};

const ALERT_DIALOG: DialogFamilyConfig = {
  role: "alertdialog",
  family: "alert-dialog",
  titled: true,
  alert: true,
};

function initialState(options: PrimitiveDialogOptions): PrimitiveDialogState {
  return {
    open: options.open ?? options.defaultOpen === true,
    panelPhase: "idle",
    backdropPhase: "idle",
    // Allocated once: a host-supplied `id` wins in the slots, and this is what
    // the panel falls back to if that prop goes away.
    panelId: generateId("dialog", options.idSeed),
  };
}

/**
 * The family api. It is the only writer of `open`; an adapter only ever asks it
 * to open, close or dismiss, and reports the phases it observed.
 */
function familyApi(
  context: PrimitiveApiContext<PrimitiveDialogOptions, PrimitiveDialogState>,
  config: DialogFamilyConfig,
): PrimitiveDialogApi {
  const { get, set, options, emit } = context;

  const detailsFor = (
    reason: PrimitiveDialogReason,
    input: PrimitiveDialogInput | undefined,
  ): PrimitiveDialogChangeDetails =>
    createDetails({
      reason,
      ...(input?.source === undefined ? {} : { source: input.source }),
    });

  const open = (reason: PrimitiveDialogReason = "imperative", input?: PrimitiveDialogInput): void => {
    // A request that would not change anything is not a transition, so it is not
    // reported.
    if (get().open) {
      return;
    }
    const details = detailsFor(reason, input);
    emit("onOpenChange", true, details);
    if (options().open !== undefined) {
      return;
    }
    if (details.canceled) {
      return;
    }
    set({ open: true });
  };

  const close = (reason: PrimitiveDialogReason = "imperative", input?: PrimitiveDialogInput): boolean => {
    if (!get().open) {
      return false;
    }
    const details = detailsFor(reason, input);
    emit("onOpenChange", false, details);
    if (details.canceled) {
      return false;
    }
    if (options().open === undefined) {
      set({ open: false });
    }
    return true;
  };

  return {
    isOpen: () => get().open,
    open,
    close,
    toggle(reason = "imperative", input?: PrimitiveDialogInput) {
      if (get().open) {
        close(reason, input);
        return;
      }
      open(reason, input);
    },
    dismiss(reason, input?: PrimitiveDialogInput) {
      const current = options();
      // An alert dialog never closes on an outside press, and a non-modal dialog
      // leaves presses on the page to the page.
      const closesOnOutsidePress =
        !config.alert && (current.closeOnOutsidePress ?? current.modal !== false);
      const refused =
        current.dismissible === false || (reason === "outside-press" && !closesOnOutsidePress);
      if (refused) {
        // A press beside a non-modal dialog is the page's, not an attempt to leave.
        if (reason === "outside-press" && current.modal !== true && !config.alert) {
          return false;
        }
        // Deferred to the platform: the caller leaves the gesture unanswered,
        // and the host is told the user tried — the "unsaved work" warning path.
        emit(
          "onDismissAttempt",
          createDismissAttempt({
            reason,
            ...(input?.source === undefined ? {} : { source: input.source }),
          }),
        );
        return false;
      }
      if (!close(reason, input)) {
        return false;
      }
      // An alert dialog's dismissal is a cancellation.
      if (config.alert) {
        emit("onCancel");
      }
      return true;
    },
    setPanelPhase(phase) {
      set({ panelPhase: phase });
    },
    setBackdropPhase(phase) {
      set({ backdropPhase: phase });
    },
  };
}

/** The panel's part state: `showing` is open-or-closing. */
function panelPartState(
  state: PrimitiveDialogState,
  options: PrimitiveDialogOptions,
): PrimitiveDialogPartState {
  const open = state.open;
  return {
    open,
    modal: options.modal === true,
    dismissible: options.dismissible === true,
    initialFocus: options.initialFocus ?? "first",
    phase: state.panelPhase,
    showing: open || state.panelPhase === "exiting",
    state: open ? "open" : "closed",
  };
}

/**
 * The family's slots.
 *
 * A stylesheet or a test may pin `data-slot`, `data-state`, `aria-modal` or the
 * deferred `hidden`. Order and nesting are the adapter's: the kernel describes
 * parts, not a tree.
 */
function familySlots(
  config: DialogFamilyConfig,
  state: PrimitiveDialogState,
  options: PrimitiveDialogOptions,
): Record<string, SlotDefinition<PrimitiveDialogOptions, PrimitiveDialogState, PrimitiveDialogApi>> {
  const open = state.open;
  const phase = state.panelPhase;
  const exiting = phase === "exiting";
  const backdropPhase = state.backdropPhase;
  const backdropExiting = backdropPhase === "exiting";
  const label = options.label ?? "";
  const description = options.description ?? "";
  const titled = config.titled && label !== "";
  // A host-supplied id stays live; the generated one is fixed for the
  // instance's life so an id reference to the panel never breaks.
  const panelId = (options.id ?? "") !== "" ? (options.id as string) : state.panelId;
  const titleId = `${panelId}-title`;
  const descriptionId = `${panelId}-description`;
  const stateName = open ? "open" : "closed";
  const modal = options.modal === true;
  const dismissible = options.dismissible === true;

  const slots: Record<
    string,
    SlotDefinition<PrimitiveDialogOptions, PrimitiveDialogState, PrimitiveDialogApi>
  > = {
    // The panel is the root: the component is the panel, so a marker there would
    // say nothing ("panel" is the command palette's name for its own dialog
    // root, base.css's hook).
    root: {
      tag: "div",
      role: config.role,
      portal: true,
      state: (): PrimitiveDialogPartState => panelPartState(state, options),
      attrs: (): Record<string, AttrValue> => ({
        role: config.role,
        id: panelId,
        "data-slot": `${config.family}-content`,
        // A dialog root is a focus landing site, never a tab stop.
        tabindex: -1,
        "aria-modal": modal ? "true" : undefined,
        "aria-labelledby": titled ? titleId : undefined,
        "aria-label": titled ? undefined : label !== "" ? label : undefined,
        "aria-describedby": description !== "" ? descriptionId : undefined,
        "data-state": stateName,
        "data-open": open ? "" : undefined,
        "data-closed": open ? undefined : "",
        "data-role": config.role,
        "data-modal": modal ? "" : undefined,
        "data-dismissible": dismissible ? "" : undefined,
        // While the exit plays the closed panel is still in the document: the
        // stylesheet's [data-ending-style] rule is what it fades with, and
        // `inert` keeps a reader on the page rather than in a dismissed layer.
        [STARTING_STYLE_ATTRIBUTE]: phase === "entering" ? "" : undefined,
        [ENDING_STYLE_ATTRIBUTE]: exiting ? "" : undefined,
        inert: exiting ? "" : undefined,
        hidden: open || exiting ? undefined : true,
      }),
      bind: (el, ctx) => bindDialogRoot(el, ctx),
    },
    // Rendered only for a modal dialog, as a sibling of the panel in the layer
    // root. The element is outside the panel's subtree, so the adapter's
    // dismissal binding sees a press on it as an outside press; it does not need
    // a listener of its own (and must not carry one: a second dismissal would
    // report an alert dialog's cancellation twice).
    backdrop: {
      tag: "div",
      portal: true,
      when: () => modal,
      attrs: (): Record<string, AttrValue> => ({
        "data-dialog-backdrop": "",
        "data-slot": `${config.family}-backdrop`,
        "data-state": stateName,
        "data-open": open ? "" : undefined,
        "data-closed": open ? undefined : "",
        "aria-hidden": "true",
        [STARTING_STYLE_ATTRIBUTE]: backdropPhase === "entering" ? "" : undefined,
        [ENDING_STYLE_ATTRIBUTE]: backdropExiting ? "" : undefined,
        hidden: open || backdropExiting ? undefined : true,
      }),
      bind: (el, ctx) => bindDialogBackdrop(el, ctx),
    },
    // The adapter's target: it exists in both states, so host content keeps its
    // own state across a close/open round trip.
    content: {
      tag: "div",
      attrs: (): Record<string, AttrValue> => ({ "data-slot": "content" }),
    },
    // The composition seam: an empty element that owns no box, so a panel that
    // is a flex or grid does not gain a gap around the host's parts.
    panel: {
      tag: "div",
      attrs: (): Record<string, AttrValue> => ({
        "data-slot": "panel-content",
        style: "display: contents",
      }),
    },
    // An alert dialog is named by the heading a reader can see; the plain dialog
    // leaves its heading to the host, so rendering one from `label` would paint
    // the same words twice.
    title: {
      tag: "h2",
      when: () => titled,
      state: () => ({ label }),
      attrs: (): Record<string, AttrValue> => ({
        id: titleId,
        "data-part": "title",
        "data-slot": `${config.family}-title`,
      }),
    },
    description: {
      tag: "p",
      when: () => description !== "",
      state: () => ({ text: description }),
      attrs: (): Record<string, AttrValue> => ({
        id: descriptionId,
        "data-part": "description",
        "data-slot": `${config.family}-description`,
      }),
    },
  };

  if (config.alert) {
    // The decision row and its two answers. The visible way out is the close
    // part, so the hook is `alert-dialog-close`.
    slots["actions"] = {
      tag: "div",
      attrs: (): Record<string, AttrValue> => ({ "data-part": "actions" }),
    };
    slots["cancel"] = {
      tag: "button",
      state: () => ({ label: options.cancelLabel ?? "Cancel" }),
      attrs: (): Record<string, AttrValue> => ({
        type: "button",
        "data-part": "cancel",
        "data-slot": `${config.family}-close`,
        "data-action": "cancel",
      }),
      on: (_current, _options, ctx) => ({
        click: () => {
          // An explicit answer closes even though the dialog is not dismissible.
          // Like a dismissal, it reports `onOpenChange` first and the answer
          // only once the close went ahead.
          if (ctx.api.close("close-press")) {
            ctx.emit("onCancel");
          }
        },
      }),
    };
    slots["confirm"] = {
      tag: "button",
      state: () => ({ label: options.confirmLabel ?? "Confirm" }),
      attrs: (): Record<string, AttrValue> => ({
        type: "button",
        "data-part": "confirm",
        "data-action": "confirm",
        // An alert dialog asks a person to decide; an agent answering it must
        // have that person's approval, worded by the dialog's own title.
        "data-agent-confirm": "",
      }),
      on: (_current, _options, ctx) => ({
        click: () => {
          if (ctx.api.close("confirm-press")) {
            ctx.emit("onConfirm");
          }
        },
      }),
    };
  }

  return slots;
}

const FAMILY_OPTION_SCHEMA: PropSchema<PrimitiveDialogOptions> = {
  open: "boolean",
  defaultOpen: "boolean",
  modal: "boolean",
  dismissible: "boolean",
  closeOnOutsidePress: "boolean",
  initialFocus: "string",
  trigger: "callback",
  label: "string",
  id: "id",
  description: "string",
  children: "list",
  onOpenChange: "callback",
  onDismissAttempt: "callback",
  idSeed: "id",
  inline: "boolean",
  persistentElements: "callback",
  confirmLabel: "string",
  cancelLabel: "string",
  onConfirm: "callback",
  onCancel: "callback",
};

/** A dialog: one modal panel over the page. */
export const dialogPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveDialogOptions,
  PrimitiveDialogState,
  PrimitiveDialogApi
>({
  name: "dialog",
  defaults: {
    defaultOpen: false,
    modal: true,
    dismissible: true,
    initialFocus: "first",
    label: "Dialog",
    id: "",
    description: "",
    children: [],
    confirmLabel: "Confirm",
    cancelLabel: "Cancel",
  },
  options: FAMILY_OPTION_SCHEMA,
  controlled: ["open"],
  state: (options) => initialState(options),
  api: (context) => familyApi(context, DIALOG),
  slots: (state, options) => familySlots(DIALOG, state, options),
  agent: {
    actions: {
      open: {},
      close: {},
      toggle: {},
    },
  },
});

/**
 * An alert dialog: the same panel, but a decision the user must answer.
 *
 * It never closes on an outside press, so the panel cannot disappear by an
 * accidental click, while Escape still closes it as a cancellation. It opens
 * onto its first control (Cancel, rendered first), so a keyboard user answers
 * it instead of hunting for the panel.
 */
export const alertDialogPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveAlertDialogOptions,
  PrimitiveDialogState,
  PrimitiveDialogApi
>({
  name: "alert-dialog",
  defaults: {
    defaultOpen: false,
    modal: true,
    dismissible: true,
    initialFocus: "first",
    label: "Alert",
    id: "",
    description: "",
    children: [],
    confirmLabel: "Confirm",
    cancelLabel: "Cancel",
  },
  options: FAMILY_OPTION_SCHEMA,
  controlled: ["open"],
  state: (options) => initialState(options),
  api: (context) => familyApi(context, ALERT_DIALOG),
  slots: (state, options) => familySlots(ALERT_DIALOG, state, options),
  agent: {
    actions: {
      open: {},
      close: {},
      toggle: {},
    },
  },
});
