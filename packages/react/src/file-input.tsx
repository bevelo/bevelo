// The file input on the headless path.
//
// `fileInputPrimitive` owns the chosen files, the drag state, the validation and
// every part; React owns every element. Three operations stay here because they
// need a node:
//
// - the picker's click, which calls `click()` on the hidden native input;
// - keeping the native input's `files` in step with the list (a controlled
//   value, a drop or a removal), so a form submits files the user dropped;
// - the owning form's `reset`, which restores `defaultValue`.
//
// This is the batch's collection case. The primitive publishes `input-item`,
// `file-name`, `file-size` and `input-item-remove` addressed by index, so each
// row is a component of its own (`FileRow`) and a shrinking list drops its rows
// instead of leaving stale ones.
//
// Markup is the view-based component's: `div[role="group"][data-slot=
// "file-input"][data-part="input"]` holding the hidden input, the picker, the
// optional drop zone and the optional list. `formatFileSize` is core's, so a
// row's size text cannot drift from the value the component reports.
//
// @stable — follows semver.

import { createContext, createElement, Fragment, useContext, useMemo, useRef } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactNode, Ref } from "react";
import { fileInputPrimitive, formatFileSize } from "@bevelo/core";
import type {
  FileValidator,
  PrimitiveFileInputApi,
  PrimitiveFileInputDetails,
} from "@bevelo/core";
import type { FileRejection } from "@bevelo/core/primitives/file-input";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { hostChannelProps } from "./host-channels";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PrimitiveOptions } from "@bevelo/core";
import type { PartElementProps, RenderProp } from "./primitive";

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

