// An alert: a message in a bordered surface, which can be dismissed.
//
// The same decisions the view-based component makes (./components/alert), kept
// here because this is the canonical definition now: the severity picks the live
// region, dismissal is one-way, and the close button and the copy are separate
// parts so an adapter can place them on host elements.
//
// Dismissal is the primitive's only transition, and it is final. A dismissed
// alert reports once and stays dismissed; the host decides when to mount a new
// one. The alternative — a toggle — would reopen a message by pressing its close
// button twice. The state is explicit rather than a boolean a handler checks:
// `api.dismiss()` is a no-op after the first call, so a second click cannot
// report a second dismissal.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";

/**
 * The severities. Kept in step with ./components/alert's ALERT_VARIANTS by the
 * primitive options type: the wrapper's public `AlertVariant` is the component's
 * union, so a variant added there is a compile error here rather than silent
 * drift.
 */
export const PRIMITIVE_ALERT_VARIANTS = ["info", "success", "warning", "destructive"] as const;

export type PrimitiveAlertVariant = (typeof PRIMITIVE_ALERT_VARIANTS)[number];

export type PrimitiveAlertOptions = {
  variant?: PrimitiveAlertVariant;
  /** The headline. */
  title?: string;
  /** The sentence under the headline. */
  description?: string;
  /**
   * The leading content, reserved so a composition root does not write it onto
   * the element. The nodes stay with the adapter — the kernel has no way to
   * render content — and the *adapter* decides whether to render the icon part;
   * a composition host renders `AlertIcon` with the icon as its children.
   */
  leading?: unknown;
  /** Renders the close part. Without a handler it still dismisses. */
  dismissible?: boolean;
  /** The close button's accessible name; an empty string drops the label. */
  closeLabel?: string;
  /** Reported once, when the alert leaves. */
  onDismiss?: () => void;
};

export type PrimitiveAlertState = {
  dismissed: boolean;
};

export type PrimitiveAlertApi = {
  dismiss(): void;
  readonly dismissed: boolean;
};

const DEFAULT_CLOSE_LABEL = "Dismiss";


export const alertPrimitive = definePrimitive<
  PrimitiveAlertOptions,
  PrimitiveAlertState,
  PrimitiveAlertApi
>({
  name: "alert",
  defaults: {
    variant: "info",
    title: "",
    description: "",
    leading: [],
    dismissible: false,
    closeLabel: DEFAULT_CLOSE_LABEL,
  },
  options: {
    variant: "string",
    title: "string",
    description: "string",
    leading: "value",
    dismissible: "boolean",
    closeLabel: "string",
    onDismiss: "callback",
  },
  state: () => ({ dismissed: false }),
  api: ({ get, set, emit }) => ({
    dismiss() {
      // The graph's one edge, checked rather than assumed: a dismissed alert has
      // no events, so a second press cannot report another dismissal.
      if (get().dismissed) {
        return;
      }
      set({ dismissed: true });
      emit("onDismiss");
    },
    get dismissed() {
      return get().dismissed;
    },
  }),
  slots: (state, options) => {
    const variant = options.variant ?? "info";
    // An error or a warning interrupts the reader; an informational or success
    // note waits its turn. One role for every variant would make "Saved"
    // interrupt a screen reader mid-word.
    const urgent = variant === "warning" || variant === "destructive";
    const dismissed = state.dismissed;
    const closeLabel = options.closeLabel ?? DEFAULT_CLOSE_LABEL;
    const root = {
      tag: "div",
      state: () => ({
        variant,
        dismissed,
        state: dismissed ? "dismissed" : "visible",
      }),
      attrs: (): Record<string, AttrValue> => ({
        role: urgent ? "alert" : "status",
        "aria-live": urgent ? "assertive" : "polite",
        "data-slot": "alert",
        "data-variant": variant,
        "data-state": dismissed ? "dismissed" : "visible",
        // A dismissed alert stays mounted and hidden, so the patch keeps its
        // nodes instead of removing a subtree the host may still be holding.
        hidden: dismissed ? true : undefined,
      }),
    };
    // A content part has no `when`: a composition host that renders AlertIcon
    // wants it, and the wrapper omits the parts it should not show. The close
    // control is the exception — its presence is the `dismissible` option.
    return {
      root,
      icon: {
        tag: "div",
        state: () => ({ variant }),
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "alert-icon",
          "data-part": "icon",
          "aria-hidden": "true",
        }),
      },
      // The headline and the sentence are parts of their own because reading
      // order is the message: a title under the paragraph it heads is announced
      // last.
      title: {
        tag: "div",
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "alert-title",
          "data-part": "title",
        }),
      },
      description: {
        tag: "div",
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "alert-description",
          "data-part": "description",
        }),
      },
      /** Where the adapter puts the host's content, between the copy and the close. */
      content: {
        tag: "div",
        attrs: (): Record<string, AttrValue> => ({ "data-slot": "content" }),
      },
      close: {
        tag: "button",
        when: (_current, current) => current.dismissible === true,
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          "data-slot": "alert-close",
          "data-part": "close",
          "aria-label": closeLabel === "" ? undefined : closeLabel,
        }),
        on: (_current, _currentOptions, ctx) => ({
          click: () => ctx.api.dismiss(),
        }),
      },
    };
  },
});
