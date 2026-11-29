// File input as a composable DOM behavior. `validateFiles` owns the rule
// decision once for picker, drop and paste; this behavior owns the list state,
// controlled/cancelable change reporting, native input wiring, picker opening,
// dropzone gestures and the best-effort FileList synchronization a real form
// needs. The host still owns the visible list, previews, removal buttons and
// every piece of copy.
//
// @experimental — the shape may change in any minor release.

import { filesFrom, validateFiles } from "../primitives/file-input-core";
import type { FileRejection as PrimitiveFileRejection, FileValidator } from "../primitives/file-input-core";

/** A file refused by the shared file-input validation path. */
export type FileInputRejection = PrimitiveFileRejection;

/** Why the file list changed. */
export type FileInputChangeReason = "picker" | "drop" | "paste" | "remove-press" | "reset" | "imperative";

/** What a change did beside the new value. */
export interface FileInputChangeDetails {
  readonly reason: FileInputChangeReason;
  readonly event?: unknown;
  readonly added: readonly File[];
  readonly removed: readonly File[];
  readonly rejected: readonly FileInputRejection[];
  readonly canceled: boolean;
  cancel(): void;
}

/** Options for {@link createFileInput}. */
export interface FileInputOptions {
  /** Controlled file list, or a getter re-read by gestures. Undefined means uncontrolled. */
  readonly value?: readonly File[] | (() => readonly File[] | undefined);
  /** Initial uncontrolled files and the list a reset restores. */
  readonly defaultValue?: readonly File[];
  /** HTML accept syntax: extensions, exact MIME types, or type wildcards. */
  readonly accept?: string;
  /** Whether the list keeps more than one file. */
  readonly multiple?: boolean;
  /** Picks a whole folder where the platform supports it; implies multiple. */
  readonly directory?: boolean;
  /** Most files the list may hold; 0 or undefined means no limit. Counts files already held. */
  readonly maxFiles?: number;
  /** Largest accepted file in bytes; 0 or undefined means no limit. */
  readonly maxSize?: number;
  /** Smallest accepted file in bytes; 0 or undefined means no minimum. */
  readonly minSize?: number;
  /** Runs after the built-in checks. Return a reason to refuse the file. */
  readonly validate?: FileValidator;
  /** The name the native input submits under. */
  readonly name?: string;
  /** The id of a form to belong to when the input is outside it. */
  readonly form?: string;
  /** Whether the native input requires a file for native constraint validation. */
  readonly required?: boolean;
  /** Opens the camera instead of the picker where the platform allows it. */
  readonly capture?: "user" | "environment" | boolean;
  /** Disables picker, drop, paste, removal and trigger opening. Reset still runs. */
  readonly disabled?: boolean | (() => boolean);
  /** Reports every accepted selection and removal before the uncontrolled value is written. `details.cancel()` refuses that write. */
  readonly onChange?: (files: readonly File[], details: FileInputChangeDetails) => void;
  /** Reports every refused batch once, including batches that also accepted files. */
  readonly onReject?: (rejected: readonly FileInputRejection[]) => void;
  /** Reports dragging state after the dropzone attribute has been written. */
  readonly onDraggingChange?: (dragging: boolean) => void;
}

/** The handle a file-input behavior returns. */
export interface FileInputBinding {
  /** The effective files, controlled or uncontrolled. */
  files(): readonly File[];
  /** Whether a dropzone drag is currently over the control. */
  dragging(): boolean;
  /** Validates and adds files. Returns the files that joined before cancel/controlled policy. */
  add(input: readonly File[], reason?: FileInputChangeReason, event?: unknown): readonly File[];
  /** Removes the file at one index. */
  remove(index: number, reason?: FileInputChangeReason, event?: unknown): boolean;
  /** Drops every chosen file. */
  clear(reason?: FileInputChangeReason, event?: unknown): boolean;
  /** Restores `defaultValue`, even while disabled, matching native form reset semantics. */
  reset(event?: unknown): void;
  /** Opens the OS picker through the bound input. */
  open(): boolean;
  /** Wires the native file input and owns its carrier synchronization. */
  bindInput(element: HTMLInputElement): () => void;
  /** Wires a trigger that opens the picker. */
  bindTrigger(element: HTMLElement): () => void;
  /** Wires a drop/paste target and its dragging state attribute. */
  bindDropzone(element: HTMLElement): () => void;
  /** Re-reads dynamic options and controlled files, then rewrites the native input/carrier. */
  refresh(): void;
  /** Releases every element binding and ignores future events. */
  dispose(): void;
}

function controlledInput(input: FileInputOptions["value"]): readonly File[] | undefined {
  return typeof input === "function" ? input() : input;
}

