import { useRef, useState } from "react";
import { FileInput } from "@ui-kit/react";
import { formatFileSize } from "@ui-kit/core";
import type { FileRejectionReason } from "@ui-kit/core";
import type { ComponentDoc } from "../types";

function describe(files: readonly File[]): string {
  if (files.length === 0) {
    return "no files chosen";
  }
  return files.map((file) => `${file.name} (${formatFileSize(file.size)})`).join(", ");
}

function reasonText(reason: FileRejectionReason): string {
  return reason === "type" ? "its type is not accepted" : "it is too large";
}

export const doc: ComponentDoc = {
  name: "file-input",
  title: "File input",
  description:
    "A hidden native file input behind a labelled picker button, plus the list of files chosen so far and an optional drop zone. The native input still carries accept and multiple for a form, but validation happens once for both paths, so a dropped file and a picked file are refused for exactly the same reasons.",
  notes: [
    "The native input is hidden and aria-hidden, so the picker button is the control a user and a screen reader meet; the root is role=group named by label.",
    "Validation never throws: a refused file is reported through onReject with reason \"type\" or \"size\", and onFilesChange only ever carries accepted files.",
    "accept uses HTML syntax — extensions (.png), exact types (image/png) or wildcards (image/*) — and maxSize is in bytes; 0 means no limit.",
    "The component owns the file list and its Remove buttons; api.clear() clears it from outside, and api.files() reads it. There is no controlled files prop.",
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
              onReject={(file, reason) => setLog(`${file.name} refused: ${reasonText(reason)}`)}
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
              onReject={(file, reason) => setLog(`${file.name} refused (${formatFileSize(file.size)}): ${reasonText(reason)}`)}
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
        const input = useRef<{ api: { clear(): void; files(): File[] } } | null>(null);
        const [log, setLog] = useState("no files chosen");
        return (
          <div className="stack">
            <div className="row">
              <button
                type="button"
                onClick={() => {
                  input.current?.api.clear();
                  setLog("cleared through the api");
                }}
              >
                Clear selection
              </button>
            </div>
            <FileInput
              ref={input}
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
