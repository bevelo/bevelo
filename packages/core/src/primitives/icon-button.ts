// An icon-only button, on the headless kernel.
//
// It is a button, not a second button: the press machine, the pending state and
// the form type are ./button-core's, and this primitive only writes the facts a
// button has no prop for — its accessible name, its size, its material and the
// pressed state of a toolbar toggle.
//
// The markup keeps the component's shape so the stylesheet keeps working:
//
//   div[data-slot=icon-button-wrapper][data-icon-button][data-size][data-variant]
//     span[data-icon-button-host]           (display: contents)
//       button[data-slot=button]            the shared root attrs
//         span[data-slot=content]           host content
//
// The wrapper takes no box (`display: contents`), which is what lets an icon
// button be placed in a toolbar by its own geometry. The hosted button keeps its
// own `data-slot="button"`: overwriting it would take the button's styles away
// from the thing the icon button is a variant of, so the variant is marked on the
// wrapper (`data-icon-button`) instead.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import type { AttrValue } from "../description";
import {
  buttonAttrs,
  buttonListeners,
  buttonPartState,
  createButtonApi,
  initialButtonState,
  syncButtonState,
} from "./button-core";
import type { ButtonLikeApi, ButtonLikeOptions, ButtonLikeState } from "./button-core";

export type IconButtonSize = "sm" | "md" | "lg";
export type IconButtonVariant = "ghost" | "outline" | "secondary";

export type PrimitiveIconButtonOptions = Omit<ButtonLikeOptions, "variant"> & {
  /** The accessible name. An icon has none of its own. */
  label?: string;
  size?: IconButtonSize;
  variant?: IconButtonVariant;
  /** Whether the button is currently pressed, for a toggle in a toolbar. */
  active?: boolean;
  /** Publish the button's `content` part. Defaults to true. */
  contentSlot?: boolean;
};

export type PrimitiveIconButtonState = ButtonLikeState & {
  size: IconButtonSize;
  variant: IconButtonVariant;
  active: boolean;
};

export type PrimitiveIconButtonApi = ButtonLikeApi;

function iconState(options: PrimitiveIconButtonOptions): PrimitiveIconButtonState {
  return {
    ...initialButtonState(options),
    size: options.size ?? "md",
    variant: options.variant ?? "ghost",
    active: options.active === true,
  };
}

function iconSync(options: PrimitiveIconButtonOptions): Partial<PrimitiveIconButtonState> {
  return {
    ...syncButtonState(options),
    size: options.size ?? "md",
    variant: options.variant ?? "ghost",
    active: options.active === true,
  };
}

/**
 * The button's own attributes plus the three facts only an icon button has.
 *
 * The shared render decides disabled, aria-disabled, aria-busy, data-state and
 * data-variant; this adds the name, the size and the pressed state.
 */
function iconButtonAttrs(
  state: PrimitiveIconButtonState,
  options: PrimitiveIconButtonOptions,
): Record<string, AttrValue> {
  return {
    ...buttonAttrs(state, { ...options, composed: true }),
    "aria-label": options.label === undefined || options.label === "" ? undefined : options.label,
    "data-size": state.size,
    "aria-pressed": state.active ? "true" : undefined,
    "data-active": state.active ? "" : undefined,
  };
}

function iconPartState(
  state: PrimitiveIconButtonState,
  options: PrimitiveIconButtonOptions,
): Record<string, unknown> {
  return {
    ...buttonPartState(state, { ...options, composed: true }),
    size: state.size,
    variant: state.variant,
    active: state.active,
    label: state.label,
  };
}

export const iconButtonPrimitive = definePrimitive<
  PrimitiveIconButtonOptions,
  PrimitiveIconButtonState,
  PrimitiveIconButtonApi
>({
  name: "icon-button",
  defaults: {
    disabled: false,
    type: "button",
    label: "",
    size: "md",
    variant: "ghost",
    active: false,
    contentSlot: true,
  },
  options: {
    disabled: "boolean",
    focusableWhenDisabled: "boolean",
    type: "string",
    label: "string",
    size: "string",
    variant: "string",
    active: "boolean",
    contentSlot: "boolean",
    onClick: "callback",
    onPress: "callback",
  },
  aliasedAs: { onClick: ["onPress"] },
  state: (options) => iconState(options),
  sync: (options) => iconSync(options),
  api: (context) => createButtonApi(context),
  slots: (_state, options): Record<
    string,
    SlotDefinition<PrimitiveIconButtonOptions, PrimitiveIconButtonState, PrimitiveIconButtonApi>
  > => ({
    root: {
      tag: "div",
      state: (current) => iconPartState(current, options),
      attrs: (current): Record<string, AttrValue> => ({
        "data-slot": "icon-button-wrapper",
        "data-part": "wrapper",
        "data-icon-button": "",
        "data-size": current.size,
        "data-variant": current.variant,
        "data-disabled": current.disabled ? "" : undefined,
        style: "display: contents",
      }),
    },
    host: {
      tag: "span",
      state: (current) => iconPartState(current, options),
      attrs: () => ({
        "data-icon-button-host": "",
        style: "display: contents",
      }),
    },
    button: {
      tag: "button",
      state: (current) => iconPartState(current, options),
      attrs: (current) => iconButtonAttrs(current, options),
      on: (_current, _options, ctx) => buttonListeners(ctx.api, () => options),
    },
    content: {
      tag: "span",
      when: () => options.contentSlot !== false,
      attrs: () => ({ "data-slot": "content", "data-part": "content" }),
      state: (current) => iconPartState(current, options),
    },
  }),
});
