// A collapsible primitive: one trigger, one panel, and the smallest correct
// disclosure.
//
// This is the one component of the disclosure pair whose interaction is a
// machine, and the machine is the open model in ../foundation/disclosure/open:
// "open" and "closed" are two values with one named transition between them, a
// disabled trigger guards that transition, and the host's `open` wins over the
// component's copy. The kernel supplies the rest — a controlled key that a local
// write cannot overwrite, and one report per gesture.
//
// What the primitive owns:
//
// - the state: `open` (the host's value when it controls the component, else the
//   uncontrolled copy) and `disabled`;
// - the api: `open`, `toggle()` (a press; refuses while disabled and reports
//   `onOpenChange` with details whose `cancel()` keeps the current value),
//   `reveal()` (find in page matched the closed panel) and `setOpen()` (the
//   host's channel: it ignores `disabled` and reports nothing);
// - the ids: the `-trigger`/`-panel` pair, from the host's `id` or from an id
//   the primitive generates at creation. `idSeed` is the adapter's channel for a
//   document-unique, render-stable prefix (React's useId, Solid's
//   createUniqueId), so a server render and its hydration pass agree.
//
// Parts:
//
//   root     the disclosure's box: data-slot/data-part "collapsible", the state
//            and the variant hook a stylesheet selects.
//   trigger  a button: the id, `aria-expanded`, `aria-controls` (only while the
//            panel exists), the native `disabled` and `aria-disabled` (only
//            `aria-disabled` with `focusableWhenDisabled`, so it stays
//            focusable), and the Enter/Space paths with the native click
//            default prevented.
//   panel    the region. It is in the DOM while open and, while closed, only
//            with `keepMounted` (hidden) or `hiddenUntilFound`
//            (`hidden="until-found"`, which find in page can reveal). With
//            `animatePanel` its binding keeps it while it animates out, writes
//            `--collapsible-panel-height` and `-width` for a height animation
//            and reports `onOpenChangeComplete` once the animation ends.
//
// `changeDetails` passes `onOpenChange` cancellable details as its second
// argument.
//
// `collapsible` is also published as an alias part of `root` (the same element),
// because the generated composition surface exports `CollapsibleSurface` under
// that name; the alias gives that export and its `data-part` a real element.
//
// With `animatePanel`, focus inside a panel that closes moves to the trigger.
//
// @stable

import { inputKey, preventInputDefault } from "../kernel/input";
import { definePrimitive } from "../primitive";
import { generateId } from "../id";
import type { AttrValue } from "../description";
import { openState, resolveOpen, toggleOpen } from "../foundation/disclosure/open";
import { bindDisclosurePanel } from "../bindings/disclosure-panel";
import { createDetails } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";

/**
 * Why a collapsible opened or closed: its trigger was pressed, or find in page
 * matched text in its closed panel.
 */
export type CollapsibleOpenChangeReason = "trigger-press" | "find-in-page" | "imperative";

/** The presentation variants the stylesheet defines. */
export type PrimitiveCollapsibleVariant = "default" | "card" | "ghost";

