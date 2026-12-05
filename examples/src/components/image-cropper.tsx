import { useState } from "react";
import { createImageCropperController, ImageCropper } from "@bevelo/react";
import type { ImageCrop } from "@bevelo/react";
import type { ComponentDoc } from "../types";

// A data-URI photograph so the examples run offline: a 4:3 scene with a horizon,
// a sun and a dark band, which makes panning and cropping visible.
const photo = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 360">' +
    '<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#2f6fb3"/><stop offset="1" stop-color="#f0b46a"/>' +
    "</linearGradient></defs>" +
    '<rect width="480" height="360" fill="url(#sky)"/>' +
    '<circle cx="330" cy="130" r="52" fill="#ffe7b0"/>' +
    '<rect y="250" width="480" height="110" fill="#1d2a33"/>' +
    '<rect x="40" y="210" width="120" height="60" fill="#22333d"/>' +
    '<rect x="200" y="190" width="70" height="80" fill="#2b3f4a"/>' +
    "</svg>",
)}`;

function cropText(crop: ImageCrop): string {
  return `${crop.width}×${crop.height} at ${crop.x}, ${crop.y}, turned ${crop.rotation}°`;
}

export const doc: ComponentDoc = {
  name: "image-cropper",
  title: "Image cropper",
  description:
    "A viewport with a crop rectangle over the image. The crop is one rectangle in the image's own pixels, so what the component reports is what a host passes to a cropping call: every drag, grip, key and control writes that rectangle, and the attributes are derived from it.",
  keyboard: [
    { keys: "ArrowRight", does: "Moves the crop one image pixel right while the crop window has focus." },
    { keys: "Shift+ArrowDown", does: "Moves the crop ten pixels down — Shift widens any of the arrows." },
    { keys: "ArrowRight", does: "On a grip, moves that grip's edges instead of the whole crop." },
    { keys: "+", does: "Zooms the crop in about its middle." },
    { keys: "-", does: "Zooms the crop out." },
    { keys: "R", does: "Turns the image a quarter clockwise, carrying the crop with it." },
    { keys: "Escape", does: "Abandons a drag and puts the crop back where it started." },
  ],
  notes: [
    "The crop window is the tab stop (role=slider named Crop, aria-valuetext reading \"240 by 240 pixels, at 80, 30\"), and each grip after it is a slider of its own named for the corner or edge it holds.",
    "A drag moves the crop, a grip resizes from its own corner or edge, the wheel zooms at the pointer, and the zoom slider sets the scale as a multiple of the widest crop at the ratio.",
    "In frame mode the window keeps its place and the image moves under it, which is the avatar shape: the grips are hidden, because the crop's size is the ratio's.",
    "onChange reports every step of a gesture and onCommit once it ends, both with details saying why (drag, step-key, wheel, rotate-press, ...). A host can refuse a change with details.cancel().",
    "The crop waits for the image: until it has loaded the root carries aria-busy, because what a rectangle of pixels means depends on how many there are.",
    "disabled stops pointers, keys and the controls, and takes the crop window and its grips out of the tab order.",
  ],
  examples: [
    {
      id: "image-cropper-basic",
      title: "Square crop",
      description:
        "aspect={1} keeps every gesture square, starting at four fifths of the largest square that fits. The log shows what each commit reports.",
      render() {
        const [log, setLog] = useState("no crop yet");
        return (
          <div className="stack">
            <ImageCropper
              src={photo}
              aspect={1}
              label="Portrait crop"
              onCommit={(crop) => {
                setLog(cropText(crop));
              }}
            />
            <p className="muted" data-log>
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "image-cropper-controls",
      title: "A controller sets the crop",
      description:
        "The host's own buttons write the rectangle through the component's api, which is the same path a gesture takes: the change is reported with the reason `imperative`.",
      render() {
        const [crop, setCrop] = useState<ImageCrop>();
        const [cropper] = useState(createImageCropperController);
        return (
          <div className="stack">
            <div className="row">
              <button
                type="button"
                onClick={() => {
                  cropper.setCrop({ x: 0, y: 0, width: 160, height: 160 });
                }}
              >
                Top left square
              </button>
              <button
                type="button"
                onClick={() => {
                  cropper.rotate("imperative");
                }}
              >
                Turn
              </button>
            </div>
            <ImageCropper
              src={photo}
              controller={cropper}
              defaultCrop={{ x: 40, y: 40, width: 200, height: 150 }}
              label="Framed crop"
              onCommit={setCrop}
            />
            <p className="muted" data-log>
              {crop === undefined ? "no crop yet" : cropText(crop)}
            </p>
          </div>
        );
      },
    },
    {
      id: "image-cropper-aspect",
      title: "Wide crop, zoomed no further than 2x",
      description:
        "aspect={16 / 9} with maxZoom={2}: the crop is the widest band of that ratio that fits, and the zoom slider stops at twice it.",
      render() {
        const [log, setLog] = useState("no crop yet");
        return (
          <div className="stack">
            <ImageCropper
              src={photo}
              aspect={16 / 9}
              maxZoom={2}
              label="Banner crop"
              onCommit={(crop) => {
                setLog(cropText(crop));
              }}
            />
            <p className="muted" data-log>
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "image-cropper-disabled",
      title: "Disabled",
      description:
        "The same cropper with disabled: the controls are disabled, the crop window and its grips leave the tab order, and drags and the wheel are ignored.",
      render() {
        return <ImageCropper src={photo} aspect={1} disabled label="Locked crop" />;
      },
    },
  ],
};
