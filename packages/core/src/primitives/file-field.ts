// A file input the host composes: the files a user chose, dropped or pasted,
// as its value. A trigger alone is an upload button; drop zones take drops and
// pastes, and a list shows the files, each removable. A hidden
// <input type="file"> opens the picker and is what a form submits.
//
// The primitive keeps the value, what each drop zone is being dragged over
// with, the item that takes Tab into the list, and the change and rejection
// reports. The DOM work (the hidden input's files, drags, drops and pastes,
// moving focus between items, announcements) is in ../bindings/file-field.
//
// @internal — the React file input's primitive; not a public subpath.

import {
  announceFileChange,
  bindFileFieldDropzone,
  bindFileFieldInput,
  focusFileFieldTrigger,
  openFileFieldPicker,
  pressFileItemKey,
  removeFileItem,
} from "../bindings/file-field";
import type { AttrValue } from "../description";
import { createDetails, resolveSource } from "../kernel/details";
import type { ChangeDetails, ChangeSource } from "../kernel/details";
import { definePrimitive } from "../primitive";
import type { PartAddress, SlotDefinition } from "../primitive";
import { validateFiles } from "./file-input-core";
import type { FileRejection, FileValidator } from "./file-input-core";

/** Why the files changed. */
export type FileFieldChangeReason = "picker" | "drop" | "paste" | "remove-press" | "reset" | "imperative";

/** What a change did, beside the new value. */
export type FileFieldChange = {
  readonly reason: FileFieldChangeReason;
  /** The files that joined the value. */
  readonly added: File[];
  /** The files that left the value, including the one a new file replaces without `multiple`. */
  readonly removed: File[];
  /** The files that failed the checks, each with its reasons. They never join the value. */
  readonly rejected: FileRejection[];
};

/** What `onChange` receives after the files. `cancel()` keeps the files as they were. */
export type FileFieldChangeDetails = ChangeDetails<FileFieldChangeReason> & Omit<FileFieldChange, "reason">;

/** What `onReject` receives after the rejected files. */
export type FileFieldRejectDetails = {
  readonly reason: FileFieldChangeReason;
  readonly event?: unknown;
  readonly source: ChangeSource;
};

/** Options for a write from outside the file input. */
export type FileFieldSetOptions = {
  readonly reason?: FileFieldChangeReason | undefined;
  readonly event?: unknown;
};

/** Whether the files dragged over a zone look acceptable, from their types and count. */
export type FileDragStatus = "accept" | "reject";

/** Where a drop zone takes pasted files from, on top of pastes inside it. */
export type FileFieldPasteTarget = "document" | string | Element | null | (() => Element | null | undefined);

/** A drop zone's settings, read when each event happens. */
export type FileFieldZoneProps = {
  /** `"document"` takes files dropped anywhere on the page. */
  readonly target?: "element" | "document" | undefined;
  readonly pasteTarget?: FileFieldPasteTarget | undefined;
};

export type PrimitiveFileFieldOptions = {
  /** The files, for a controlled file input. */
  value?: File[];
  /** The files at first. A form reset returns to them. */
  defaultValue?: File[];
  /** HTML accept syntax: extensions, exact MIME types, or type wildcards. */
  accept?: string;
  /** Holds more than one file. Without it, a new file replaces the one it has. */
  multiple?: boolean;
  /** Picks a whole folder. Turns on `multiple`. */
  directory?: boolean;
  /** Opens the camera on phones instead of the files. */
  capture?: "user" | "environment" | boolean;
  /** Most files it holds; 0 means no limit. */
  maxFiles?: number;
  /** Largest accepted file in bytes; 0 means no limit. */
  maxSize?: number;
  /** Smallest accepted file in bytes; 0 means no minimum. */
  minSize?: number;
  /** A check of your own, after the built-in ones. Return a reason to refuse the file. */
  validate?: FileValidator;
  /** The name the files submit under. Without one, nothing is submitted. */
  name?: string;
  /** The id of a form to belong to, when it isn't inside that form. */
  form?: string;
  /** Blocks form submission until it holds a file. */
  required?: boolean;
  disabled?: boolean;
  /**
   * The hidden input's id, which a label's `for` names so a press on it opens
   * the picker. The trigger's id is this one with `-trigger`.
   */
  id?: string;
  /** What screen readers hear after a change. Return null for nothing. */
  announcement?: (change: FileFieldChange) => string | null | undefined;
  /** Every change that adds or removes files. */
  onChange?: (files: File[], details: FileFieldChangeDetails) => void;
  /** Every batch with files that failed the checks, after `onChange`, even when none were accepted. */
  onReject?: (rejected: FileRejection[], details: FileFieldRejectDetails) => void;
};