function sameFiles(left: readonly File[], right: readonly File[]): boolean {
  return left.length === right.length && left.every((file, index) => file === right[index]);
}

function many(options: FileInputOptions): boolean {
  return options.multiple === true || options.directory === true;
}

function inputDisabled(options: FileInputOptions): boolean {
  return typeof options.disabled === "function" ? options.disabled() : options.disabled === true;
}

function writeInputAttributes(input: HTMLInputElement, options: FileInputOptions): void {
  input.type = "file";
  input.toggleAttribute("multiple", many(options));
  input.toggleAttribute("required", options.required === true);
  input.toggleAttribute("disabled", inputDisabled(options));
  if (options.accept !== undefined && options.accept !== "") input.setAttribute("accept", options.accept);
  else input.removeAttribute("accept");
  if (options.name !== undefined && options.name !== "") input.name = options.name;
  if (options.form !== undefined && options.form !== "") input.setAttribute("form", options.form);
  else input.removeAttribute("form");
  input.toggleAttribute("webkitdirectory", options.directory === true);
  input.toggleAttribute("directory", options.directory === true);
  if (options.capture === true) input.setAttribute("capture", "");
  else if (options.capture === "user" || options.capture === "environment") input.setAttribute("capture", options.capture);
  else input.removeAttribute("capture");
}

/**
 * Creates the state and event behavior for one host-rendered file input.
 * Creation is inert: no picker, dropzone or form wiring exists until the host
 * binds the elements it rendered.
 */
