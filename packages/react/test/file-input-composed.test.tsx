import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { FileInput, FileInputDropzone, FileInputList, FileInputTrigger } from "../src/file-input";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: ReturnType<typeof createRoot> | undefined;

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.innerHTML = "";
});

describe("composed FileInput", () => {
  it("renders the dropzone and trigger it is given without a dropzone prop", () => {
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <FileInput multiple>
          <FileInputDropzone>
            <p>Drag and drop files here</p>
            <FileInputTrigger>Browse Files</FileInputTrigger>
          </FileInputDropzone>
          <FileInputList aria-label="Files" />
        </FileInput>,
      );
    });
    const zone = host.querySelector('[data-slot="file-input-dropzone"]');
    expect(zone?.textContent).toContain("Drag and drop files here");
    expect(zone?.querySelector("button")?.textContent).toBe("Browse Files");
  });
});
