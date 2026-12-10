/**
 * Compatibility names over Bevelo's cropper.
 *
 * The change reason is the primitive's own union, so details written against
 * the cropper's callbacks name the reasons it actually reports.
 */
import { imageCropperPrimitive } from "@bevelo/core";
import type {
  ImageCropperBoxChangeDetails,
  ImageCropperBoxReason,
  PrimitiveImageCropperApi,
  PrimitiveImageCropperOptions,
  PrimitiveImageCropperState,
} from "@bevelo/core";
import type { Controller } from "../controller";

export type ImageRotation = 0 | 90 | 180 | 270;

export type ImageCropperMode = "box" | "frame";
export type ImageCropperShape = "rectangle" | "circle";
export type ImageCropperFlipDirection = "horizontal" | "vertical";
export type ImageCropperHandlePosition =
  | "n"
  | "e"
  | "s"
  | "w"
  | "ne"
  | "nw"
  | "se"
  | "sw";
export type ImageCropperCropChangeReason = ImageCropperBoxReason;

export type ImageCropperOptions = PrimitiveImageCropperOptions;
export type ImageCropperState = PrimitiveImageCropperState;
export type ImageCropperApi = PrimitiveImageCropperApi;
export type ImageCropperPrimitive = typeof imageCropperPrimitive;
export type ImageCropperController = Controller<PrimitiveImageCropperApi>;
export type ImageCropperChangeOptions = {
  readonly reason?: ImageCropperCropChangeReason | undefined;
  readonly event?: Event | undefined;
};
export type ImageCropperCropChangeDetails = ImageCropperBoxChangeDetails;
export type ImageCropperCropCommitDetails = Omit<
  ImageCropperBoxChangeDetails,
  "cancel" | "canceled"
>;
export type ImageCropperHandleProps = {
  readonly position: ImageCropperHandlePosition;
};
export type ImageCropperHandleState = PrimitiveImageCropperState;
export type ImageCropperFlipProps = {
  readonly direction?: ImageCropperFlipDirection | undefined;
};
