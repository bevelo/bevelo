// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  createImageCropperController,
  ImageCropper,
  ImageCropperFlip,
  ImageCropperGrid,
  ImageCropperHandle,
  ImageCropperImage,
  ImageCropperRotate,
  ImageCropperSelection,
  ImageCropperViewport,
  ImageCropperZoom,
} from "@bevelo/react/image-cropper"
import * as React from "react"
import { createRoot } from "react-dom/client"
import { imageCropperOptions } from "../../../tests/fixtures/page"
import {
  describeCrop,
  imageCropperFixture,
} from "../../../tests/fixtures/image-cropper"

const controller = createImageCropperController()

function Fixture() {
  const [action, setAction] = React.useState("")
  const [committed, setCommitted] = React.useState("")
  const { cancel, ...options } = imageCropperOptions()
  return (
    <div className="fixture">
      <button type="button">Before</button>
      <ImageCropper
        aria-label={imageCropperFixture.label}
        src={imageCropperFixture.src}
        controller={controller}
        {...options}
        onChange={(crop, details) => {
          if (cancel && details.reason !== "image-load") {
            return details.cancel()
          }
          setAction(`${describeCrop(crop)}:${details.reason}`)
        }}
        onCommit={(crop, details) =>
          setCommitted(`${describeCrop(crop)}:${details.reason}`)
        }
      >
        <ImageCropperViewport>
          <ImageCropperImage alt={imageCropperFixture.alt} />
          <ImageCropperSelection>
            <ImageCropperGrid />
          </ImageCropperSelection>
          {imageCropperFixture.handles.map((position) => (
            <ImageCropperHandle key={position} position={position} />
          ))}
        </ImageCropperViewport>
        <ImageCropperZoom />
        <ImageCropperRotate>Rotate</ImageCropperRotate>
        <ImageCropperFlip>Flip</ImageCropperFlip>
      </ImageCropper>
      <button type="button">After</button>
      <button
        type="button"
        onClick={() =>
          controller.setCrop({ x: 0, y: 0, width: 100, height: 100 })
        }
      >
        Use corner
      </button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
      <output aria-label="Committed">{committed}</output>
    </div>
  )
}

function mount(root: HTMLElement) {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>
  )
}

export { Fixture, mount }

// The playground harness metadata for this ported fixture.
export const example = {
  component: "sdk-image-cropper",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: image-cropper",
  source: "source-kit:apps/playground/src/fixtures/image-cropper/react.tsx",
};
