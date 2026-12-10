// Compatibility type names for this entry.

import { fileInputPrimitive } from "@bevelo/core";
import type {
  PrimitiveFileInputApi,
  PrimitiveFileInputChangeReason,
  PrimitiveFileInputDetails,
  PrimitiveFileInputOptions,
  PrimitiveFileInputState,
} from "@bevelo/core";
import type { FileLike, FileRejection, FileRejectionReason, FileRules } from "@bevelo/core";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";
import type {
  FileInputApi,
  FileInputDropzone,
  FileInputItem,
  FileInputPartState,
  FileInputTrigger,
} from "../file-input";

export interface FileInputChange {
  readonly reason: FileInputValueChangeReason;
  readonly added: File[];
  readonly removed: File[];
  readonly rejected: FileRejection[];
}

export type FileInputChangeOptions = {
  readonly reason?: FileInputValueChangeReason | undefined;
  readonly event?: Event | undefined;
};
export type FileInputController = Controller<FileInputApi>;
export type FileInputDropzoneProps = ComponentProps<typeof FileInputDropzone>;
export type FileInputDropzoneState = FileInputPartState;
export type FileInputDropzoneTarget = "element" | "document";
export type FileInputItemProps = ComponentProps<typeof FileInputItem>;
export type FileInputItemRemoveState = FileInputPartState;
export type FileInputItemState = FileInputPartState;
export type FileInputOptions = PrimitiveFileInputOptions;
export type FileInputPasteTarget =
  | "document"
  | string
  | Element
  | null
  | (() => Element | null | undefined);
export type FileInputPrimitive = typeof fileInputPrimitive;
export type FileInputState = PrimitiveFileInputState;
export type FileInputTriggerProps = ComponentProps<typeof FileInputTrigger>;
export type FileInputValueChangeDetails = PrimitiveFileInputDetails;
export type FileInputValueChangeReason = PrimitiveFileInputChangeReason;

export type { FileLike, FileRejection, FileRejectionReason, FileRules, PrimitiveFileInputApi };
