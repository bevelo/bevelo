// A file input: a hidden native input, a labelled picker button, a list of the
// files chosen so far and an optional drop zone.
//
// The native input is still what opens the OS picker and what carries the
// accept/multiple attributes a form needs, but it is never the thing a user
// sees. Validation happens once, in one function, so a file chosen through the
// picker and a file dropped on the zone go through exactly the same accept and
// maxSize rules and produce exactly the same rejections.
//
// Nothing here throws at the host: callbacks are called inside a try/catch, and
// a rejected file is reported through onReject with a reason code rather than an
// exception.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import type { Description } from "../render";

export const FILE_REJECTION_REASONS = ["type", "size"] as const;

/** Why a file was refused: it did not match accept, or it was too large. */
export type FileRejectionReason = (typeof FILE_REJECTION_REASONS)[number];

/** Whether a file matches an accept string (comma separated, as in HTML). */
export function acceptsFile(file: File, accept: string): boolean {
  const tokens = accept
    .split(",")
    .map((token) => token.trim().toLowerCase())
    .filter((token) => token !== "");
  if (tokens.length === 0) {
    return true;
  }
  const type = (file.type || "").toLowerCase();
  const name = file.name.toLowerCase();
  for (const token of tokens) {
    if (token.startsWith(".")) {
      if (name.endsWith(token)) {
        return true;
      }
      continue;
    }
    if (token.endsWith("/*")) {
      // "image/" so "image/png" and "image/svg+xml" both match.
      if (type.startsWith(token.slice(0, -1))) {
        return true;
      }
      continue;
    }
    if (type === token) {
      return true;
    }
  }
  return false;
}

/** Human-readable byte count: 1536 -> "1.5 KB", 2048 -> "2 KB". */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }
  const units = ["B", "KB", "MB", "GB", "TB"] as const;
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  if (unit === 0) {
    return `${Math.round(value)} B`;
  }
  const rounded = Math.round(value * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return `${text} ${units[unit]}`;
}

/** The reason a file is refused, or undefined when it is accepted. */
export function rejectionFor(
  file: File,
  options: { accept: string; maxSize: number },
): FileRejectionReason | undefined {
  if (!acceptsFile(file, options.accept)) {
    return "type";
  }
  if (options.maxSize > 0 && file.size > options.maxSize) {
    return "size";
  }
  return undefined;
}

export type FileInputStates = "idle" | "dragover";

export interface FileInputEvents {
  enter: undefined;
  leave: undefined;
  drop: undefined;
}

export interface FileInputContext {
  /** Empty: the state name is the whole drag fact. */
  readonly dragging: boolean;
}

/** Reads a FileList (or any array-like) without assuming it is one. */
function filesFrom(list: FileList | null | undefined): File[] {
  if (!list) {
    return [];
  }
  const files: File[] = [];
  for (let index = 0; index < list.length; index += 1) {
    const file = list[index];
    if (file) {
      files.push(file);
    }
  }
  return files;
}

