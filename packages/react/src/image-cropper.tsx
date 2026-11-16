/**
 * @stable
 */
import { imageCropper } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const ImageCropper = createReactComponent(imageCropper);

/** Props for `ImageCropper`. */
export type ImageCropperProps = PropsOfComponent<typeof ImageCropper>;