export type PrimitiveFileFieldState = {
  value: File[];
  /** What a form reset returns to. */
  initial: File[];
  /** Disabled by a `<fieldset>` around the input. */
  formDisabled: boolean;
  /** The drop zones files are over, by key, with how the files look. */
  drags: Readonly<Record<string, FileDragStatus>>;
  /** The file whose item takes Tab into the list; the first one until another is focused. */
  activeItem: File | null;
};

export type PrimitiveFileFieldApi = {
  getValue(): File[];
  /** Replaces the files without checking them. False when canceled or unchanged. */
  setValue(files: readonly File[], options?: FileFieldSetOptions): boolean;
  /** Runs files through the checks and adds the accepted ones, like a drop. False when disabled, canceled or unchanged. */
  addFiles(files: readonly File[], options?: FileFieldSetOptions): boolean;
  /** Removes one file. False when it isn't there, or the change is canceled. */
  removeFile(file: File, options?: FileFieldSetOptions): boolean;
  /** Removes the file at `index`. False when there is none, or the change is canceled. */
  remove(index: number): boolean;
  /** Removes every file. */
  clear(options?: FileFieldSetOptions): boolean;
  /** Opens the file picker. False when disabled. */
  open(): boolean;
  /** Moves focus to the trigger. */
  focus(): void;
  /** Whether files are dragged over a drop zone. */
  isDragging(): boolean;
  /** Puts the files a form reset returns to back. */
  reset(event?: unknown): void;
  /** The rules for the next files; `maxFiles` counts the room left. */
  rules(): { accept: string; multiple: boolean; maxFiles: number };
  /** Records how the files dragged over a zone look, or that they left. */
  setDrag(key: string, status: FileDragStatus | null): void;
  /** Records a drop zone's settings. */
  setZone(key: string, props: FileFieldZoneProps): void;
  /** A drop zone's settings. */
  zone(key: string): FileFieldZoneProps;
  /** Records the item focus last went to. */
  setActiveItem(file: File): void;
  /** Records whether a `<fieldset>` around the input disables it. */
  setFormDisabled(disabled: boolean): void;
  /** Whether it's disabled, by itself or a fieldset. */
  disabled(): boolean;
};

/** What render functions and state-based class names of the root, trigger and list receive. */
export type FileFieldPartState = {
  readonly value: readonly File[];
  readonly disabled: boolean;
  readonly required: boolean;
  readonly dragging: boolean;
};

/** What a drop zone's render functions receive. */
export type FileFieldDropzoneState = {
  readonly dragging: boolean;
  readonly dragAccept: boolean;
  readonly dragReject: boolean;
  readonly disabled: boolean;
};

/** What an item's render functions receive. */
export type FileFieldItemState = {
  readonly file: File;
  readonly index: number;
  readonly disabled: boolean;
};

const flag = (on: boolean): "" | undefined => (on ? "" : undefined);

const takesMany = (options: PrimitiveFileFieldOptions): boolean => options.multiple === true || options.directory === true;

const isDisabled = (state: PrimitiveFileFieldState, options: PrimitiveFileFieldOptions): boolean =>
  options.disabled === true || state.formDisabled;

const isDragging = (state: PrimitiveFileFieldState): boolean => Object.keys(state.drags).length > 0;

function sameFiles(left: readonly File[], right: readonly File[]): boolean {
  return left.length === right.length && left.every((file, index) => file === right[index]);
}

const plural = (count: number): string => `${count} ${count === 1 ? "file" : "files"}`;

/** What a change announces, like "2 files accepted. 1 file rejected." or "photo.png removed." */
export function describeFileChange(change: FileFieldChange): string | null {
  if (change.reason === "reset") {
    return null;
  }
  const parts: string[] = [];
  if (change.added.length > 0) {
    parts.push(`${plural(change.added.length)} accepted.`);
  }
  if (change.rejected.length > 0) {
    parts.push(`${plural(change.rejected.length)} rejected.`);
  }
  if (change.removed.length > 0 && change.added.length === 0) {
    const first = change.removed[0] as File;
    parts.push(change.removed.length === 1 ? `${first.name} removed.` : `${plural(change.removed.length)} removed.`);
  }
  return parts.length > 0 ? parts.join(" ") : null;
}

