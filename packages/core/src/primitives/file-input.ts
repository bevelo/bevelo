// A file input, on the headless kernel.
//
// The native input is still what opens the OS picker and what carries the
// accept/multiple/name attributes a form needs, but it is never the thing a user
// sees. Validation happens once, in one place (./file-input-core), so a file
// chosen through the picker and a file dropped on the zone go through exactly
// the same accept, size, count and host checks and produce exactly the same
// rejections.
//
// Nothing here throws at the host: callbacks are called inside a try/catch, and
// refused files are reported through `onReject` as one batch with every reason
// each failed, rather than an exception.
//
// The list is controlled when the host supplies `value`: every change is still
// reported, but the primitive writes nothing and the host's next prop is the
// list in effect. Without `value`, `defaultValue` seeds the list and a form
// reset returns to it.
//
// This is the first primitive with *collection* parts: the chosen files are a
// list, and the kernel's part addresses (primitive.ts:38-52) let a host render
// `input-item`, `file-name`, `file-size` and `input-item-remove` once per file
// by `index`. `when` reads the address, so an index past the end renders
// nothing and a shrinking list drops its rows instead of leaving stale ones.
//
// One operation is deliberately not here: the picker's click, which has to call
// `click()` on the hidden input. Core has no element binding (plan W1-11), so
// the adapter that owns the node wires it — the trigger part publishes the
// button and its name, and the wrapper opens the picker.
//
// Parts:
//
//   root               the `div[role=group]` that carries the label and the
//                      list's state (`data-state`, `data-dragover`, ...).
//   input              the root again, under the name the component's own
//                      `data-part` uses; a composition surface exposes it as
//                      the root element.
//   input-input        the hidden native input.
//   input-trigger      the labelled picker button.
//   input-dropzone     the drop target, when `dropzone` is on.
//   input-list         the `ul`, when at least one file is chosen.
//   input-item         one `li` per file (indexed).
//   file-name          the name span inside an item (indexed).
//   file-size          the size span inside an item (indexed).
//   input-item-remove  one Remove button per file (indexed).
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import {
  bindFileInputHidden,
  bindFileInputTrigger,
  openFileInputPicker,
} from "../bindings/text-field-behavior";
import { definePrimitive } from "../primitive";
import type { PartAddress, SlotDefinition } from "../primitive";
import type { AttrValue } from "../description";
import { preventInputDefault } from "../kernel/input";
import { createDetails } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";
import {
  formatFileSize,
  filesFrom,
  validateFiles,
} from "./file-input-core";
import type { FileRejection, FileValidator } from "./file-input-core";

export type PrimitiveFileInputOptions = {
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
   * primitive never writes its own list. */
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
  /** Reports every accepted selection, and every removal. `details.reason`
   * names the cause and `details.cancel()` keeps the current list when the
   * input owns it. */
  onChange?: (files: File[], details: PrimitiveFileInputDetails) => void;
  /** Older name for `onChange`; folded by the kernel. */
  onValueChange?: (files: File[], details: PrimitiveFileInputDetails) => void;
  /** Older name for `onChange`; folded by the kernel. */
  onFilesChange?: (files: File[], details: PrimitiveFileInputDetails) => void;
  /** One call per `add`, with every refused file and every reason it failed. */
  onReject?: (rejected: readonly FileRejection[]) => void;
};

/** What a change did beside the new value: what joined, left, and was refused. */
export type PrimitiveFileInputDetails = ChangeDetails<PrimitiveFileInputChangeReason> & {
  /** The files that joined the list. */
  readonly added: File[];
  /** The files that left the list, including one a new file replaced. */
  readonly removed: File[];
  /** The files that failed the checks, with every reason each failed. */
  readonly rejected: FileRejection[];
};

export type PrimitiveFileInputState = {
  readonly files: File[];
  readonly dragging: boolean;
  /** Whether `value` owns the list; latched once the host supplies it. */
  readonly controlled: boolean;
};

/** Why the file list changed. */
export type PrimitiveFileInputChangeReason =
  /** The system file picker reported a selection. */
  | "picker"
  /** Files were dropped on the zone. */
  | "drop"
  /** Files were pasted into the zone. */
  | "paste"
  /** A file's own Remove button removed it. */
  | "remove-press"
  /** A form reset restored `defaultValue`. */
  | "reset"
  /** A controller or api call changed it. */
  | "imperative";

