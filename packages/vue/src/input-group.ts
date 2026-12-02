// The Vue adapter for `InputGroup` on the headless path: composes
// `inputGroupPrimitive` for layout and `buttonPrimitive` for the optional
// trailing action button.
//
// @experimental: the core primitive is new; the shape may change in any minor
// release.

import { defineComponent, h, Fragment, onBeforeUnmount } from "vue";
import { buttonPrimitive } from "@bevelo/core";
import { inputGroupPrimitive } from "@bevelo/core/primitives/button";
import type { Child } from "@bevelo/core";
import { descriptionNodes, isDescriptionList } from "./describe";
import { usePrimitive, renderPart } from "./headless";

const INPUT_GROUP_STRIP = ["onButtonClick"] as const;

function stripOwnedAttrs(attrs: Record<string, unknown>, owned: readonly string[]): Record<string, unknown> {
  const host: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(attrs)) {
    if (owned.includes(key)) continue;
    host[key] = value;
  }
  return host;
}

export const InputGroup = defineComponent({
  name: "InputGroup",
  inheritAttrs: false,
  props: {
    addonStart: { type: String, required: false },
    addonEnd: { type: String, required: false },
    buttonLabel: { type: String, required: false },
    buttonDisabled: { type: Boolean, required: false, default: undefined },
    label: { type: String, required: false },
    disabled: { type: Boolean, required: false, default: undefined },
    invalid: { type: Boolean, required: false, default: undefined },
    children: { type: Array, required: false },
  },
  setup(props, { attrs, slots }) {
    let disposed = false;
    onBeforeUnmount(() => {
      disposed = true;
    });

    const handle = usePrimitive(inputGroupPrimitive, () => ({
      addonStart: props.addonStart,
      addonEnd: props.addonEnd,
      buttonLabel: props.buttonLabel,
      buttonDisabled: props.buttonDisabled,
      label: props.label,
      disabled: props.disabled,
      invalid: props.invalid,
    }));

    const buttonHandle = usePrimitive(buttonPrimitive, () => ({
      disabled: props.buttonDisabled === true || props.disabled === true,
      label: props.buttonLabel,
      contentSlot: false,
      onClick: (event: unknown) => {
        if (disposed) return;
        const listener = attrs["onButtonClick"];
        if (typeof listener === "function") {
          (listener as (ev: Event | undefined) => void)(
            typeof Event !== "undefined" && event instanceof Event ? event : undefined,
          );
        }
      },
    }));

    return () => {
      void handle.revision.value;
      void buttonHandle.revision.value;
      const described = isDescriptionList(props.children) ? (props.children as readonly Child[]) : undefined;
      const content = renderPart(
        handle,
        "content",
        { key: "content" },
        described === undefined ? (slots.default?.()) : undefined,
      );
      const controlChildren =
        described === undefined
          ? [content]
          : [content, h(Fragment, { key: "desc" }, descriptionNodes(described))];
      const control = renderPart(handle, "control", { key: "control" }, controlChildren);
      const addonStartPart = renderPart(handle, "addon-start", { key: "addon-start" }, props.addonStart);
      const addonEndPart = renderPart(handle, "addon-end", { key: "addon-end" }, props.addonEnd);
      const button = renderPart(
        buttonHandle,
        "root",
        { key: "button-root" },
        props.buttonLabel === undefined || props.buttonLabel === "" ? undefined : props.buttonLabel,
      );
      const buttonMount = renderPart(handle, "button", { key: "button" }, button);

      return renderPart(
        handle,
        "root",
        stripOwnedAttrs(attrs, INPUT_GROUP_STRIP),
        [addonStartPart, control, addonEndPart, buttonMount],
      );
    };
  },
});

/** Props for `InputGroup`. */
export type InputGroupProps = InstanceType<typeof InputGroup>["$props"];