// Files have no natural key, so each gets one the first time it's seen.
const fileKeys = new WeakMap<object, string>();
let fileCount = 0;

/** A key for a file that stays the same while the file lives, for lists keyed by file. */
export function fileKey(file: object): string {
  let key = fileKeys.get(file);
  if (key === undefined) {
    fileCount += 1;
    key = `file-${fileCount}`;
    fileKeys.set(file, key);
  }
  return key;
}

function partState(state: PrimitiveFileFieldState, options: PrimitiveFileFieldOptions): FileFieldPartState {
  return {
    value: state.value,
    disabled: isDisabled(state, options),
    required: options.required === true,
    dragging: isDragging(state),
  };
}

function formFlags(state: PrimitiveFileFieldState, options: PrimitiveFileFieldOptions): Record<string, AttrValue> {
  return {
    "data-disabled": flag(isDisabled(state, options)),
    "data-required": flag(options.required === true),
  };
}

function zoneState(state: PrimitiveFileFieldState, options: PrimitiveFileFieldOptions, address: PartAddress): FileFieldDropzoneState {
  const status = state.drags[address.scope ?? ""];
  return {
    dragging: status !== undefined,
    dragAccept: status === "accept",
    dragReject: status === "reject",
    disabled: isDisabled(state, options),
  };
}

function fileAt(state: PrimitiveFileFieldState, address: PartAddress): File | undefined {
  return state.value[address.index ?? 0];
}

// The item that takes Tab into the list: the last one focused, else the first.
function isActiveItem(state: PrimitiveFileFieldState, file: File | undefined): boolean {
  const active = state.activeItem;
  if (active !== null && state.value.includes(active)) {
    return active === file;
  }
  return file !== undefined && state.value[0] === file;
}

/** The trigger's id, from the hidden input's. */
export function fileTriggerId(id: string): string {
  return `${id}-trigger`;
}

const HIDDEN_INPUT_STYLE =
  "position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;opacity:0;pointer-events:none";

type Slots = Record<string, SlotDefinition<PrimitiveFileFieldOptions, PrimitiveFileFieldState, PrimitiveFileFieldApi>>;

