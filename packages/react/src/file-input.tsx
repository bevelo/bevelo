/**
 * @stable
 */
import { fileInput } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const FileInput = createReactComponent(fileInput);

/** Props for `FileInput`. */
export type FileInputProps = PropsOfComponent<typeof FileInput>;
