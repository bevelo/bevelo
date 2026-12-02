// <bevelo-file-input> — strict custom element: a native file input behind a
// trigger button, a drop zone, and the chosen files with remove buttons. The
// primitive validates size, count and type; `bevelo-reject` reports the files it
// refused. Form-associated: each file is one entry under the host's `name`.
//
// @experimental — the distribution's shape may change in any minor release.

import { fileInputPrimitive } from "@bevelo/core/primitives/file-input";
import { formatFileSize } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";

export const UiFileInputElement = defineStrictElement(fileInputPrimitive, {
  tag: "bevelo-file-input",
  form: { ...formField("value", "files"), nativeValidity: false },
  events: {
    onChange: "bevelo-change",
    onReject: "bevelo-reject",
  },
  compose: ({ part, instance, options }) => {
    const files = (instance.get() as { files?: readonly File[] }).files ?? [];
    const rows = files.map((file, index) =>
      part(
        "input-item",
        [
          part("file-name", [file.name], {}, { index }),
          part("file-size", [formatFileSize(file.size)], {}, { index }),
          part("input-item-remove", ["Remove"], {}, { index }),
        ],
        { key: `${index}:${file.name}` },
        { index },
      ),
    );
    const picker = options.multiple === true || options.directory === true ? "Choose files" : "Choose file";
    return [
      part("root", [
        part("input-input"),
        part("input-trigger", [picker]),
        part("input-dropzone", ["Drop files here"]),
        part("input-list", rows),
      ]),
    ];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-file-input": InstanceType<typeof UiFileInputElement>;
  }
}
