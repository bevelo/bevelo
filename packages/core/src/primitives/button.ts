// The button, on the headless kernel.
//
// One element, one press machine, two attribute renders. The machine lives in
// ./button-core and is shared with the icon button and the input group's
// trailing button, so `pending`, the error a rejected promise leaves behind,
// the keyboard path and the submit/reset exception exist once.
//
// - `composed` (the default) is the component's primary render: data-state is
//   idle|pending|disabled and data-variant is always written.
// - `composed: false` is the reference kit's single-node button: no data-state,
//   no default data-variant.
// - `contentSlot: false` drops the `content` part. A host that renders one
//   element (React's `InlineButton`) has nowhere to put it; a host with a
//   container renders the part and places its own children inside.
//
// The machine itself is not a mode: an alias, a promise, a synchronous throw and
// a disabled press behave the same whichever render an adapter chooses.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import {
  buttonAttrs,
  buttonListeners,
  buttonPartState,
  createButtonApi,
  initialButtonState,
  syncButtonState,
} from "./button-core";
import type { ButtonLikeApi, ButtonLikeOptions, ButtonLikeState } from "./button-core";

export type PrimitiveButtonOptions = ButtonLikeOptions & {
  /** The composed attribute render (data-state, data-variant). Defaults to true. */
  composed?: boolean;
  /** Publish the `content` part. Defaults to true. */
  contentSlot?: boolean;
};

export type PrimitiveButtonState = ButtonLikeState;

export type PrimitiveButtonApi = ButtonLikeApi;

export const buttonPrimitive = definePrimitive<
  PrimitiveButtonOptions,
  PrimitiveButtonState,
  PrimitiveButtonApi
>({
  name: "button",
  defaults: {
    disabled: false,
    type: "button",
    variant: "secondary",
    label: "",
    composed: true,
    contentSlot: true,
  },
  options: {
    disabled: "boolean",
    focusableWhenDisabled: "boolean",
    type: "string",
    variant: "string",
    label: "string",
    composed: "boolean",
    contentSlot: "boolean",
    onClick: "callback",
    onPress: "callback",
  },
  aliasedAs: { onClick: ["onPress"] },
  state: (options) => initialButtonState(options),
  sync: (options) => syncButtonState(options),
  api: (context) => createButtonApi(context),
  slots: (_state, options): Record<string, SlotDefinition<PrimitiveButtonOptions, PrimitiveButtonState, PrimitiveButtonApi>> => ({
    root: {
      tag: "button",
      state: (current) => buttonPartState(current, options),
      attrs: (current) => buttonAttrs(current, options),
      on: (_current, _options, ctx) =>
        buttonListeners(ctx.api, () => options),
    },
    content: {
      tag: "span",
      when: () => options.contentSlot !== false,
      attrs: () => ({ "data-slot": "content", "data-part": "content" }),
      state: (current) => buttonPartState(current, options),
    },
  }),
});

// ---------------------------------------------------------------------------
// The rest of the family
// ---------------------------------------------------------------------------
//
// An icon button, an input group and a button group are the same family and are
// defined in their own modules. They are re-exported here because
// `@ui-kit/core/primitives/button` is the one primitive subpath the package
// export map declares today; the wrapper packages import from it rather than
// from a deep path. Adding `./primitives/icon-button`, `./primitives/input-group`
// and `./primitives/button-group` to packages/core/package.json (and the names
// below to packages/core/src/index.ts) is a shared-file change, recorded as an
// export need; once it lands these re-exports can stay as a convenience or be
// removed with no consumer change beyond the import path.
export { iconButtonPrimitive } from "./icon-button";
export { inputGroupPrimitive } from "./input-group";
export { buttonGroupPrimitive } from "./button-group";