export const fileFieldPrimitive = definePrimitive<PrimitiveFileFieldOptions, PrimitiveFileFieldState, PrimitiveFileFieldApi>({
  name: "file-input",
  defaults: {
    accept: "",
    multiple: false,
    directory: false,
    maxFiles: 0,
    maxSize: 0,
    minSize: 0,
    name: "",
    form: "",
    required: false,
    disabled: false,
    id: "",
  },
  options: {
    value: "list",
    defaultValue: "list",
    accept: "string",
    multiple: "boolean",
    directory: "boolean",
    capture: "value",
    maxFiles: "number",
    maxSize: "number",
    minSize: "number",
    validate: "callback",
    name: "string",
    form: "string",
    required: "boolean",
    disabled: "boolean",
    id: "string",
    announcement: "callback",
    onChange: "callback",
    onReject: "callback",
  },
  controlled: ["value"],
  state: (options) => {
    const value = [...(options.value ?? options.defaultValue ?? [])];
    return {
      value,
      initial: [...(options.defaultValue ?? value)],
      formDisabled: false,
      drags: {},
      activeItem: null,
    };
  },
  sync: (options) => (options.defaultValue === undefined ? {} : { initial: [...options.defaultValue] }),
  api: ({ get, set, options, emit }) => {
    const zones = new Map<string, FileFieldZoneProps>();
    let self: PrimitiveFileFieldApi | undefined;

    // Reports a change with what it added, removed and rejected, then
    // announces it, unless it was canceled. A batch that changes nothing
    // because every file was rejected still reaches `onReject` and the announcement.
    const commit = (
      next: readonly File[],
      reason: FileFieldChangeReason,
      event: unknown,
      change: { added?: readonly File[]; removed?: readonly File[]; rejected?: readonly FileRejection[] } = {},
    ): boolean => {
      const summary: FileFieldChange = {
        reason,
        added: [...(change.added ?? [])],
        removed: [...(change.removed ?? [])],
        rejected: [...(change.rejected ?? [])],
      };
      const differs = !sameFiles(get().value, next);
      let changed = false;
      if (differs) {
        const base = createDetails<FileFieldChangeReason>({ reason, ...(event === undefined ? {} : { event }) });
        const details: FileFieldChangeDetails = {
          ...base,
          added: summary.added,
          removed: summary.removed,
          rejected: summary.rejected,
          get canceled() {
            return base.canceled;
          },
        };
        emit("onChange", [...next], details);
        changed = !details.canceled;
        if (changed) {
          set({ value: [...next] });
        }
      }
      // After the change, so a handler that clears messages on a change
      // doesn't clear the ones for this batch's rejections.
      if (summary.rejected.length > 0) {
        emit("onReject", summary.rejected, {
          reason,
          ...(event === undefined ? {} : { event }),
          source: resolveSource(event),
        });
      }
      if (differs && !changed) {
        return false;
      }
      const message = options().announcement?.(summary) ?? describeFileChange(summary);
      if (message && self !== undefined) {
        announceFileChange(self, message);
      }
      return changed;
    };

    const disabled = (): boolean => isDisabled(get(), options());

    const rules = (): { accept: string; multiple: boolean; maxFiles: number } => {
      const current = options();
      const multiple = takesMany(current);
      const maxFiles = current.maxFiles ?? 0;
      return {
        accept: current.accept ?? "",
        multiple,
        maxFiles: multiple ? (maxFiles > 0 ? Math.max(0, maxFiles - get().value.length) : Number.POSITIVE_INFINITY) : 1,
      };
    };

    // With `multiple` the accepted files join the value, up to `maxFiles` in
    // all; without it, the first one replaces it, and a batch with nothing
    // accepted keeps the file it has.
    const receive = (files: readonly File[], reason: FileFieldChangeReason, event?: unknown): boolean => {
      if (disabled()) {
        return false;
      }
      const current = options();
      const value = get().value;
      const multiple = takesMany(current);
      const { accepted, rejected } = validateFiles(files, {
        accept: current.accept ?? "",
        multiple,
        maxFiles: current.maxFiles ?? 0,
        maxSize: current.maxSize ?? 0,
        minSize: current.minSize ?? 0,
        ...(current.validate === undefined ? {} : { validate: current.validate }),
        files: multiple ? value : [],
      });
      if (!multiple && accepted.length === 0) {
        return commit(value, reason, event, { rejected });
      }
      const kept = multiple ? value : [];
      const added = accepted.filter((file) => !kept.includes(file));
      const removed = multiple ? [] : value.filter((file) => !added.includes(file));
      return commit([...kept, ...added], reason, event, { added, removed, rejected });
    };

    // Replaces the files as they are, without the checks.
    const replace = (files: readonly File[], reason: FileFieldChangeReason, event?: unknown): boolean => {
      const value = get().value;
      return commit(files, reason, event, {
        added: files.filter((file) => !value.includes(file)),
        removed: value.filter((file) => !files.includes(file)),
      });
    };

    const api: PrimitiveFileFieldApi = {
      getValue: () => [...get().value],
      setValue: (files, given) => replace(files, given?.reason ?? "imperative", given?.event),
      addFiles: (files, given) => receive(files, given?.reason ?? "imperative", given?.event),
      removeFile: (file, given) => {
        const value = get().value;
        if (disabled() || !value.includes(file)) {
          return false;
        }
        return commit(
          value.filter((item) => item !== file),
          given?.reason ?? "imperative",
          given?.event,
          { removed: [file] },
        );
      },
      remove: (index) => {
        const file = get().value[index];
        return file !== undefined && api.removeFile(file);
      },
      clear: (given) => replace([], given?.reason ?? "imperative", given?.event),
      open: () => !disabled() && openFileFieldPicker(api),
      focus: () => focusFileFieldTrigger(api),
      isDragging: () => isDragging(get()),
      reset: (event) => {
        // A controlled value with no `defaultValue` has nothing to return to.
        if (options().value !== undefined && options().defaultValue === undefined) {
          return;
        }
        replace(get().initial, "reset", event);
      },
      rules,
      setDrag: (key, status) => {
        const { [key]: current, ...rest } = get().drags;
        if (current === (status ?? undefined)) {
          return;
        }
        set({ drags: status === null ? rest : { ...rest, [key]: status } });
      },
      setZone: (key, props) => {
        zones.set(key, props);
      },
      zone: (key) => zones.get(key) ?? {},
      setActiveItem: (file) => {
        if (get().activeItem !== file) {
          set({ activeItem: file });
        }
      },
      setFormDisabled: (formDisabled) => {
        if (get().formDisabled !== formDisabled) {
          set({ formDisabled });
        }
      },
      disabled,
    };
    self = api;
    return api;
  },
  slots: (): Slots => ({
    root: {
      tag: "div",
      state: partState,
      attrs: (state, options) => ({
        "data-slot": "file-input",
        ...formFlags(state, options),
        "data-dragging": flag(isDragging(state)),
      }),
    },
    // Opens the picker and holds the files a form submits.
    input: {
      tag: "input",
      attrs: (_state, options) => ({
        type: "file",
        id: options.id === "" ? undefined : options.id,
        accept: options.accept === "" ? undefined : options.accept,
        multiple: takesMany(options) ? true : undefined,
        webkitdirectory: options.directory === true ? "" : undefined,
        capture: options.capture === true ? "" : options.capture === false ? undefined : options.capture,
        name: options.name === "" ? undefined : options.name,
        form: options.form === "" ? undefined : options.form,
        required: options.required === true ? true : undefined,
        disabled: options.disabled === true ? true : undefined,
        "aria-hidden": "true",
        tabindex: "-1",
        style: HIDDEN_INPUT_STYLE,
        "data-slot": "file-input-input",
      }),
      bind: (el, ctx) => bindFileFieldInput(el, ctx),
    },
    trigger: {
      tag: "button",
      state: partState,
      attrs: (state, options) => ({
        type: "button",
        id: options.id === "" ? undefined : fileTriggerId(options.id ?? ""),
        // A trigger outside a disabled fieldset isn't disabled by it natively.
        disabled: isDisabled(state, options) ? true : undefined,
        ...formFlags(state, options),
        "data-slot": "file-input-trigger",
      }),
      on: (_state, _options, ctx) => ({
        click: () => {
          ctx.api.open();
        },
      }),
    },
    // Takes dropped and pasted files. It has no role and no tab stop: the
    // trigger is the way in for keyboards and screen readers.
    dropzone: {
      tag: "div",
      state: zoneState,
      attrs: (state, options, address) => {
        const zone = zoneState(state, options, address);
        return {
          "data-dragging": flag(zone.dragging),
          "data-drag-accept": flag(zone.dragAccept),
          "data-drag-reject": flag(zone.dragReject),
          "data-disabled": flag(zone.disabled),
          "data-slot": "file-input-dropzone",
        };
      },
      bind: (el, ctx) => bindFileFieldDropzone(el, ctx),
    },
    list: {
      tag: "ul",
      state: partState,
      attrs: (state, options) => ({
        ...formFlags(state, options),
        "data-slot": "file-input-list",
      }),
    },
    // One file, addressed by its index. The list is one tab stop: arrow keys
    // move between items, and Backspace or Delete removes the focused one.
    item: {
      tag: "li",
      when: (state, _options, address) => fileAt(state, address) !== undefined,
      state: (state, options, address): FileFieldItemState => ({
        file: fileAt(state, address) as File,
        index: address.index ?? 0,
        disabled: isDisabled(state, options),
      }),
      attrs: (state, options, address) => ({
        tabindex: isActiveItem(state, fileAt(state, address)) ? "0" : "-1",
        "data-disabled": flag(isDisabled(state, options)),
        "data-index": address.index ?? 0,
        "data-slot": "file-input-item",
      }),
      on: (state, _options, ctx, address) => ({
        keydown: (event) => {
          const file = fileAt(state, address);
          if (file !== undefined) {
            pressFileItemKey(ctx.api, event, file);
          }
        },
        focusin: () => {
          const file = fileAt(state, address);
          if (file !== undefined) {
            ctx.api.setActiveItem(file);
          }
        },
      }),
    },
    // Removes its item's file. Out of the tab order, since Backspace on the item does the same.
    "item-remove": {
      tag: "button",
      when: (state, _options, address) => fileAt(state, address) !== undefined,
      state: (state, options) => ({ disabled: isDisabled(state, options) }),
      attrs: (state, options, address) => ({
        type: "button",
        tabindex: "-1",
        "aria-label": `Remove ${fileAt(state, address)?.name ?? ""}`,
        disabled: isDisabled(state, options) ? true : undefined,
        "data-disabled": flag(isDisabled(state, options)),
        "data-slot": "file-input-item-remove",
      }),
      on: (state, _options, ctx, address) => ({
        click: (event) => {
          const file = fileAt(state, address);
          if (file !== undefined) {
            removeFileItem(ctx.api, file, event);
          }
        },
      }),
    },
  }),
  agent: {
    actions: {
      remove: { args: { index: "number" } },
      clear: {},
      reset: {},
      open: {},
    },
  },
});
