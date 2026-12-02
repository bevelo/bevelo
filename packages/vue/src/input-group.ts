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
import { vueOptions } from "./options";

const schema = vueOptions(inputGroupPrimitive);

export const InputGroup = defineComponent({
  name: "InputGroup",
  inheritAttrs: false,
  props: {
    ...schema.props,
    addonStart: { type: String, required: false },
    addonEnd: { type: String, required: false },
    buttonLabel: { type: String, required: false },
    buttonDisabled: { type: Boolean, required: false, default: undefined },
    label: { type: String, required: false },
    disabled: { type: Boolean, required: false, default: undefined },
    invalid: { type: Boolean, required: false, default: undefined },
    children: { type: Array, required: false },
  },
  emits: {
    ...schema.emits,
    /** The trailing action button was pressed. */
    buttonClick: (_event: Event | undefined) => true,
  },
  setup(props, { attrs, slots, emit }) {
    let disposed = false;
    onBeforeUnmount(() => {
      disposed = true;
    });

    const handle = usePrimitive(inputGroupPrimitive, schema.bind(props));

    const buttonHandle = usePrimitive(buttonPrimitive, () => ({
      disabled: props.buttonDisabled === true || props.disabled === true,
      label: props.buttonLabel,
      contentSlot: false,
      onClick: (event: unknown) => {
        if (disposed) return;
        emit("buttonClick", typeof Event !== "undefined" && event instanceof Event ? event : undefined);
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
        { ...attrs },
        [addonStartPart, control, addonEndPart, buttonMount],
      );
    };
  },
});

/** Props for `InputGroup`. */
export type InputGroupProps = InstanceType<typeof InputGroup>["$props"];
