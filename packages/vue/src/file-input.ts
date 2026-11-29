// The Vue adapter for `FileInput` on the headless path: the primitive owns
// the file machine and the core bindings own the hidden input — its `files`
// sync, the form reset and the picker's click. The wrapper composes the parts.
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import { fileInputPrimitive, formatFileSize } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";

export const FileInput = defineComponent({
  name: "FileInput",
  inheritAttrs: false,
  props: {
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
  setup(props, { attrs }) {
    const handle = usePrimitive(fileInputPrimitive, () => ({
      accept: props.accept,
      multiple: props.multiple,
      directory: props.directory,
      disabled: props.disabled,
      label: props.label,
      maxSize: props.maxSize,
      minSize: props.minSize,
      maxFiles: props.maxFiles,
      dropzone: props.dropzone,
      value: props.value as File[] | undefined,
      defaultValue: props.defaultValue as File[] | undefined,
      validate: props.validate,
      name: props.name,
      form: props.form,
      required: props.required,
      capture: props.capture,
      onChange: attrs["onChange"],
      onValueChange: attrs["onValueChange"],
      onFilesChange: attrs["onFilesChange"],
      onReject: attrs["onReject"],
    }));
    return () => {
      void handle.revision.value;
      const state = handle.state as unknown as { files?: readonly File[] };
      const files = state.files ?? [];
      const pickerLabel = props.multiple || props.directory ? "Choose files" : "Choose file";

      const rows = files.map((file, index) => {
        const name = renderPart(handle as never, "file-name", { key: `${index}-n` }, file.name, { index });
        const size = renderPart(handle as never, "file-size", { key: `${index}-s` }, formatFileSize(file.size), { index });
        const remove = renderPart(handle as never, "input-item-remove", { key: `${index}-r` }, "Remove", { index });
        return renderPart(handle as never, "input-item", { key: `${String(index)}:${file.name}` }, [
          h(Fragment, null, [name, size, remove] as never),
        ], { index });
      });

      const list = renderPart(handle as never, "input-list", { key: "list" }, rows as never);
      const zone = renderPart(handle as never, "input-dropzone", { key: "zone" }, "Drop files here");
      const trigger = renderPart(handle as never, "input-trigger", {
        key: "trigger",
      }, pickerLabel);
      const native = renderPart(handle as never, "input-input", {
        key: "native",
      });

      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (["onChange", "onValueChange", "onFilesChange", "onReject"].includes(key)) continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [
        h(Fragment, null, [native, trigger, zone, list] as never),
      ]);
    };
  },
});

/** Props for `FileInput`. */
export type FileInputProps = InstanceType<typeof FileInput>["$props"];
