/**
 * Compatibility names over Bevelo's resizable.
 */
import { resizablePrimitive } from "@bevelo/core";
import type {
  ChangeDetails,
  PrimitiveResizableApi,
  PrimitiveResizableOptions,
  PrimitiveResizableState,
  ResizableLayoutChangeReason,
  ResizableLayoutCommitDetails as BeveloResizableLayoutCommitDetails,
} from "@bevelo/core";
import type { Controller } from "../controller";

export type { ResizableLayoutChangeReason } from "@bevelo/core";
export type ResizableLayoutCommitDetails = BeveloResizableLayoutCommitDetails;

export type ResizableSize = number | `${number}%` | `${number}px` | `${number}rem`;
export type ResizableStorage = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
};
export type ResizableOptions = PrimitiveResizableOptions;
export type ResizableState = PrimitiveResizableState;
export type ResizableApi = PrimitiveResizableApi;
export type ResizablePrimitive = typeof resizablePrimitive;
export type ResizableController = Controller<PrimitiveResizableApi>;
export type ResizablePanelProps = {
  readonly id?: string | undefined;
  readonly defaultSize?: ResizableSize | undefined;
  readonly minSize?: ResizableSize | undefined;
  readonly maxSize?: ResizableSize | undefined;
  readonly collapsible?: boolean | undefined;
  readonly collapsedSize?: ResizableSize | undefined;
};
export type ResizableHandleProps = { readonly disabled?: boolean | undefined };
export type ResizableLayoutChangeDetails = ChangeDetails<ResizableLayoutChangeReason>;
export type ResizableChangeOptions = {
  readonly reason?: ResizableLayoutChangeReason | undefined;
  readonly event?: Event | undefined;
};
