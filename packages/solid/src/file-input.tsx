// The file input on the Solid headless path.
//
// `fileInputPrimitive` owns the chosen files, the drag state, the validation and
// every part; Solid owns every element. The picker's click — calling `click()`
// on the hidden native input — is the wrapper's, because it needs a node.
//
// This is the batch's collection case. The primitive publishes `input-item`,
// `file-name`, `file-size` and `input-item-remove` addressed by index; the rows
// are rendered with `<For>` so a growing or shrinking list patches itself.
//
// Markup is the view-based component's: `div[role="group"][data-slot=
// "file-input"][data-part="input"]` holding the hidden input, the picker, the
// optional drop zone and the optional list.
//
// @stable — follows semver.

import { For, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { fileInputPrimitive, formatFileSize } from "@ui-kit/core";
import type {
  FileValidator,
  PrimitiveFileInputDetails,
} from "@ui-kit/core";
import type { FileRejection } from "@ui-kit/core/primitives/file-input";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";
import type { PrimitiveOptions } from "@ui-kit/core";

/** The root's part state, as a render function sees it. */
export interface FileInputPartState {
  readonly value: readonly File[];
  readonly files: readonly File[];
  readonly count: number;
  readonly empty: boolean;
  readonly dragging: boolean;
  readonly disabled: boolean;
  readonly multiple: boolean;
  readonly required: boolean;
  readonly dropzone: boolean;
}

export type FileInputProps = {
  /** HTML accept syntax: extensions, exact MIME types, or type wildcards. */
  accept?: string;
  multiple?: boolean;
  /** Picks a whole folder; implies `multiple`. */
  directory?: boolean;
  disabled?: boolean;
  /** Accessible name of the whole control. */
  label?: string;
  /** Largest accepted file in bytes; 0 means no limit. */
  maxSize?: number;
  /** Smallest accepted file in bytes; 0 means no minimum. */
  minSize?: number;
  /** Most files the list may hold; 0 means no limit. */
  maxFiles?: number;
  /** Renders a drop zone and handles drag and drop. */
  dropzone?: boolean;
  /** Controlled file list. */
  value?: File[];
  /** Starting list when uncontrolled; a form reset returns to it. */
  defaultValue?: File[];
  /** A check of your own, after the built-in type and size checks. */
  validate?: FileValidator;
  /** The name the files submit under. */
  name?: string;
  /** The id of a form to belong to, when it is not an ancestor. */
  form?: string;
  /** Blocks form submission until the list is not empty. */
  required?: boolean;
  /** Opens the camera instead of the picker where the platform allows it. */
  capture?: "user" | "environment" | boolean;
  onChange?: (files: File[], details: PrimitiveFileInputDetails) => void;
  /** Older name for `onChange`; one call per change either way. */
  onValueChange?: (files: File[], details: PrimitiveFileInputDetails) => void;
  /** Older name for `onChange`; one call per change either way. */
  onFilesChange?: (files: File[], details: PrimitiveFileInputDetails) => void;
  /** One call per batch with every refused file and every reason it failed. */
  onReject?: (rejected: readonly FileRejection[]) => void;
  /** Solid's class spelling. */
  class?: string;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string;
  style?: JSX.CSSProperties | string;
  render?: HeadlessPartRender<FileInputPartState>;
  /** The root element. */
  ref?: unknown;
  /** Accepted for JSX parity; the wrapper renders the component's own parts. */
  children?: JSX.Element;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const OWNED = [
  "accept",
  "multiple",
  "directory",
  "disabled",
  "label",
  "maxSize",
  "minSize",
  "maxFiles",
  "dropzone",
  "value",
  "defaultValue",
  "validate",
  "name",
  "form",
  "required",
  "capture",
  "onChange",
  "onValueChange",
  "onFilesChange",
  "onReject",
  "render",
  "ref",
  "children",
] as const;

/**
 * One chosen file's row. The parts it places are addressed by index, so each row
 * is a component of its own and a list that grows or shrinks never re-registers
 * another row's parts.
 */
function FileRow(props: {
  readonly handle: HeadlessHandle<PrimitiveOptions, unknown, unknown>;
  readonly index: number;
  readonly file: File;
}): JSX.Element {
  const name = usePart(
    props.handle,
    "file-name",
    () => ({ children: props.file.name }),
    undefined,
    { index: props.index },
  );
  const size = usePart(
    props.handle,
    "file-size",
    () => ({ children: formatFileSize(props.file.size) }),
    undefined,
    { index: props.index },
  );
  const remove = usePart(
    props.handle,
    "input-item-remove",
    () => ({ children: "Remove" }),
    undefined,
    { index: props.index },
  );
  return usePart(
    props.handle,
    "input-item",
    () => ({ children: [name, size, remove] }),
    undefined,
    { index: props.index },
  );
}

export function FileInput(props: FileInputProps): JSX.Element {
  const [local, element] = splitProps(props, OWNED);

  const handle = usePrimitive(fileInputPrimitive, () => ({
    accept: local.accept ?? "",
    multiple: local.multiple === true,
    directory: local.directory === true,
    disabled: local.disabled === true,
    label: local.label ?? "File upload",
    maxSize: local.maxSize ?? 0,
    minSize: local.minSize ?? 0,
    maxFiles: local.maxFiles ?? 0,
    dropzone: local.dropzone === true,
    ...(local.value === undefined ? {} : { value: local.value }),
    ...(local.defaultValue === undefined ? {} : { defaultValue: local.defaultValue }),
    ...(local.validate === undefined ? {} : { validate: local.validate }),
    name: local.name ?? "",
    form: local.form ?? "",
    required: local.required === true,
    ...(local.capture === undefined ? {} : { capture: local.capture }),
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.onValueChange === undefined ? {} : { onValueChange: local.onValueChange }),
    ...(local.onFilesChange === undefined ? {} : { onFilesChange: local.onFilesChange }),
    ...(local.onReject === undefined ? {} : { onReject: local.onReject }),
  }));

  const files = (): readonly File[] =>
    (handle.state() as unknown as FileInputPartState).files ?? [];
  const pickerLabel = (): string =>
    local.multiple === true || local.directory === true ? "Choose files" : "Choose file";

  const list = usePart(handle, "input-list", () => ({
    children: (
      <For each={files()}>
        {(file, index) => (
          <FileRow handle={handle as never} index={index()} file={file} />
        )}
      </For>
    ),
  }));
  const zone = usePart(handle, "input-dropzone", () => ({ children: "Drop files here" }));
  const trigger = usePart(handle, "input-trigger", () => ({
    children: pickerLabel(),
  }));
  const native = usePart(handle, "input-input");

  return usePart<FileInputPartState>(
    handle,
    "root",
    () => ({
      ...element,
      ...(local.ref === undefined ? {} : { ref: local.ref }),
      children: [native, trigger, zone, list],
    }),
    local.render,
  );
}
