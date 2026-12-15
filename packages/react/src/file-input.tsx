// The file input on the headless path, in two forms.
//
// Composed, with children: the host places `FileInputTrigger`,
// `FileInputDropzone` and `FileInputList`, and `fileFieldPrimitive` with its
// binding owns the files, the hidden input a form submits, drags, drops and
// pastes, the list's keys and focus, and announcements. Inside a `Field`, the
// field's label names the trigger and its description describes it.
//
// Whole, with no children: `fileInputPrimitive` draws a labelled group with
// the hidden input, the picker, the optional drop zone and the optional list.
// It publishes `input-item`, `file-name`, `file-size` and `input-item-remove`
// addressed by index, so each row is a component of its own (`FileRow`) and a
// shrinking list drops its rows instead of leaving stale ones.
//
// @stable — follows semver.

import { createContext, createElement, Fragment, useContext, useId, useMemo, useRef } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { fileFieldPrimitive, fileInputPrimitive, fileKey, fileTriggerId, formatFileSize } from "@bevelo/core";
import type {
  FileFieldChange,
  FileFieldDropzoneState,
  FileFieldItemState,
  FileFieldPartState,
  FileFieldPasteTarget,
  FileFieldRejectDetails,
  FileValidator,
  PrimitiveFileFieldApi,
  PrimitiveFileFieldOptions,
  PrimitiveFileFieldState,
  PrimitiveFileInputApi,
  PrimitiveFileInputDetails,
} from "@bevelo/core";
import type { FileRejection } from "@bevelo/core/primitives/file-input";
import { definedProps } from "./compound-helpers";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { FieldContext, useFieldBinding } from "./field-context";
import { elementRef, hostChannelProps } from "./host-channels";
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

export type {
  FileFieldChange,
  FileFieldDropzoneState,
  FileFieldItemState,
  FileFieldPartState,
  FileFieldPasteTarget,
  FileFieldRejectDetails,
} from "@bevelo/core";

/** The imperative surface a controller carries. */
export interface FileInputApi extends PrimitiveFileInputApi {
  /** Opens the OS picker, exactly as the trigger button does. */
  open(event?: Event): void;
}

