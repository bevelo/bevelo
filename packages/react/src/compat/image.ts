/**
 * Compatibility names over Bevelo's image.
 */
export type ImageRotation = 0 | 90 | 180 | 270;

export interface ImageCrop {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rotation?: ImageRotation | undefined;
  readonly flipX?: boolean | undefined;
  readonly flipY?: boolean | undefined;
}

export interface CropImageOptions {
  readonly type?: string | undefined;
  readonly quality?: number | undefined;
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly shape?: "rectangle" | "circle" | undefined;
  readonly name?: string | undefined;
}

export type ImageSource =
  | Blob
  | string
  | HTMLImageElement
  | HTMLCanvasElement
  | ImageBitmap
  | OffscreenCanvas;