export type PrimitiveFileInputApi = {
  /** The chosen files, as a copy. */
  files(): File[];
  /** Validates and adds files; never throws. `reason` names the gesture. */
  add(
    files: readonly File[],
    reason?: PrimitiveFileInputChangeReason,
    event?: unknown,
  ): void;
  /** Removes the file at a position, reporting the new list. */
  remove(index: number, reason?: PrimitiveFileInputChangeReason, event?: unknown): void;
  /** Drops every chosen file, reporting the empty list. */
  clear(reason?: PrimitiveFileInputChangeReason, event?: unknown): void;
  /** Restores `defaultValue` (or clears), reporting the reset. */
  reset(event?: unknown): void;
  /** Opens the OS picker, when the adapter that owns the node wires it. */
  open(event?: unknown): void;
  dragEnter(): void;
  dragOver(): void;
  dragLeave(): void;
  drop(): void;
};

/** Whether two lists hold the same files, in the same order. */
function sameFiles(left: readonly File[], right: readonly File[]): boolean {
  if (left.length !== right.length) {
    return false;
  }
  return left.every((file, index) => file === right[index]);
}

/** Whether the control keeps more than one file; `directory` implies it. */
function takesMany(options: PrimitiveFileInputOptions): boolean {
  return options.multiple === true || options.directory === true;
}

/** The position a repeated part means; the first one when the host gave none. */
function positionOf(address: PartAddress): number {
  return address.index ?? 0;
}

/** The file a repeated part means, or undefined past the end of the list. */
function fileAt(state: PrimitiveFileInputState, address: PartAddress): File | undefined {
  const index = positionOf(address);
  if (!Number.isInteger(index) || index < 0) {
    return undefined;
  }
  return state.files[index];
}

/** The root's attributes; `root` and `input` are the same element. */
function rootAttributes(
  state: PrimitiveFileInputState,
  options: PrimitiveFileInputOptions,
): Record<string, AttrValue> {
  return {
    role: "group",
    "data-slot": "file-input",
    "data-part": "input",
    "aria-label": options.label || undefined,
    "data-state": state.files.length === 0 ? "empty" : "filled",
    "data-disabled": options.disabled === true ? "" : undefined,
    "data-dropzone": options.dropzone === true ? "" : undefined,
    "data-dragover": state.dragging ? "" : undefined,
    "data-file-count": state.files.length,
    "data-multiple": takesMany(options) ? "" : undefined,
    "data-required": options.required === true ? "" : undefined,
    "data-directory": options.directory === true ? "" : undefined,
  };
}

/** The hidden input's `capture`: `true` is the bare attribute, `false` none. */
function captureAttribute(
  capture: PrimitiveFileInputOptions["capture"],
): AttrValue {
  if (capture === true) {
    return "";
  }
  return capture === false ? undefined : capture;
}

export const fileInputPrimitive = definePrimitive<
  PrimitiveFileInputOptions,
  PrimitiveFileInputState,
  PrimitiveFileInputApi