export type PrimitiveCollapsibleOptions = {
  /** The host's value. A present value makes the disclosure controlled. */
  open?: boolean;
  /** What is open when the host does not control it. */
  defaultOpen?: boolean;
  /** Refuses every press. */
  disabled?: boolean;
  /** Presentation variant: "card" frames the box, "ghost" is a bare trigger. */
  variant?: PrimitiveCollapsibleVariant;
  /** The trigger's text. */
  label?: string;
  /** Id prefix for the trigger and panel ids. */
  id?: string;
  /**
   * A stable, document-unique seed for the generated ids. The adapter supplies
   * it; a host never has to. It is not written on any element.
   */
  idSeed?: string;
  /**
   * Reports the next value; the host owns what follows. `details.cancel()`
   * keeps the current one.
   */
  onOpenChange?: (open: boolean, details: ChangeDetails<CollapsibleOpenChangeReason>) => void;
  /** Reports that the panel finished opening or closing, after any animation. */
  onOpenChangeComplete?: (open: boolean) => void;
  /**
   * Passes cancellable details with each change report: the change callback
   * gets `(value, details)`, and `details.cancel()` keeps the current value.
   * @defaultValue false
   */
  changeDetails?: boolean;
  /**
   * Binds each panel: it stays painted while it animates out, writes its size
   * variables, reports `onOpenChangeComplete`, opens on a find in page match
   * and hands focus to its trigger when it closes around it.
   * @defaultValue false
   */
  animatePanel?: boolean;
  /**
   * Writes only `aria-disabled` on a disabled trigger, without the native
   * `disabled`, so it stays focusable. @defaultValue false
   */
  focusableWhenDisabled?: boolean;
  /** Keeps the closed panel in the page, hidden. */
  keepMounted?: boolean;
  /**
   * Keeps the closed panel in the page as `hidden="until-found"`, so find in
   * page can match its text and open it.
   */
  hiddenUntilFound?: boolean;
};

export type PrimitiveCollapsibleState = {
  /** True while open: the host's value when controlled, else the local copy. */
  open: boolean;
  disabled: boolean;
  /** The generated id prefix, allocated once at creation. */
  autoId: string;
  /** True while a closed panel is still painted, animating out. */
  exiting: boolean;
};

export type PrimitiveCollapsibleApi = {
  /** What is open right now. */
  readonly open: boolean;
  /** The same read as `open`, as a method. */
  isOpen(): boolean;
  /** Toggles, exactly as a press on the trigger would. */
  toggle(event?: Event): void;
  /** Opens the panel for a find in page match, unless the host cancels. */
  reveal(event?: Event): void;
  /** The host's channel: opens or closes regardless of the disabled prop. */
  setOpen(open: boolean): void;
  /** A controller's channel: the same, reported as an imperative change. */
  requestOpen(open: boolean): void;
  /** How the panel shows when it opens: with the page, at once, or animated. */
  panelOpening(): "mount" | "instant" | "animate";
  /** Keeps a closed panel painted while it animates out, or lets it go. */
  panelExiting(exiting: boolean): void;
  /** The panel finished opening or closing. */
  panelSettled(open: boolean): void;
};

/**
 * The generated id prefix for one instance.
 *
 * A seed (the adapter's useId) replaces the counter, so the ids are a function
 * of the instance rather than of traversal order and are identical on both sides
 * of a server render. Without one the document sequence answers, as it does for
 * every other component.
 *
 * Allocated at creation even when the host passes `id`: the host's id may change
 * or go away during the instance's life and the fallback still has to be stable.
 * The cost is one counter value of this component's own sequence, which no other
 * kind of id shares.
 */
function generatedId(options: PrimitiveCollapsibleOptions, name: string): string {
  return generateId(name, options.idSeed);
}

/** The id prefix the trigger and panel are built from. */
function prefixOf(
  state: PrimitiveCollapsibleState,
  options: PrimitiveCollapsibleOptions,
): string {
  return options.id !== undefined && options.id !== "" ? options.id : state.autoId;
}

export const collapsiblePrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveCollapsibleOptions,
  PrimitiveCollapsibleState,
  PrimitiveCollapsibleApi
