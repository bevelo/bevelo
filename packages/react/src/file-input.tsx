/**
 * @stable
 */
import { fileInput } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const FileInput = createReactComponent(fileInput);

/** Props for `FileInput`. */
export type FileInputProps = PropsOfComponent<typeof FileInput>;
export { FileInputRoot, FileInputInputInput, FileInputInputTrigger, FileInputInputDropzone, FileInputInputList, FileInputInputItem, FileInputInputItemRemove, FileInputInput } from "./file-input-parts";
export type { FileInputRootProps } from "./file-input-parts";
