// The Solid port of components/file-input/react/page.tsx (file-input-page):
// the composition parts, placed by the host, with its own row markup.
import { createSignal, For } from "solid-js";
import { formatFileSize } from "@bevelo/core";
import {
  FileInputInputDropzonePart,
  FileInputInputInputPart,
  FileInputInputItemPart,
  FileInputInputItemRemovePart,
  FileInputInputListPart,
  FileInputInputTriggerPart,
  FileInputRootPart,
} from "@bevelo/solid";

/** A file input whose trigger, drop zone and rows are the host's own markup. */
export function Example() {
  const [files, setFiles] = createSignal<File[]>([]);
  return (
    <FileInputRootPart multiple dropzone label="Attachments" value={files()} onChange={setFiles}>
      <FileInputInputInputPart />
      <div data-slot="row">
        <p data-slot="hint">Drop files here.</p>
        <FileInputInputTriggerPart>Upload Files</FileInputInputTriggerPart>
      </div>
      <FileInputInputDropzonePart data-variant="overlay">
        <div data-slot="stack">
          <p>Drop to attach</p>
        </div>
      </FileInputInputDropzonePart>
      <FileInputInputListPart aria-label="Attachments">
        <For each={files()}>
          {(file, index) => (
            <FileInputInputItemPart index={index()}>
              <span>{file.name}</span>
              <span data-slot="hint">{formatFileSize(file.size)}</span>
              <FileInputInputItemRemovePart index={index()} aria-label={"Remove " + file.name}>
                ×
              </FileInputInputItemRemovePart>
            </FileInputInputItemPart>
          )}
        </For>
      </FileInputInputListPart>
    </FileInputRootPart>
  );
}