>({
  name: "collapsible",
  defaults: {
    defaultOpen: false,
    disabled: false,
    variant: "default",
    label: "",
    id: "",
  },
  options: {
    open: "boolean",
    defaultOpen: "boolean",
    disabled: "boolean",
    variant: "string",
    label: "string",
    id: "id",
    idSeed: "id",
    onOpenChange: "callback",
    onOpenChangeComplete: "callback",
    keepMounted: "boolean",
    hiddenUntilFound: "boolean",
    changeDetails: "boolean",
    animatePanel: "boolean",
    focusableWhenDisabled: "boolean",
  },
  controlled: ["open"],
  state: (options) => ({
    open: resolveOpen(options.open, options.defaultOpen === true),
    disabled: options.disabled === true,
    autoId: generatedId(options, "collapsible"),
    exiting: false,
  }),
  sync: (options) => ({ disabled: options.disabled === true }),
  api: ({ get, set, options, emit }) => {
    // Why the panel opened, until it settles. Undefined for a panel open from
    // the first paint or by the host's value, which shows without animating.
    let openedBy: CollapsibleOpenChangeReason | undefined;
    const request = (next: boolean, reason: CollapsibleOpenChangeReason, event?: Event): void => {
      if (options().changeDetails === true) {
        const details = createDetails<CollapsibleOpenChangeReason>({ reason, event });
        emit("onOpenChange", next, details);
        if (details.canceled) {
          return;
        }
      } else {
        (emit as (name: "onOpenChange", open: boolean) => void)("onOpenChange", next);
      }
      openedBy = next ? reason : undefined;
      // A controlled disclosure ignores this write (the kernel latches `open`)
      // and still reports, which is what lets the host decide.
      set({ open: next });
    };
    return {
      get open(): boolean {
        return get().open;
      },
      isOpen(): boolean {
        return get().open;
      },
      toggle(event?: Event): void {
        if (options().disabled === true) {
          return;
        }
        request(toggleOpen(get().open), "trigger-press", event);
      },
      reveal(event?: Event): void {
        if (!get().open) {
          request(true, "find-in-page", event);
        }
      },
      setOpen(open: boolean): void {
        // The host's channel: no disabled guard and no report.
        openedBy = open ? "trigger-press" : undefined;
        set({ open });
      },
      requestOpen(open: boolean): void {
        // A controller's channel: reported like a press, so a controlled host
        // follows it and can refuse it, and not refused by `disabled`.
        request(open, "imperative");
      },
      panelOpening() {
        return openedBy === undefined ? "mount" : openedBy === "find-in-page" ? "instant" : "animate";
      },
      panelExiting(exiting: boolean): void {
        if (get().exiting !== exiting) {
          set({ exiting });
        }
      },
      panelSettled(open: boolean): void {
        openedBy = undefined;
        emit("onOpenChangeComplete", open);
      },
    };
  },
  slots: (_state, options) => {
    const variant = options.variant ?? "default";
    const retained = options.keepMounted === true || options.hiddenUntilFound === true;
    const panelPresent = (current: PrimitiveCollapsibleState): boolean =>
      current.open || current.exiting || retained;

    /** The disclosure's box; shared by `root` and its `collapsible` alias. */
    const rootAttrs = (
      current: PrimitiveCollapsibleState,
    ): Record<string, AttrValue> => ({
      "data-slot": "collapsible",
      "data-part": "collapsible",
      "data-state": openState(current.open),
      "data-open": current.open ? "" : undefined,
      "data-closed": current.open ? undefined : "",
      "data-variant": variant === "default" ? undefined : variant,
      "data-disabled": current.disabled ? "" : undefined,
    });

    const rootState = (
      current: PrimitiveCollapsibleState,
    ): Record<string, unknown> => ({
      open: current.open,
      state: openState(current.open),
      disabled: current.disabled,
      variant,
    });

    return {
      root: {
        tag: "div",
        state: rootState,
        attrs: rootAttrs,
      },
      // The same element under the name the exported `CollapsibleSurface`
      // resolves to.
      collapsible: {
        tag: "div",
        state: rootState,
        attrs: rootAttrs,
      },
      trigger: {
        tag: "button",
        state: (current: PrimitiveCollapsibleState) => ({
          open: current.open,
          state: openState(current.open),
          disabled: current.disabled,
        }),
        attrs: (current: PrimitiveCollapsibleState): Record<string, AttrValue> => {
          const prefix = prefixOf(current, options);
          return {
            type: "button",
            "data-slot": "collapsible-trigger",
            "data-part": "trigger",
            id: prefix + "-trigger",
            "aria-expanded": current.open ? "true" : "false",
            // Written only while the panel is in the DOM: a reference that does
            // not resolve is a broken relationship, not a promise of one.
            "aria-controls": panelPresent(current) ? prefix + "-panel" : undefined,
            // With `focusableWhenDisabled`, aria-disabled only: a disabled
            // trigger stays focusable, so a keyboard user still finds it and
            // hears that it is disabled.
            disabled: current.disabled && options.focusableWhenDisabled !== true ? true : undefined,
            "aria-disabled": current.disabled ? "true" : undefined,
            "data-state": openState(current.open),
            "data-open": current.open ? "" : undefined,
            "data-closed": current.open ? undefined : "",
            "data-variant": variant === "ghost" ? "ghost" : undefined,
            "data-disabled": current.disabled ? "" : undefined,
          };
        },
        on: (current, _options, ctx) => ({
          click: (event) => {
            const el = event.currentTarget as HTMLElement | null;
            // Safari doesn't focus a button on click, so the next Tab would
            // start from the page.
            if (el !== null && el.ownerDocument.activeElement !== el) {
              el.focus({ preventScroll: true });
            }
            ctx.api.toggle(event);
          },
          keydown: (event) => {
            if (current.disabled) {
              return;
            }
            const key = inputKey(event);
            if (key !== "Enter" && key !== " " && key !== "Spacebar") {
              return;
            }
            // preventDefault keeps the native button from also firing its click
            // for this press, which would toggle twice.
            preventInputDefault(event);
            ctx.api.toggle(event as Event);
          },
        }),
        // A trigger rendered as another element still has to be a button.
        bind: (el) => {
          if (el.tagName === "BUTTON") {
            return;
          }
          if (!el.hasAttribute("role")) {
            el.setAttribute("role", "button");
          }
          if (!el.matches("a[href]") && !el.hasAttribute("tabindex")) {
            el.setAttribute("tabindex", "0");
          }
        },
      },
      panel: {
        tag: "div",
        role: "region",
        when: panelPresent,
        state: (current: PrimitiveCollapsibleState): Record<string, unknown> => ({
          open: current.open,
          state: openState(current.open),
          disabled: current.disabled,
        }),
        attrs: (current: PrimitiveCollapsibleState): Record<string, AttrValue> => {
          const prefix = prefixOf(current, options);
          const shown = current.open || current.exiting;
          return {
            "data-slot": "collapsible-panel",
            "data-part": "panel",
            id: prefix + "-panel",
            role: "region",
            "aria-labelledby": prefix + "-trigger",
            hidden: shown ? undefined : options.hiddenUntilFound === true ? "until-found" : true,
            "data-state": openState(current.open),
            "data-open": current.open ? "" : undefined,
            "data-closed": current.open ? undefined : "",
          };
        },
        bind: (el, ctx) => {
          if (ctx.options().animatePanel !== true) {
            return undefined;
          }
          return bindDisclosurePanel(el, {
            sizeVariable: "--collapsible-panel",
            isOpen: () => ctx.get().open,
            isFindable: () => ctx.options().hiddenUntilFound === true,
            opening: () => ctx.api.panelOpening(),
            reveal: (event) => ctx.api.reveal(event),
            trigger: () => {
              const prefix = prefixOf(ctx.get(), ctx.options());
              return el.ownerDocument.getElementById(prefix + "-trigger");
            },
            subscribe: ctx.subscribeFirst ?? ctx.subscribe,
            setExiting: (exiting) => ctx.api.panelExiting(exiting),
            settled: (open) => ctx.api.panelSettled(open),
          });
        },
      },
    };
  },
  agent: {
    actions: {
      toggle: {},
      setOpen: { args: { open: "boolean" } },
    },
  },
});
