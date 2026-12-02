// The Vue adapter for `NativeSelect` on the headless path: renders a labelled
// native `<select>` with placeholder prompt, options, and chevron icon.
//
// @experimental: the core primitive is new; the shape may change in any minor
// release.

import { defineComponent, h } from "vue";
import { nativeSelectPrimitive, nativeSelectPrompt } from "@bevelo/core";
import type { NativeSelectOption } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(nativeSelectPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
});

const EMPTY_OPTIONS: readonly NativeSelectOption[] = [];

export const NativeSelect = defineComponent({
  name: "NativeSelect",
  inheritAttrs: false,
  props: {
    ...schema.props,
    options: { type: Array, required: false },
    value: { type: String, required: false },
    defaultValue: { type: String, required: false },
    label: { type: String, required: false },
    placeholder: { type: String, required: false },
    disabled: { type: Boolean, required: false, default: undefined },
    required: { type: Boolean, required: false, default: undefined },
    invalid: { type: Boolean, required: false, default: undefined },
    name: { type: String, required: false },
    id: { type: String, required: false },
    describedBy: { type: String, required: false },
    size: { type: String, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs }) {
    const optionList = (): readonly NativeSelectOption[] =>
      (props.options as readonly NativeSelectOption[] | undefined) ?? EMPTY_OPTIONS;

    const handle = usePrimitive(nativeSelectPrimitive, schema.bind(props, () => {
      const options: Record<string, unknown> = {
        options: optionList(),
        label: props.label ?? "",
        placeholder: props.placeholder ?? "",
        disabled: props.disabled === true,
        required: props.required === true,
        invalid: props.invalid === true,
        name: props.name ?? "",
      };
      if (props.value !== undefined) options["value"] = props.value;
      if (props.defaultValue !== undefined) options["defaultValue"] = props.defaultValue;
      if (props.id !== undefined) options["id"] = props.id;
      if (props.describedBy !== undefined) options["describedBy"] = props.describedBy;
      if (props.size !== undefined) options["size"] = props.size;
      return options;
    }));

    return () => {
      void handle.revision.value;
      const list = optionList();
      const labelText = props.label ?? "";
      const prompt = nativeSelectPrompt({
        options: list,
        placeholder: props.placeholder ?? "",
      });

      const marker = renderPart(handle, "required-marker", { key: "required-marker" }, "*");
      const caption =
        labelText === ""
          ? null
          : renderPart(handle, "label", { key: "label" }, [labelText, marker]);

      const optionNodes = list.map((option) =>
        h(
          "option",
          {
            key: option.value,
            value: option.value,
            disabled: option.disabled === true ? true : undefined,
            "data-slot": "native-select-option",
          },
          option.label,
        ),
      );
      if (prompt !== undefined) {
        optionNodes.unshift(h("option", { key: "__prompt", value: "", disabled: true }, prompt));
      }

      const select = renderPart(handle, "select", { key: "select" }, optionNodes);
      const icon = renderPart(handle, "icon", { key: "icon" }, "\u25be");

      return renderPart(
        handle,
        "root",
        { ...attrs },
        [caption, select, icon],
      );
    };
  },
});

export { NativeSelectRootPart, NativeSelectIconPart } from "./native-select-parts";

/** Props for `NativeSelect`. */
export type NativeSelectProps = InstanceType<typeof NativeSelect>["$props"];
