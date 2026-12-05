// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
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
} from "@bevelo/react/image-cropper";
import * as React from "react";
import { createRoot } from "react-dom/client";
import {
  describeCrop,
  imageCropperFixture,
  imageCropperOptions,
} from "../../../../../e2e/conformance/fixtures/image-cropper";
import "./styles.css";

const controller = createImageCropperController();

function Fixture() {
  const [action, setAction] = React.useState("");
  const [committed, setCommitted] = React.useState("");
  const { cancel, ...options } = imageCropperOptions();
  return (
    <div className="fixture">
      <button type="button">Before</button>
      <ImageCropper
        label={imageCropperFixture.label}
        src={imageCropperFixture.src}
        {...options}
        onChange={(crop, details) => {
          if (cancel) {
            return details.cancel();
          }
          setAction(`${describeCrop(crop)}:${details.reason}`);
        }}
        onCommit={(crop, details) => setCommitted(`${describeCrop(crop)}:${details.reason}`)}
        controller={controller}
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
        onClick={() => controller.setCrop({ x: 0, y: 0, width: 100, height: 100 })}
      >
        Use corner
      </button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
      <output aria-label="Committed">{committed}</output>
    </div>
  );
}

function mount(root: HTMLElement) {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>,
  );
}

export { Fixture, mount };