type FileInputBaseProps = {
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
  /** Every change that adds or removes files. `details.cancel()` keeps the files as they were. */
  onChange?: (files: File[], details: PrimitiveFileInputDetails) => void;
  /** One call per batch with every refused file and every reason it failed, with why the batch came. */
  onReject?: (rejected: readonly FileRejection[], details: FileFieldRejectDetails) => void;
  /** In the composed form, what screen readers hear after a change. Return null for nothing. */
  announcement?: (change: FileFieldChange) => string | null | undefined;
  className?: string;
  style?: CSSProperties;
  /** The root element. */
  ref?: Ref<HTMLElement>;
  /** Receives the component's api (`open`, `files`, `clear`, ...) while mounted. */
  controller?: Controller<FileInputApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** The whole control: no parts are placed, so the primitive draws every part. */
export type FileInputWholeProps = FileInputBaseProps & {
  readonly children?: null | undefined;
  /** Replace the root element. It receives the whole control's state. */
  readonly render?: RenderProp<PartElementProps<FileInputPartState>, FileInputPartState> | undefined;
};

/** The composed control: the host places the trigger, drop zones and the list. */
export type FileInputComposedProps = FileInputBaseProps & {
  readonly children:
    | Exclude<ReactNode, null | undefined>
    | ((state: FileFieldPartState) => ReactNode);
  /** Replace the root element. It receives the composed field's state. */
  readonly render?: RenderProp<PartElementProps<FileFieldPartState>, FileFieldPartState> | undefined;
};

/**
 * The whole control and the composed control do not share a root state, so the
 * mode is the discriminant: children select the composed form and its render
 * channel; their absence selects the whole form and its render channel.
 */
export type FileInputProps = FileInputWholeProps | FileInputComposedProps;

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

type FieldHandle = HeadlessHandle<PrimitiveFileFieldOptions, PrimitiveFileFieldState, PrimitiveFileFieldApi>;

const FileFieldContext = /* @__PURE__ */ createContext<FieldHandle | null>(null);

/** The file a repetition of the list's children shows, and where it is. */
const FileItemContext = /* @__PURE__ */ createContext<{ readonly file: File; readonly index: number } | null>(null);

/** Whether the host placed parts, rather than leaving the whole control to the kit. */
function isComposedFileInput(props: FileInputProps): props is FileInputComposedProps {
  return props.children !== undefined && props.children !== null;
}

export function FileInput(props: FileInputProps): ReactNode {
  return isComposedFileInput(props) ? ComposedFileInput(props) : WholeFileInput(props);
}

FileInput.displayName = "FileInput";

/** The composed form: the host places the trigger, drop zones and the list. */
function ComposedFileInput(props: FileInputComposedProps): ReactNode {
  const {
    accept,
    multiple,
    directory,
    disabled,
    label: _label,
    maxSize,
    minSize,
    maxFiles,
    dropzone: _dropzone,
    value,
    defaultValue,
    validate,
    name,
    form,
    required,
    capture,
    announcement,
    onChange,
    onReject,
    children,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;
  const binding = useFieldBinding(name, disabled);
  const options = definedProps({
    value,
    defaultValue,
    accept,
    multiple,
    directory,
    capture,
    maxFiles,
    maxSize,
    minSize,
    validate,
    name: binding.name,
    form,
    required,
    disabled: binding.disabled,
    id: binding.controlId,
    announcement,
    onChange,
    onReject,
  });
  const handle = usePrimitive(fileFieldPrimitive, options as Partial<PrimitiveFileFieldOptions>) as FieldHandle;
  const controllerApi = useMemo<FileInputApi>(() => {
    const api = handle.api;
    return {
      files: () => api.getValue(),
      add: (files, reason, event) => {
        api.addFiles(files, { reason, event });
      },
      remove: (index, reason, event) => {
        const file = api.getValue()[index];
        if (file !== undefined) {
          api.removeFile(file, { reason, event });
        }
      },
      clear: (reason, event) => {
        api.clear({ reason, event });
      },
      reset: (event) => api.reset(event),
      dragEnter: () => {},
      dragOver: () => {},
      dragLeave: () => {},
      drop: () => {},
      open: () => {
        api.open();
      },
    };
  }, [handle]);
  useControllerAttach(controller, controllerApi);

  return createElement(
    FileFieldContext.Provider,
    { value: handle },
    usePart<FileFieldPartState>(
      handle,
      "root",
      {
        ...hostChannelProps(element as Record<string, unknown>),
        className,
        style,
        ref,
        children: (state: FileFieldPartState) =>
          createElement(
            Fragment,
            null,
            typeof children === "function" ? children(state) : children,
            FilePart<FileFieldPartState>({ handle, name: "input", host: {} }),
          ),
      },
      render,
    ),
  );
}

/** The whole form: the primitive draws every part. */
function WholeFileInput(props: FileInputWholeProps): ReactNode {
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
    // Composed, the host's FileInputDropzone is the request for a drop target.
    dropzone: dropzone || children !== undefined,
    ...(value === undefined ? {} : { value }),
    ...(defaultValue === undefined ? {} : { defaultValue }),
    ...(validate === undefined ? {} : { validate }),
    name,
    form,
    required,
    ...(capture === undefined ? {} : { capture }),
    ...(onChange === undefined ? {} : { onChange }),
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

  const native = usePart(handle, "input-input", {
    ref: elementRef(hidden, (node): node is HTMLInputElement => node instanceof HTMLInputElement),
  });

  const rows = files.map((file, index) =>
    createElement(FileRow, {
      key: `${String(index)}:${file.name}`,
      handle: handle,
      index,
      file,
    }),
  );
  const list = usePart(handle, "input-list", { children: rows });
  const zone = usePart(handle, "input-dropzone", {
    children: "Drop files here",
  });
  const trigger = usePart(handle, "input-trigger", {
    children: pickerLabel,
  });

  return usePart<FileInputPartState>(
    handle,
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

/** A controller for a `FileInput`: its api, once the control is mounted. */
export function createFileInputController(): Controller<FileInputApi> {
  return createController<FileInputApi>();
}

export { formatFileSize };

/** Where a file sat inside the folder it came from, or just its name. */
export function relativePath(file: {
  readonly name: string;
  readonly webkitRelativePath?: string | undefined;
}): string {
  return file.webkitRelativePath !== undefined && file.webkitRelativePath !== ""
    ? file.webkitRelativePath
    : file.name;
}

type FilePartProps<Tag extends "button" | "div" | "ul" | "li", State> = Omit<
  ComponentPropsWithoutRef<Tag>,
  "className" | "style" | "children"
> & {
  readonly className?: string | ((state: State) => string | undefined) | undefined;
  readonly style?: CSSProperties | ((state: State) => CSSProperties | undefined) | undefined;
  readonly render?: ReactElement | RenderProp<PartElementProps<State>, State> | undefined;
  readonly ref?: Ref<HTMLElement> | undefined;
};

/**
 * Opens the file picker. Inside a Field, the field's label names it with the
 * button's own text, and the field's description describes it.
 */
export function FileInputTrigger(
  props: Omit<FilePartProps<"button", FileFieldPartState>, "type"> & {
    readonly children?: ReactNode | ((state: FileFieldPartState) => ReactNode);
  },
): ReactNode {
  const handle = useContext(FileFieldContext);
  const field = useContext(FieldContext);
  const { render, ...rest } = props;
  if (handle === null) {
    return createElement("button", { type: "button", "data-part": "input-trigger", ...rest } as Record<string, unknown>);
  }
  const host: Record<string, unknown> = { ...rest };
  if (field !== null) {
    const id = (rest.id as string | undefined) ?? fileTriggerId(field.api.controlId());
    if (rest["aria-label"] === undefined && rest["aria-labelledby"] === undefined) {
      host["aria-labelledby"] = `${field.api.labelId()} ${id}`;
    }
    const described = field.api.describedBy();
    if (rest["aria-describedby"] === undefined && described !== "") {
      host["aria-describedby"] = described;
    }
  }
  return FilePart<FileFieldPartState>({ handle, name: "trigger", host, render });
}

/**
 * Takes dropped and pasted files. Put the trigger inside it, which is how
 * keyboard and screen reader users choose files.
 */
export function FileInputDropzone(
  props: FilePartProps<"div", FileFieldDropzoneState> & {
    /** `"document"` takes files dropped anywhere on the page, and shows `data-dragging` while files are over the window. */
    readonly target?: "element" | "document" | undefined;
    /** Somewhere else to take pasted files from, on top of pastes inside the zone. */
    readonly pasteTarget?: FileFieldPasteTarget | undefined;
    readonly children?: ReactNode | ((state: FileFieldDropzoneState) => ReactNode);
  },
): ReactNode {
  const handle = useContext(FileFieldContext);
  const key = useId();
  const { target, pasteTarget, render, ...rest } = props;
  if (handle === null) {
    return createElement("div", { "data-part": "input-dropzone", ...rest } as Record<string, unknown>);
  }
  handle.api.setZone(key, {
    ...(target === undefined ? {} : { target }),
    ...(pasteTarget === undefined ? {} : { pasteTarget }),
  });
  return FilePart<FileFieldDropzoneState>({ handle, name: "dropzone", host: rest, render, address: { scope: key } });
}

/** The files, as a list. Its children render once for each file, so put a FileInputItem in it. */
export function FileInputList(
  props: Omit<FilePartProps<"ul", FileFieldPartState>, "children"> & { readonly children?: ReactNode },
): ReactNode {
  const handle = useContext(FileFieldContext);
  const { render, children, ...rest } = props;
  if (handle === null) {
    return createElement("ul", { "data-part": "input-list", ...rest } as Record<string, unknown>, children);
  }
  return FilePart<FileFieldPartState>({
    handle,
    name: "list",
    host: {
      ...rest,
      children: (state: FileFieldPartState) =>
        state.value.map((file, index) =>
          createElement(FileItemContext.Provider, { key: fileKey(file), value: { file, index } }, children),
        ),
    },
    render,
  });
}

/**
 * One file. Arrow keys move between items, and Backspace or Delete removes the
 * focused one. Outside a FileInputList, it renders once for each file.
 */
export function FileInputItem(
  props: FilePartProps<"li", FileFieldItemState> & {
    readonly children?: ReactNode | ((state: FileFieldItemState) => ReactNode);
  },
): ReactNode {
  const handle = useContext(FileFieldContext);
  const item = useContext(FileItemContext);
  const { render, children, ...rest } = props;
  if (handle === null) {
    return typeof children === "function"
      ? null
      : createElement("li", { "data-part": "input-item", ...rest } as Record<string, unknown>, children);
  }
  if (item === null) {
    const files = (handle.state as unknown as FileFieldPartState).value;
    return createElement(
      Fragment,
      null,
      files.map((file, index) =>
        createElement(FileItemContext.Provider, { key: fileKey(file), value: { file, index } }, createElement(FileInputItem, props)),
      ),
    );
  }
  return FilePart<FileFieldItemState>({
    handle,
    name: "item",
    host: { ...rest, children },
    render,
    address: { index: item.index },
  });
}

/** Removes its item's file. It's named "Remove <file name>" unless you name it. */
export function FileInputItemRemove(
  props: Omit<FilePartProps<"button", { readonly disabled: boolean }>, "type"> & { readonly children?: ReactNode },
): ReactNode {
  const handle = useContext(FileFieldContext);
  const item = useContext(FileItemContext);
  const { render, children, ...rest } = props;
  if (handle === null || item === null) {
    return createElement(
      "button",
      { type: "button", "data-part": "input-item-remove", ...rest } as Record<string, unknown>,
      children ?? "×",
    );
  }
  return FilePart<{ readonly disabled: boolean }>({
    handle,
    name: "item-remove",
    host: { ...rest, children: children ?? "×" },
    render,
    address: { index: item.index },
  });
}

function FilePart<State>(props: {
  readonly handle: FieldHandle;
  readonly name: string;
  readonly host: Record<string, unknown>;
  readonly render?: RenderProp<PartElementProps<State>, State> | undefined;
  readonly address?: { readonly index?: number; readonly scope?: string };
}): ReactNode {
  return usePart<State>(
    props.handle,
    props.name,
    props.host,
    props.render,
    props.address,
  );
}

// The compatibility names for this entry.
export * from "./compat/file-input";