/** The imperative surface a controller carries. */
export interface FileInputApi extends PrimitiveFileInputApi {
  /** Opens the OS picker, exactly as the trigger button does. */
  open(event?: Event): void;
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
  /** Controlled file list. When supplied, every change is reported and the
   * component never writes its own list. */
  value?: File[];
  /** Starting list when uncontrolled; a form reset returns to it. */
  defaultValue?: File[];
  /** A check of your own, after the built-in type and size checks. Return a
   * reason to refuse the file, or `null`/`undefined` to accept it. */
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
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
  render?: RenderProp<PartElementProps<FileInputPartState>, FileInputPartState>;
  /** The root element. */
  ref?: Ref<HTMLElement>;
  /** Receives the component's api (`open`, `files`, `clear`, ...) while mounted. */
  controller?: Controller<FileInputApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

function elementRef<T extends Element>(
  holder: { current: T | null },
  matches: (node: Element) => node is T,
): (node: Element | null) => void {
  return (node) => {
    holder.current = node !== null && matches(node) ? node : null;
  };
}

/**
 * One chosen file's row. A component of its own so each row registers its parts
 * (and a render function, if the host gave one for that part) with its own
 * hooks, and a list that grows or shrinks never changes the parent's hook order.
 */
function FileRow(props: {
  readonly handle: HeadlessHandle<PrimitiveOptions, unknown, unknown>;
  readonly index: number;
  readonly file: File;
}): ReactNode {
  const { handle, index, file } = props;
  const name = usePart(handle, "file-name", { children: file.name }, undefined, { index });
  const size = usePart(
    handle,
    "file-size",
    { children: formatFileSize(file.size) },
    undefined,
    { index },
  );
  const remove = usePart(
    handle,
    "input-item-remove",
    { children: "Remove" },
    undefined,
    { index },
  );
  return usePart(
    handle,
    "input-item",
    { children: createElement(Fragment, null, name, size, remove) },
    undefined,
    { index },
  );
}

type LooseFileHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

const FileInputCompoundContext = createContext<{
  readonly handle: LooseFileHandle;
  readonly files: readonly File[];
} | null>(null);

const FileInputItemIndexContext = createContext<number | null>(null);

function FileInputCompoundRow(props: {
  readonly handle: LooseFileHandle;
  readonly index: number;
  readonly file: File;
  readonly renderItem: (state: { readonly file: File; readonly index: number }) => ReactNode;
  readonly rest: Record<string, unknown>;
}): ReactNode {
  const { handle, index, file, renderItem, rest } = props;
  const item = usePart(
    handle as never,
    "input-item",
    {
      ...rest,
      children: renderItem({ file, index }),
    },
    undefined,
    { index },
  );
  return createElement(FileInputItemIndexContext.Provider, { value: index }, item);
}

export function FileInput(props: FileInputProps): ReactNode {
  const {
    accept = "",
    multiple = false,
    directory = false,
    disabled = false,
    label = "File upload",
    maxSize = 0,
    minSize = 0,
    maxFiles = 0,
    dropzone = false,
    value,
    defaultValue,
    validate,
    name = "",
    form = "",
    required = false,
    capture,
    onChange,
    onValueChange,
    onFilesChange,
    onReject,
    children,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

  const handle = usePrimitive(fileInputPrimitive, {
    accept,
    multiple,
    directory,
    disabled,
    label,
    maxSize,
    minSize,
    maxFiles,
    dropzone,
    ...(value === undefined ? {} : { value }),
    ...(defaultValue === undefined ? {} : { defaultValue }),
    ...(validate === undefined ? {} : { validate }),
    name,
    form,
    required,
    ...(capture === undefined ? {} : { capture }),
    ...(onChange === undefined ? {} : { onChange }),
    ...(onValueChange === undefined ? {} : { onValueChange }),
    ...(onFilesChange === undefined ? {} : { onFilesChange }),
    ...(onReject === undefined ? {} : { onReject }),
  });

  const kernel = handle.api;
  const hidden = useRef<HTMLInputElement | null>(null);

  const controllerApi = useMemo<FileInputApi>(
    () => ({
      files: () => kernel.files(),
      add: (files, reason, event) => kernel.add(files, reason, event),
      remove: (index, reason, event) => kernel.remove(index, reason, event),
      clear: (reason, event) => kernel.clear(reason, event),
      reset: (event) => kernel.reset(event),
      dragEnter: () => kernel.dragEnter(),
      dragOver: () => kernel.dragOver(),
      dragLeave: () => kernel.dragLeave(),
      drop: () => kernel.drop(),
      open: (event) => kernel.open(event),
    }),
    [kernel],
  );
  useControllerAttach(controller, controllerApi);

  const state = handle.state as unknown as FileInputPartState;
  const files = state.files ?? [];
  const pickerLabel = multiple || directory ? "Choose files" : "Choose file";

  const native = usePart(handle as never, "input-input", {
    ref: elementRef(hidden, (node): node is HTMLInputElement => node instanceof HTMLInputElement),
  });

  if (children !== undefined) {
    return createElement(
      FileInputCompoundContext.Provider,
      { value: { handle: handle as never, files } },
      usePart<FileInputPartState>(
        handle as never,
        "root",
        {
          ...hostChannelProps(element as Record<string, unknown>),
          className,
          style,
          ref,
          children: createElement(Fragment, null, native, children),
        },
        render,
      ),
    );
  }

  const rows = files.map((file, index) =>
    createElement(FileRow, {
      key: `${String(index)}:${file.name}`,
      handle: handle as never,
      index,
      file,
    }),
  );
  const list = usePart(handle as never, "input-list", { children: rows });
  const zone = usePart(handle as never, "input-dropzone", {
    children: "Drop files here",
  });
  const trigger = usePart(handle as never, "input-trigger", {
    children: pickerLabel,
  });

  return usePart<FileInputPartState>(
    handle as never,
    "root",
    {
      ...hostChannelProps(element as Record<string, unknown>),
      className,
      style,
      ref,
      children: createElement(Fragment, null, native, trigger, zone, list),
    },
    render,
  );
}

FileInput.displayName = "FileInput";

/** A controller for a `FileInput`: its api, once the control is mounted. */
export function createFileInputController(): Controller<FileInputApi> {
  return createController<FileInputApi>();
}

export { formatFileSize };

export function FileInputTrigger(props: Omit<ComponentPropsWithoutRef<"button">, "type">): ReactNode {
  const ctx = useContext(FileInputCompoundContext);
  if (ctx === null) {
    return createElement("button", { type: "button", "data-part": "input-trigger", ...props });
  }
  return usePart(ctx.handle as never, "input-trigger", { ...props });
}
export function FileInputDropzone(
  props: ComponentPropsWithoutRef<"div"> & { readonly target?: "zone" | "document" | "page" },
): ReactNode {
  const { target: _target, ...rest } = props;
  const ctx = useContext(FileInputCompoundContext);
  if (ctx === null) {
    return createElement("div", { "data-part": "input-dropzone", ...rest });
  }
  return usePart(ctx.handle as never, "input-dropzone", { ...rest });
}
export function FileInputList(props: ComponentPropsWithoutRef<"ul">): ReactNode {
  const ctx = useContext(FileInputCompoundContext);
  if (ctx === null) {
    return createElement("ul", { "data-part": "input-list", ...props });
  }
  return usePart(ctx.handle as never, "input-list", { ...props });
}
export function FileInputItem(
  props: Omit<ComponentPropsWithoutRef<"li">, "children"> & {
    readonly children?: ReactNode | ((state: { readonly file: File; readonly index: number }) => ReactNode);
  },
): ReactNode {
  const { children, ...rest } = props;
  const ctx = useContext(FileInputCompoundContext);
  if (ctx === null) {
    if (typeof children === "function") return null;
    return createElement("li", { "data-part": "input-item", ...rest }, children);
  }
  if (typeof children === "function") {
    return createElement(
      Fragment,
      null,
      ctx.files.map((file: File, index: number) =>
        createElement(FileInputCompoundRow, {
          key: `${String(index)}:${file.name}`,
          handle: ctx.handle,
          index,
          file,
          renderItem: children,
          rest: rest as Record<string, unknown>,
        }),
      ),
    );
  }
  return usePart(ctx.handle as never, "input-item", { ...rest, children }, undefined, { index: 0 });
}
export function FileInputItemRemove({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type">): ReactNode {
  const ctx = useContext(FileInputCompoundContext);
  const itemIndex = useContext(FileInputItemIndexContext);
  if (ctx === null || itemIndex === null) {
    return createElement("button", { type: "button", "data-part": "input-item-remove", ...rest }, children ?? "\u00d7");
  }
  return usePart(
    ctx.handle as never,
    "input-item-remove",
    { ...rest, children: children ?? "\u00d7" },
    undefined,
    { index: itemIndex },
  );
}

export {
  FileInputRoot,
  FileInputInputInput,
  FileInputInputTrigger,
  FileInputInputDropzone,
  FileInputInputList,
  FileInputInputItem,
  FileInputInputItemRemove,
  FileInputInput,
} from "./file-input-parts";
export type { FileInputRootProps } from "./file-input-parts";
