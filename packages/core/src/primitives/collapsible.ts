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
//   `onOpenChange`), and `setOpen()` (the host's channel: it ignores `disabled`
//   and reports nothing, exactly as the view-based component's `api.setOpen`
//   does);
// - the ids: the `-trigger`/`-panel` pair, from the host's `id` or from an id
//   the primitive generates at creation. `idSeed` is the adapter's channel for a
//   document-unique, render-stable prefix (React's useId, Solid's
//   createUniqueId), so a server render and its hydration pass agree.
//
// Parts:
//
//   root     the disclosure's box: data-slot/data-part "collapsible", the state
//            and the variant hook a stylesheet selects.
//   trigger  a native button: the id, `aria-expanded`, `aria-controls` (only
//            while the panel exists), the native `disabled` *and* aria-disabled,
//            and the Enter/Space paths with the native click default prevented.
//   panel    the region, present only while open. The kernel renders nothing for
//            a closed disclosure: closed content in the DOM has to be hidden from
//            assistive technology and can still be found by find-in-page. A host
//            that wants to animate the close renders the panel itself.
//
// `collapsible` is also published as an alias part of `root` (the same element),
// because the composition surface the kit generated for this component exports
// `CollapsibleSurface` under the component's own name; the alias keeps that
// exported name and its `data-part` meaningful on the primitive path.
//
// The primitive does not own focus: focusing an element is DOM and the kernel
// has none. The adapter focuses the trigger when `api.setOpen` is called.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { inputKey, preventInputDefault } from "../kernel/input";
import { definePrimitive } from "../primitive";
import { createIdSequence, createInstanceId } from "../id";
import type { AttrValue } from "../description";
import { openState, resolveOpen, toggleOpen } from "../foundation/disclosure/open";

/** The presentation variants the reference authors. */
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
  /** Reports the next value; the host owns what follows. */
  onOpenChange?: (open: boolean) => void;
};

export type PrimitiveCollapsibleState = {
  /** True while open: the host's value when controlled, else the local copy. */
  open: boolean;
  disabled: boolean;
  /** The generated id prefix, allocated once at creation. */
  autoId: string;
};

export type PrimitiveCollapsibleApi = {
  /** What is open right now. */
  readonly open: boolean;
  /** The view-based component's name for the same read. */
  isOpen(): boolean;
  /** Toggles, exactly as a press on the trigger would. */
  toggle(): void;
  /** The host's channel: opens or closes regardless of the disabled prop. */
  setOpen(open: boolean): void;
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
  const seed = options.idSeed;
  if (seed !== undefined && seed !== "") {
    return createIdSequence(seed).next(name);
  }
  return createInstanceId(name);
}

/** The id prefix the trigger and panel are built from. */
function prefixOf(
  state: PrimitiveCollapsibleState,
  options: PrimitiveCollapsibleOptions,
): string {
  return options.id !== undefined && options.id !== "" ? options.id : state.autoId;
}

export const collapsiblePrimitive = definePrimitive<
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
  },
  controlled: ["open"],
  state: (options) => ({
    open: resolveOpen(options.open, options.defaultOpen === true),
    disabled: options.disabled === true,
    autoId: generatedId(options, "collapsible"),
  }),
  sync: (options) => ({ disabled: options.disabled === true }),
  api: ({ get, set, options, emit }) => ({
    get open(): boolean {
      return get().open;
    },
    isOpen(): boolean {
      return get().open;
    },
    toggle(): void {
      if (options().disabled === true) {
        return;
      }
      const next = toggleOpen(get().open);
      // A controlled disclosure ignores this write (the kernel latches `open`)
      // and still reports, which is what lets the host decide.
      set({ open: next });
      emit("onOpenChange", next);
    },
    setOpen(open: boolean): void {
      // The host's channel: no disabled guard and no report, like the
      // view-based component's `set` transition, which had no effect.
      set({ open });
    },
  }),
  slots: (_state, options) => {
    const variant = options.variant ?? "default";

    /** The disclosure's box; shared by `root` and its `collapsible` alias. */
    const rootAttrs = (
      current: PrimitiveCollapsibleState,
    ): Record<string, AttrValue> => ({
      "data-slot": "collapsible",
      "data-part": "collapsible",
      "data-state": openState(current.open),
      "data-open": current.open ? "" : undefined,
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
      // The component's own name for the same element, kept so the exported
      // `CollapsibleSurface` still resolves to a real part.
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
            "aria-controls": current.open ? prefix + "-panel" : undefined,
            // Both the native attribute and aria-disabled are written: one
            // answers "can I press it", the other "will it be announced".
            disabled: current.disabled ? true : undefined,
            "aria-disabled": current.disabled ? "true" : undefined,
            "data-state": openState(current.open),
            "data-open": current.open ? "" : undefined,
            "data-variant": variant === "ghost" ? "ghost" : undefined,
            "data-disabled": current.disabled ? "" : undefined,
          };
        },
        on: (current, _options, ctx) => ({
          click: () => ctx.api.toggle(),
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
            ctx.api.toggle();
          },
        }),
      },
      panel: {
        tag: "div",
        role: "region",
        when: (current: PrimitiveCollapsibleState) => current.open,
        state: (): Record<string, unknown> => ({ open: true, state: "open" }),
        attrs: (current: PrimitiveCollapsibleState): Record<string, AttrValue> => {
          const prefix = prefixOf(current, options);
          return {
            "data-slot": "collapsible-panel",
            "data-part": "panel",
            id: prefix + "-panel",
            role: "region",
            "aria-labelledby": prefix + "-trigger",
            "data-state": "open",
            "data-open": "",
          };
        },
      },
    };
  },
  agent: {
    actions: ["toggle", "setOpen"],
  },
});