export function createFileInput(options: FileInputOptions = {}): FileInputBinding {
  let uncontrolled = [...(options.defaultValue ?? [])];
  let dragging = false;
  let input: HTMLInputElement | undefined;
  let resetTimer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  const cleanups = new Set<() => void>();
  const dropzones = new Set<HTMLElement>();

  const disabled = (): boolean => inputDisabled(options);
  const controlled = (): readonly File[] | undefined => controlledInput(options.value);
  const currentFiles = (): readonly File[] => controlled() ?? uncontrolled;

  function syncInputFiles(): void {
    if (input === undefined) return;
    try {
      if (typeof DataTransfer === "undefined") return;
      const transfer = new DataTransfer();
      for (const file of currentFiles()) {
        transfer.items.add(file);
      }
      input.files = transfer.files;
    } catch {
      // Some engines expose a read-only FileList or no constructor. The input
      // is still the picker; visible state remains the behavior's list.
    }
  }

  function report(
    nextInput: readonly File[],
    reason: FileInputChangeReason,
    event: unknown,
    change: {
      added?: readonly File[];
      removed?: readonly File[];
      rejected?: readonly FileInputRejection[];
    } = {},
  ): boolean {
    const next = [...nextInput];
    let canceled = false;
    const details: FileInputChangeDetails = {
      reason,
      ...(event === undefined ? {} : { event }),
      added: [...(change.added ?? [])],
      removed: [...(change.removed ?? [])],
      rejected: [...(change.rejected ?? [])],
      get canceled() {
        return canceled;
      },
      cancel() {
        canceled = true;
      },
    };
    options.onChange?.(next, details);
    if (!canceled && controlled() === undefined && !sameFiles(uncontrolled, next)) {
      uncontrolled = next;
    }
    syncInputFiles();
    return !canceled;
  }

  function reject(rejected: readonly FileInputRejection[]): void {
    if (rejected.length > 0) {
      options.onReject?.(rejected);
    }
  }

  function setDragging(next: boolean): void {
    if (dragging === next) return;
    dragging = next;
    for (const dropzone of dropzones) {
      dropzone.setAttribute("data-state", next ? "dragover" : "idle");
    }
    options.onDraggingChange?.(next);
  }

  function add(inputFiles: readonly File[], reason: FileInputChangeReason = "imperative", event?: unknown): readonly File[] {
    if (disposed || disabled() || inputFiles.length === 0) return [];
    const files = [...currentFiles()];
    const multiple = many(options);
    const { accepted, rejected } = validateFiles(inputFiles, {
      accept: options.accept ?? "",
      multiple,
      maxFiles: options.maxFiles ?? 0,
      maxSize: options.maxSize ?? 0,
      minSize: options.minSize ?? 0,
      ...(options.validate === undefined ? {} : { validate: options.validate }),
      files,
    });
    if (accepted.length === 0) {
      reject(rejected);
      return [];
    }
    const joined = multiple ? accepted.filter((file) => !files.includes(file)) : accepted;
    const next = multiple ? [...files, ...joined] : [accepted[0] as File];
    const removed = multiple ? [] : files.filter((file) => !next.includes(file));
    report(next, reason, event, { added: joined, removed, rejected });
    reject(rejected);
    return joined;
  }

  function resetFiles(event?: unknown): void {
    const files = [...currentFiles()];
    const next = [...(options.defaultValue ?? [])];
    const added = next.filter((file) => !files.includes(file));
    const removed = files.filter((file) => !next.includes(file));
    report(next, "reset", event, { added, removed });
  }

  function open(): boolean {
    if (disposed || disabled() || input === undefined) return false;
    input.click();
    return true;
  }

  function bindInput(element: HTMLInputElement): () => void {
    input = element;
    writeInputAttributes(element, options);
    syncInputFiles();

    const onChange = (event: Event): void => {
      if (disabled()) return;
      add(filesFrom(element.files), "picker", event);
      // Choosing the same file again must still produce a change event.
      element.value = "";
      syncInputFiles();
    };
    const onReset = (event: Event): void => {
      if (resetTimer !== undefined) clearTimeout(resetTimer);
      resetTimer = setTimeout(() => {
        resetTimer = undefined;
        if (!disposed && !event.defaultPrevented) resetFiles();
      }, 0);
    };
    element.addEventListener("change", onChange);
    const form = element.form;
    form?.addEventListener("reset", onReset);

    const cleanup = (): void => {
      element.removeEventListener("change", onChange);
      form?.removeEventListener("reset", onReset);
      if (input === element) input = undefined;
      cleanups.delete(cleanup);
    };
    cleanups.add(cleanup);
    return cleanup;
  }

  function bindTrigger(element: HTMLElement): () => void {
    if (element instanceof HTMLButtonElement) {
      element.type = "button";
    }
    const onClick = (event: MouseEvent): void => {
      if (disabled()) {
        event.preventDefault();
        return;
      }
      event.preventDefault();
      open();
    };
    element.addEventListener("click", onClick);
    const cleanup = (): void => {
      element.removeEventListener("click", onClick);
      cleanups.delete(cleanup);
    };
    cleanups.add(cleanup);
    return cleanup;
  }

  function bindDropzone(element: HTMLElement): () => void {
    dropzones.add(element);
    element.setAttribute("data-state", dragging ? "dragover" : "idle");
    const dragOn = (event: DragEvent): void => {
      if (disabled()) return;
      event.preventDefault();
      setDragging(true);
    };
    const onDragLeave = (event: DragEvent): void => {
      if (disabled()) return;
      const next = event.relatedTarget;
      if (next instanceof Node && element.contains(next)) return;
      setDragging(false);
    };
    const onDrop = (event: DragEvent): void => {
      if (disabled()) return;
      event.preventDefault();
      setDragging(false);
      add(filesFrom(event.dataTransfer?.files), "drop", event);
    };
    const onPaste = (event: ClipboardEvent): void => {
      if (disabled()) return;
      const files = filesFrom(event.clipboardData?.files);
      if (files.length === 0) return;
      event.preventDefault();
      add(files, "paste", event);
    };
    element.addEventListener("dragenter", dragOn);
    element.addEventListener("dragover", dragOn);
    element.addEventListener("dragleave", onDragLeave);
    element.addEventListener("drop", onDrop);
    element.addEventListener("paste", onPaste);
    const cleanup = (): void => {
      element.removeEventListener("dragenter", dragOn);
      element.removeEventListener("dragover", dragOn);
      element.removeEventListener("dragleave", onDragLeave);
      element.removeEventListener("drop", onDrop);
      element.removeEventListener("paste", onPaste);
      dropzones.delete(element);
      cleanups.delete(cleanup);
    };
    cleanups.add(cleanup);
    return cleanup;
  }

  return {
    files() {
      return [...currentFiles()];
    },
    dragging() {
      return dragging;
    },
    add,
    remove(index, reason = "imperative", event) {
      if (disposed || disabled()) return false;
      const files = [...currentFiles()];
      const removed = files[index];
      if (removed === undefined) return false;
      return report(files.filter((_file, position) => position !== index), reason, event, { removed: [removed] });
    },
    clear(reason = "imperative", event) {
      if (disposed || disabled()) return false;
      const files = [...currentFiles()];
      if (files.length === 0) return false;
      return report([], reason, event, { removed: files });
    },
    reset: resetFiles,
    open,
    refresh() {
      if (input !== undefined) {
        writeInputAttributes(input, options);
        syncInputFiles();
      }
    },
    bindInput,
    bindTrigger,
    bindDropzone,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (resetTimer !== undefined) {
        clearTimeout(resetTimer);
        resetTimer = undefined;
      }
      for (const cleanup of [...cleanups]) cleanup();
    },
  };
}