>({
  name: "file-input",
  defaults: {
    accept: "",
    multiple: false,
    directory: false,
    disabled: false,
    label: "File upload",
    maxSize: 0,
    minSize: 0,
    maxFiles: 0,
    dropzone: false,
    defaultValue: [],
    name: "",
    form: "",
    required: false,
  },
  options: {
    accept: "string",
    multiple: "boolean",
    directory: "boolean",
    disabled: "boolean",
    label: "string",
    maxSize: "number",
    minSize: "number",
    maxFiles: "number",
    dropzone: "boolean",
    value: "list",
    defaultValue: "list",
    validate: "callback",
    name: "string",
    form: "string",
    required: "boolean",
    capture: "value",
    onChange: "callback",
    onValueChange: "callback",
    onFilesChange: "callback",
    onReject: "callback",
  },
  aliasedAs: { onChange: ["onValueChange", "onFilesChange"] },
  state: (options) => ({
    files: [...(options.value ?? options.defaultValue ?? [])],
    dragging: false,
    controlled: options.value !== undefined,
  }),
  // `defaultValue` seeds the list once and is never folded back in: a later
  // `defaultValue` is not a value the user has, so it must not overwrite one.
  // `value` is the host's list, so every update that carries one replaces the
  // state's copy; the latch keeps it controlled once it has been supplied.
  sync: (options, state) => {
    const controlled = state.controlled || options.value !== undefined;
    const next: { controlled?: boolean; files?: File[] } = {};
    if (controlled !== state.controlled) {
      next.controlled = controlled;
    }
    if (options.value !== undefined && !sameFiles(options.value, state.files)) {
      next.files = [...options.value];
    }
    return Object.keys(next).length === 0
      ? undefined
      : (next as Partial<PrimitiveFileInputState>);
  },
  api: ({ get, set, options, emit }) => {
    /**
     * Reports the new list, then writes it when the primitive owns the value.
     *
     * Order follows the change-details model (kernel/details): the host hears
     * the new value with `details.reason` and `details.event` first, and its
     * `details.cancel()` is what keeps the current list — the input owns the
     * value, so an uncontrolled write is what the cancel refuses. A host that
     * throws still leaves the input consistent.
     */
    const report = (
      next: File[],
      reason: PrimitiveFileInputChangeReason,
      event?: unknown,
      change: {
        added?: readonly File[];
        removed?: readonly File[];
        rejected?: readonly FileRejection[];
      } = {},
    ): void => {
      const base = createDetails({
        reason,
        ...(event === undefined ? {} : { event }),
      });
      // The getter has to stay live: `cancel()` flips the base object's flag,
      // and the host may read `details.canceled` after the callback returns.
      const details: PrimitiveFileInputDetails = {
        ...base,
        added: [...(change.added ?? [])],
        removed: [...(change.removed ?? [])],
        rejected: [...(change.rejected ?? [])],
        get canceled() {
          return base.canceled;
        },
      };
      try {
        emit("onChange", [...next], details);
      } catch {
        // A host callback must never leave the input inconsistent.
      }
      if (details.canceled) {
        return;
      }
      if (get().controlled) {
        return;
      }
      set({ files: next });
    };
    const reject = (rejected: readonly FileRejection[]): void => {
      if (rejected.length === 0) {
        return;
      }
      try {
        emit("onReject", rejected);
      } catch {
        // Same rule as onChange.
      }
    };
    const editable = (): boolean => options().disabled !== true;
    const many = (): boolean => takesMany(options());
    let self: PrimitiveFileInputApi | undefined;
    const api: PrimitiveFileInputApi = {
      files() {
        return [...get().files];
      },
      add(input, reason: PrimitiveFileInputChangeReason = "imperative", event?: unknown) {
        if (!editable()) {
          return;
        }
        const current = options();
        const files = get().files;
        const multiple = many();
        const { accepted, rejected } = validateFiles(input, {
          accept: current.accept ?? "",
          multiple,
          maxFiles: current.maxFiles ?? 0,
          maxSize: current.maxSize ?? 0,
          minSize: current.minSize ?? 0,
          ...(current.validate === undefined ? {} : { validate: current.validate }),
          files,
        });
        if (accepted.length === 0) {
          // Nothing joins the list, so onChange has nothing to report; the
          // whole refused batch still reaches onReject once.
          reject(rejected);
          return;
        }
        // With `multiple`, a file the list already holds is not joined twice.
        // Without it, the first accepted file is the new list and the ones it
        // replaces are the removed files.
        const joined = multiple
          ? accepted.filter((file) => !files.includes(file))
          : accepted;
        const next = multiple ? [...files, ...joined] : [accepted[0] as File];
        const removed = multiple
          ? []
          : files.filter((file) => !next.includes(file));
        report(next, reason, event, { added: joined, removed, rejected });
        reject(rejected);
      },
      remove(index, reason: PrimitiveFileInputChangeReason = "imperative", event?: unknown) {
        if (!editable()) {
          return;
        }
        const files = get().files;
        const removed = files[index];
        if (removed === undefined) {
          return;
        }
        const next = files.filter((_file, position) => position !== index);
        report(next, reason, event, { added: [], removed: [removed] });
      },
      clear(reason: PrimitiveFileInputChangeReason = "imperative", event?: unknown) {
        if (!editable()) {
          return;
        }
        const files = get().files;
        report([], reason, event, { added: [], removed: files });
      },
      reset(event?: unknown) {
        // A form reset is not a user interaction on the control, so it runs
        // even while disabled: a disabled native input resets too.
        const files = get().files;
        const next = [...(options().defaultValue ?? [])];
        const added = next.filter((file) => !files.includes(file));
        const removed = files.filter((file) => !next.includes(file));
        report(next, "reset", event, { added, removed });
      },
      open(_event?: unknown) {
        // The picker's click calls `click()` on the hidden input; the binding
        // registry knows the node once the hidden slot is mounted.
        if (self !== undefined) {
          openFileInputPicker(self);
        }
      },
      dragEnter() {
        if (!editable()) {
          return;
        }
        set({ dragging: true });
      },
      dragOver() {
        if (!editable()) {
          return;
        }
        set({ dragging: true });
      },
      dragLeave() {
        if (!editable()) {
          return;
        }
        set({ dragging: false });
      },
      drop() {
        if (!editable()) {
          return;
        }
        set({ dragging: false });
      },
    };
    self = api;
    return self;
  },
  slots: (_state, options): Record<
    string,
    SlotDefinition<PrimitiveFileInputOptions, PrimitiveFileInputState, PrimitiveFileInputApi>
  > => ({
    root: {
      tag: "div",
      selects: (current, opts) => [
        current.files.length,
        current.dragging,
        opts.disabled === true,
        takesMany(opts),
        opts.required === true,
        opts.dropzone === true,
      ],
      state: (current) => ({
        value: current.files,
        files: current.files,
        count: current.files.length,
        empty: current.files.length === 0,
        dragging: current.dragging,
        disabled: options.disabled === true,
        multiple: takesMany(options),
        required: options.required === true,
        dropzone: options.dropzone === true,
      }),
      attrs: (current) => rootAttributes(current, options),
    },
    // The same element under the name the component's `data-part` has carried
    // since before this migration, so the composition surface can expose it.
    input: {
      tag: "div",
      selects: (current, opts) => [
        current.files.length,
        current.dragging,
        opts.disabled === true,
      ],
      attrs: (current) => rootAttributes(current, options),
    },
    "input-input": {
      tag: "input",
      selects: (current, opts) => [
        current.files.length,
        opts.accept,
        opts.multiple,
        opts.directory,
        opts.capture,
        opts.name,
        opts.form,
        opts.required,
        opts.disabled,
      ],
      state: (current) => ({
        count: current.files.length,
        files: current.files,
        multiple: takesMany(options),
        disabled: options.disabled === true,
      }),
      attrs: (): Record<string, AttrValue> => ({
        type: "file",
        "data-slot": "file-input-input",
        "data-part": "input-input",
        hidden: true,
        "aria-hidden": "true",
        tabindex: "-1",
        accept: options.accept || undefined,
        multiple: takesMany(options) ? true : undefined,
        // The standard spelling for a folder picker, plus the older one some
        // browsers read; `directory` in the options means both.
        webkitdirectory: options.directory === true ? "" : undefined,
        directory: options.directory === true ? "" : undefined,
        capture: captureAttribute(options.capture),
        name: options.name || undefined,
        form: options.form || undefined,
        required: options.required === true ? true : undefined,
        disabled: options.disabled === true ? true : undefined,
      }),
      bind: bindFileInputHidden,
      on: (_current, _options, ctx) => ({
        change: (event) => {
          if (options.disabled === true) {
            return;
          }
          const target = (event as { target?: unknown } | null)?.target as
            | { files?: FileList | null; value?: unknown }
            | null;
          if (target === null) {
            return;
          }
          try {
            ctx.api.add(filesFrom(target.files), "picker", event);
          } catch {
            // A malformed FileList is not worth throwing at the host.
          }
          // Reset so choosing the same file again still fires a change.
          if (typeof target.value === "string") {
            target.value = "";
          }
        },
      }),
    },
    "input-trigger": {
      tag: "button",
      selects: (_current, opts) => [takesMany(opts), opts.disabled === true],
      state: () => ({
        label: takesMany(options) ? "Choose files" : "Choose file",
        disabled: options.disabled === true,
      }),
      attrs: (): Record<string, AttrValue> => ({
        type: "button",
        "aria-label": takesMany(options) ? "Choose files" : "Choose file",
        disabled: options.disabled === true ? true : undefined,
        "aria-disabled": options.disabled === true ? "true" : undefined,
        "data-action": "choose",
        "data-slot": "file-input-trigger",
        "data-part": "input-trigger",
      }),
      bind: bindFileInputTrigger,
    },
    "input-dropzone": {
      tag: "div",
      when: () => options.dropzone === true,
      selects: (current, opts) => [opts.dropzone === true, current.dragging],
      state: (current) => ({ dragging: current.dragging }),
      attrs: (current): Record<string, AttrValue> => ({
        "data-dropzone": "",
        "data-slot": "file-input-dropzone",
        "data-part": "input-dropzone",
        "data-state": current.dragging ? "dragover" : "idle",
        "aria-hidden": "true",
      }),
      on: (_current, _options, ctx) => ({
        dragenter: (event) => {
          if (options.disabled === true) {
            return;
          }
          preventInputDefault(event);
          ctx.api.dragEnter();
        },
        dragover: (event) => {
          if (options.disabled === true) {
            return;
          }
          // Without preventDefault the browser navigates to the file.
          preventInputDefault(event);
          ctx.api.dragOver();
        },
        dragleave: () => {
          if (options.disabled === true) {
            return;
          }
          ctx.api.dragLeave();
        },
        drop: (event) => {
          if (options.disabled === true) {
            return;
          }
          preventInputDefault(event);
          ctx.api.drop();
          const transfer = (event as { dataTransfer?: { files?: FileList | null } | null } | null)?.dataTransfer;
          try {
            ctx.api.add(filesFrom(transfer?.files), "drop", event);
          } catch {
            // Ignore a malformed transfer.
          }
        },
      }),
    },
    "input-list": {
      tag: "ul",
      when: (current) => current.files.length > 0,
      selects: (current) => [current.files.length > 0, current.files.length],
      state: (current) => ({ count: current.files.length }),
      attrs: (): Record<string, AttrValue> => ({
        "aria-label": "Selected files",
        "data-file-list": "",
        "data-slot": "file-input-list",
        "data-part": "input-list",
      }),
    },
    "input-item": {
      tag: "li",
      when: (current, _options, address) => fileAt(current, address) !== undefined,
      selects: (current, _opts, address) => {
        const file = fileAt(current, address);
        return [file?.name, file?.size];
      },
      state: (current, _options, address) => ({
        index: positionOf(address),
        name: fileAt(current, address)?.name ?? "",
      }),
      attrs: (_current, _options, address): Record<string, AttrValue> => ({
        "data-file": "",
        "data-slot": "file-input-item",
        "data-part": "input-item",
        "data-file-index": positionOf(address),
      }),
    },
    "file-name": {
      tag: "span",
      when: (current, _options, address) => fileAt(current, address) !== undefined,
      selects: (current, _opts, address) => [fileAt(current, address)?.name],
      state: (current, _options, address) => ({
        name: fileAt(current, address)?.name ?? "",
      }),
      attrs: (): Record<string, AttrValue> => ({ "data-file-name": "" }),
    },
    "file-size": {
      tag: "span",
      when: (current, _options, address) => fileAt(current, address) !== undefined,
      selects: (current, _opts, address) => [fileAt(current, address)?.size],
      state: (current, _options, address) => ({
        size: formatFileSize(fileAt(current, address)?.size ?? 0),
      }),
      attrs: (): Record<string, AttrValue> => ({ "data-file-size": "" }),
    },
    "input-item-remove": {
      tag: "button",
      when: (current, _options, address) => fileAt(current, address) !== undefined,
      selects: (current, opts, address) => [
        fileAt(current, address)?.name,
        opts.disabled === true,
      ],
      state: (current, _options, address) => ({
        index: positionOf(address),
        name: fileAt(current, address)?.name ?? "",
        disabled: options.disabled === true,
      }),
      attrs: (current, _options, address): Record<string, AttrValue> => ({
        type: "button",
        "aria-label": `Remove ${fileAt(current, address)?.name ?? ""}`,
        disabled: options.disabled === true ? true : undefined,
        "data-action": "remove",
        "data-slot": "file-input-item-remove",
        "data-part": "input-item-remove",
      }),
      on: (_current, _options, ctx, address) => ({
        click: (event) => {
          preventInputDefault(event);
          ctx.api.remove(positionOf(address), "remove-press", event);
        },
      }),
    },
  }),
  agent: {
    actions: ["clear", "reset", "open", "remove"],
  },
});

export { formatFileSize, validateFiles };
export { FILE_REJECTION_REASONS, acceptsFile, rejectionFor } from "./file-input-core";
export type {
  FileRejection,
  FileRejectionReason,
  FileValidationContext,
  FileValidationResult,
  FileValidationRules,
  FileValidator,
} from "./file-input-core";