export const fileInput = defineComponent({
  name: "file-input",
  props: {
    /** HTML accept syntax: extensions, exact MIME types, or type wildcards. */
    accept: prop.text(""),
    multiple: prop.boolean(false),
    disabled: prop.boolean(false),
    /** Accessible name of the whole control. */
    label: prop.text("File upload"),
    /** Largest accepted file in bytes; 0 means no limit. */
    maxSize: prop.number(0),
    /** Renders a drop zone and handles drag and drop. */
    dropzone: prop.boolean(false),
    onChange: prop.fn<(files: File[]) => void>().aliasedAs("onFilesChange"),
    onReject: prop.fn<(file: File, reason: FileRejectionReason) => void>(),
  },
  setup({ props, machine, signal }) {
    let control: HTMLInputElement | undefined;
    const chosen = signal<File[]>([]);

    const m = machine<FileInputStates, FileInputContext, FileInputEvents>({
      initial: "idle",
      create: () => ({ dragging: false }),
      states: {
        idle: {
          on: {
            enter: {
              guard: () => !props.peek().disabled,
              to: "dragover",
              assign: () => ({ dragging: true }),
            },
          },
        },
        dragover: {
          on: {
            enter: { to: "dragover" },
            leave: { to: "idle", assign: () => ({ dragging: false }) },
            drop: { to: "idle", assign: () => ({ dragging: false }) },
          },
        },
      },
    });

    const report = (next: File[]): void => {
      chosen.set(next);
      try {
        props.peek().onChange?.([...next]);
      } catch {
        // A host callback must never leave the input inconsistent.
      }
    };

    /** Validates and adds files. Never throws. */
    const processFiles = (files: readonly File[]): void => {
      const p = props.peek();
      if (p.disabled) {
        return;
      }
      const accepted: File[] = [];
      for (const file of files) {
        const reason = rejectionFor(file, { accept: p.accept, maxSize: p.maxSize });
        if (reason === undefined) {
          accepted.push(file);
        } else {
          try {
            p.onReject?.(file, reason);
          } catch {
            // Same rule as onChange.
          }
        }
      }
      if (accepted.length === 0) {
        return;
      }
      const next = p.multiple ? [...chosen.peek(), ...accepted] : [accepted[0] as File];
      report(next);
    };

    const removeAt = (index: number): void => {
      if (props.peek().disabled) {
        return;
      }
      const next = chosen.peek().filter((_file, position) => position !== index);
      report(next);
    };

    const openPicker = (): void => {
      if (props.peek().disabled) {
        return;
      }
      control?.click();
    };

    return {
      api: {
        files(): File[] {
          return [...chosen.peek()];
        },
        clear() {
          if (props.peek().disabled) {
            return;
          }
          report([]);
        },
        open: openPicker,
      },
      mount(element) {
        control = element.querySelector("input") ?? undefined;
        return () => {
          control = undefined;
        };
      },
      view() {
        const p = props();
        const files = chosen();
        const dragging = m.state() === "dragover";
        const editable = !p.disabled;

        const hiddenInput: Description = {
          tag: "input",
          key: "input",
          attrs: {
            type: "file",
            "data-slot": "file-input-input",
            "data-part": "input-input",
            hidden: true,
            "aria-hidden": "true",
            tabindex: "-1",
            accept: p.accept || undefined,
            multiple: p.multiple ? true : undefined,
            disabled: p.disabled ? true : undefined,
          },
          on: {
            change: (event) => {
              if (!(event.target instanceof HTMLInputElement) || p.disabled) {
                return;
              }
              try {
                processFiles(filesFrom(event.target.files));
              } catch {
                // A malformed FileList is not worth throwing at the host.
              }
              // Reset so choosing the same file again still fires a change.
              event.target.value = "";
            },
          },
        };

        const picker: Description = {
          tag: "button",
          key: "button",
          attrs: {
            type: "button",
            "aria-label": p.multiple ? "Choose files" : "Choose file",
            disabled: p.disabled ? true : undefined,
            "aria-disabled": p.disabled ? "true" : undefined,
            "data-action": "choose",
            "data-slot": "file-input-trigger",
            "data-part": "input-trigger",
          },
          on: {
            click: (event) => {
              event.preventDefault();
              openPicker();
            },
          },
          children: [p.multiple ? "Choose files" : "Choose file"],
        };

        const dropzone: Description | null = !p.dropzone
          ? null
          : {
              tag: "div",
              key: "dropzone",
              attrs: {
                "data-dropzone": "",
                "data-slot": "file-input-dropzone",
                "data-part": "input-dropzone",
                "data-state": dragging ? "dragover" : "idle",
                "aria-hidden": "true",
              },
              on: {
                dragenter: (event) => {
                  if (!editable) {
                    return;
                  }
                  event.preventDefault();
                  m.send("enter", undefined);
                },
                dragover: (event) => {
                  if (!editable) {
                    return;
                  }
                  // Without preventDefault the browser navigates to the file.
                  event.preventDefault();
                  m.send("enter", undefined);
                },
                dragleave: () => {
                  if (!editable) {
                    return;
                  }
                  m.send("leave", undefined);
                },
                drop: (event) => {
                  if (!editable) {
                    return;
                  }
                  event.preventDefault();
                  m.send("drop", undefined);
                  const transfer = (event as DragEvent).dataTransfer;
                  try {
                    processFiles(filesFrom(transfer?.files));
                  } catch {
                    // Ignore a malformed transfer.
                  }
                },
              },
              children: ["Drop files here"],
            };

        const list: Description | null =
          files.length === 0
            ? null
            : {
                tag: "ul",
                key: "list",
                attrs: {
                  "aria-label": "Selected files",
                  "data-file-list": "",
                  "data-slot": "file-input-list",
                  "data-part": "input-list",
                },
                children: files.map((file, index) => ({
                  tag: "li",
                  key: `file:${index}:${file.name}`,
                  attrs: { "data-file": "", "data-slot": "file-input-item",
 "data-part": "input-item", "data-file-index": index },
                  children: [
                    { tag: "span", attrs: { "data-file-name": "" }, children: [file.name] },
                    {
                      tag: "span",
                      attrs: { "data-file-size": "" },
                      children: [formatFileSize(file.size)],
                    },
                    {
                      tag: "button",
                      attrs: {
                        type: "button",
                        "aria-label": `Remove ${file.name}`,
                        disabled: p.disabled ? true : undefined,
                        "data-action": "remove",
                        "data-slot": "file-input-item-remove",
                        "data-part": "input-item-remove",
                      },
                      on: {
                        click: (event) => {
                          event.preventDefault();
                          removeAt(index);
                        },
                      },
                      children: ["Remove"],
                    },
                  ],
                })),
              };

        return {
          tag: "div",
          attrs: {
            role: "group",
            "data-slot": "file-input",
            "data-part": "input",
            "aria-label": p.label || undefined,
            "data-state": files.length === 0 ? "empty" : "filled",
            "data-disabled": p.disabled ? "" : undefined,
            "data-dropzone": p.dropzone ? "" : undefined,
            "data-dragover": dragging ? "" : undefined,
            "data-file-count": files.length,
            "data-multiple": p.multiple ? "" : undefined,
          },
          children: [hiddenInput, picker, dropzone, list],
        };
      },
    };
  },
});
