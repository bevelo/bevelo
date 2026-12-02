import { useState } from "react";
import { FileInput, createFileInputController } from "@bevelo/react";
import { formatFileSize } from "@bevelo/core";
import type { FileRejection } from "@bevelo/core/primitives/file-input";
import type { ComponentDoc } from "../types";

function describe(files: readonly File[]): string {
  if (files.length === 0) {
    return "no files chosen";
  }
  return files.map((file) => `${file.name} (${formatFileSize(file.size)})`).join(", ");
}

function rejectedText(rejected: readonly FileRejection[]): string {
  return rejected
    .map(({ file, reasons }) => `${file.name} refused: ${reasons.join(", ")}`)
    .join("; ");
}

export const doc: ComponentDoc = {
  name: "file-input",
  title: "File input",
  description:
    "A hidden native file input behind a labelled picker button, plus the list of files chosen so far and an optional drop zone. The native input still carries accept and multiple for a form, but validation happens once for both paths, so a dropped file and a picked file are refused for exactly the same reasons.",
  notes: [
    "The native input is hidden and aria-hidden, so the picker button is the control a user and a screen reader meet; the root is role=group named by label.",
    "Validation never throws: a refused file is reported through onReject as one batch, each file with every reason it failed, and onFilesChange only ever carries accepted files.",
    "accept uses HTML syntax — extensions (.png), exact types (image/png) or wildcards (image/*) — and maxSize/minSize are in bytes; 0 means no limit. maxFiles limits the list; 0 means no limit.",
    "The component owns the file list and its Remove buttons unless value is supplied: then every change is reported and the host's prop is the list. api.clear() clears it from outside, and api.files() reads it.",
    "The component implements no keyboard handling of its own: the picker, each Remove button and the drop zone's pointer gestures are separate, and the first two are native buttons.",
    "disabled refuses the picker, drops and removals, including any call from the api.",
  ],
  examples: [
    {
      id: "file-input-basic",
      title: "One file",
      description:
        "The picker opens the OS file dialog and the chosen name and size appear both in the component's own list and in the host's log.",
      render() {
        const [log, setLog] = useState("no files chosen");
        return (
          <div className="stack">
            <FileInput
              label="Attachment"
              onFilesChange={(files) => setLog(describe(files))}
              onReject={(rejected) => setLog(rejectedText(rejected))}
            />
            <p className="muted" data-log>
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "file-input-constraints",
      title: "Accepted types and a size limit",
      description:
        "accept and maxSize are one rule for both paths. Try a text file or a large image: the picker and the drop zone both refuse it through onReject instead of throwing.",
      render() {
        const [log, setLog] = useState("nothing chosen yet");
        return (
          <div className="stack">
            <FileInput
              label="Screenshot"
              accept=".png,.jpg,.jpeg,image/webp"
              maxSize={150000}
              onFilesChange={(files) => setLog(files.length === 0 ? "nothing chosen yet" : describe(files))}
              onReject={(rejected) =>
                setLog(
                  rejected
                    .map(
                      ({ file, reasons }) =>
                        `${file.name} refused (${formatFileSize(file.size)}): ${reasons.join(", ")}`,
                    )
                    .join("; "),
                )
              }
            />
            <p className="muted" data-log>
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "file-input-multiple-dropzone",
      title: "Several files with a drop zone",
      description:
        "multiple keeps every accepted file and shows a Remove button per row; dropzone adds the drag target and its data-state becomes dragover while a file is over it. A host button clears the selection through the api.",
      render() {
        const [input] = useState(createFileInputController);
        const [log, setLog] = useState("no files chosen");
        return (
          <div className="stack">
            <div className="row">
              <button
                type="button"
                onClick={() => {
                  input.clear();
                  setLog("cleared through the api");
                }}
              >
                Clear selection
              </button>
            </div>
            <FileInput
              controller={input}
              label="Evidence"
              multiple
              dropzone
              onFilesChange={(files) => setLog(describe(files))}
            />
            <p className="muted" data-log>
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "file-input-disabled",
      title: "Disabled",
      description:
        "The picker is disabled and a drop is ignored, but the component still renders as the same control — nothing about the layout changes.",
      render() {
        return (
          <FileInput
            label="Read-only receipt"
            disabled
            dropzone
            onFilesChange={() => {
              // Refused before this can run; kept here so the callback is a real one.
            }}
          />
        );
      },
    },
  ],
};
