// The Vue adapter for `FileInput`: the primitive owns
// the file machine and the core bindings own the hidden input — its `files`
// sync, the form reset and the picker's click. The wrapper composes the parts.
// A template ref reaches the primitive's api (`open`, `add`, `remove`, `clear`,
// ...) through `expose({ api })`; `FileInputRootPart` and its parts are the
// composition surface for a host that places the pieces itself.
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import { fileInputPrimitive, formatFileSize } from "@bevelo/core";
import type { PrimitiveFileInputApi } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(fileInputPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
});

export const FileInput = defineComponent({
  name: "FileInput",
  inheritAttrs: false,
  props: {
    ...schema.props,
    accept: { type: String, default: "" },
    multiple: { type: Boolean, default: false },
    directory: { type: Boolean, default: false },
    disabled: { type: Boolean, default: false },
    label: { type: String, default: "File upload" },
    maxSize: { type: Number, default: 0 },
    minSize: { type: Number, default: 0 },
    maxFiles: { type: Number, default: 0 },
    dropzone: { type: Boolean, default: false },
    value: { type: Array, required: false },
    defaultValue: { type: Array, required: false },
    validate: { type: Function, required: false },
    name: { type: String, default: "" },
    form: { type: String, default: "" },
    required: { type: Boolean, default: false },
    capture: { type: [String, Boolean], required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, expose }) {
    const handle = usePrimitive(fileInputPrimitive, schema.bind(props, () => ({
      value: props.value as File[] | undefined,
      defaultValue: props.defaultValue as File[] | undefined,
    })));
    const api = handle.api as unknown as PrimitiveFileInputApi;
    expose({ api });
    return () => {
      void handle.revision.value;
      const state = handle.state as unknown as { files?: readonly File[] };
      const files = state.files ?? [];
      const pickerLabel = props.multiple || props.directory ? "Choose files" : "Choose file";

      const rows = files.map((file, index) => {
        const name = renderPart(handle, "file-name", { key: `${index}-n` }, file.name, { index });
        const size = renderPart(handle, "file-size", { key: `${index}-s` }, formatFileSize(file.size), { index });
        const remove = renderPart(handle, "input-item-remove", { key: `${index}-r` }, "Remove", { index });
        return renderPart(handle, "input-item", { key: `${String(index)}:${file.name}` }, [
          h(Fragment, null, [name, size, remove]),
        ], { index });
      });

      const list = renderPart(handle, "input-list", { key: "list" }, rows);
      const zone = renderPart(handle, "input-dropzone", { key: "zone" }, "Drop files here");
      const trigger = renderPart(handle, "input-trigger", {
        key: "trigger",
      }, pickerLabel);
      const native = renderPart(handle, "input-input", {
        key: "native",
      });

      const host: Record<string, unknown> = { ...attrs };
      return renderPart(handle, "root", host, [
        h(Fragment, null, [native, trigger, zone, list]),
      ]);
    };
  },
});

/** Props for `FileInput`. */
export type FileInputProps = InstanceType<typeof FileInput>["$props"];
