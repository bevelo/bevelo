import { useEffect, useRef, useState } from "react";
import { ImageCropper } from "@ui-kit/react";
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

function cropText(change: { zoom: number; crop: { width: number; height: number } }): string {
  return `zoom ${change.zoom.toFixed(2)}, crop ${Math.round(change.crop.width)}×${Math.round(change.crop.height)}`;
}

export const doc: ComponentDoc = {
  name: "image-cropper",
  title: "Image cropper",
  description:
    "A viewport with a pannable, zoomable image underneath and a crop rectangle that reports where the crop lands. The maths (zoom and offset to crop rectangle, plus the clamp that keeps the image covering the viewport) is separate from the gesture machine, so the same rules apply to a drag, a wheel, a key press and the api.",
  keyboard: [
    { keys: "ArrowUp", does: "Zooms in by one step (0.25) while the crop area has focus." },
    { keys: "ArrowRight", does: "Zooms in by one step, same as ArrowUp." },
    { keys: "ArrowDown", does: "Zooms out by one step." },
    { keys: "ArrowLeft", does: "Zooms out by one step, same as ArrowDown." },
    { keys: "Shift+ArrowUp", does: "Zooms in by four steps (1.0) — Shift widens any of the zoom arrows." },
    { keys: "Home", does: "Jumps to minZoom." },
    { keys: "End", does: "Jumps to maxZoom." },
  ],
  notes: [
    "The crop area is the slider: it is the tab stop (role=slider, aria-roledescription=crop area, aria-valuenow is the zoom), so arrows work once focus is inside the viewport. Tab then reaches Zoom out, the zoom range input and Zoom in, which are native controls with their own keys.",
    "Drag pans, wheel zooms (the wheel is claimed, so the page does not scroll over the viewport), and the buttons and range do the same. Every path is clamped by the same function.",
    "Panning is clamped so the image always covers the viewport: at zoom 1 there is nowhere to go, and at zoom Z the offsets can move by viewport × (Z - 1) / 2 on each axis.",
    "The crop rectangle is the whole viewport unless aspect (width / height) is set, in which case it is the largest centred rectangle of that ratio. It is a measurement, so it is computed after render and the first onCropChange can report a zero-size crop before layout has happened.",
    "onCropChange also fires once as the instance is created — inside the React render that creates it, before the host has mounted. A host that stores the report in state has to ignore that first call (the examples guard it with a ref); React warns about updating a component while rendering if it does not.",
    "zoom, offsetX and offsetY are each optional and independently controlled: pass zoom alone and the pan stays internal. A controlled zoom change re-clamps the offsets so the image cannot be left off its own edge.",
    "disabled stops pointer, wheel, buttons and keys, removes the crop area from the tab order and announces the state on that slider.",
    "The image is the role=img, named by label (\"Image crop\" when empty), with an empty alt; the viewport around it is a plain box, because a role whose children are presentational cannot contain the crop slider. The crop slider is a sibling of the image and is named \"<label> area\".",
  ],
  examples: [
    {
      id: "image-cropper-basic",
      title: "Square crop",
      description:
        "aspect={1} makes the crop the largest centred square, whatever the viewport shape. Drag to pan, use the wheel or the controls to zoom, and the host's log shows what each change reports.",
      render() {
        const [zoom, setZoom] = useState(1);
        const [offsetX, setOffsetX] = useState(0);
        const [offsetY, setOffsetY] = useState(0);
        const [log, setLog] = useState("no change yet");
        // The first report happens while the cropper is being created, before
        // React has committed this component; storing it in state there would be
        // a state update during render.
        const ready = useRef(false);
        useEffect(() => {
          ready.current = true;
        }, []);
        return (
          <div className="stack">
            <div className="row">
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setOffsetX(0);
                  setOffsetY(0);
                }}
              >
                Reset the crop
              </button>
            </div>
            <ImageCropper
              src={photo}
              aspect={1}
              zoom={zoom}
              offsetX={offsetX}
              offsetY={offsetY}
              label="Portrait crop"
              onCropChange={(change) => {
                if (ready.current) {
                  setZoom(change.zoom);
                  setOffsetX(change.offsetX);
                  setOffsetY(change.offsetY);
                  setLog(cropText(change));
                }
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
      title: "External zoom controls",
      description:
        "The host owns the zoom: its own buttons set the prop and every change the component reports is written back, so the component's controls keep working too. The pan is left uncontrolled.",
      render() {
        const [zoom, setZoom] = useState(1);
        const ready = useRef(false);
        useEffect(() => {
          ready.current = true;
        }, []);
        return (
          <div className="stack">
            <div className="row">
              <button type="button" onClick={() => setZoom(1)}>
                1x
              </button>
              <button type="button" onClick={() => setZoom(1.5)}>
                1.5x
              </button>
              <button type="button" onClick={() => setZoom(2)}>
                2x
              </button>
            </div>
            <ImageCropper
              src={photo}
              zoom={zoom}
              label="Controlled zoom"
              onCropChange={(change) => {
                if (ready.current) {
                  setZoom(change.zoom);
                }
              }}
            />
            <p className="muted" data-log>
              {`zoom prop ${zoom.toFixed(2)}`}
            </p>
          </div>
        );
      },
    },
    {
      id: "image-cropper-aspect",
      title: "Wide crop with a zoom range",
      description:
        "aspect={16 / 9} and a 1x–2x range: the crop box is the widest band of that ratio that fits, and Home and End jump to the ends of the range instead of the defaults.",
      render() {
        const [log, setLog] = useState("no change yet");
        const ready = useRef(false);
        useEffect(() => {
          ready.current = true;
        }, []);
        return (
          <div className="stack">
            <ImageCropper
              src={photo}
              aspect={16 / 9}
              minZoom={1}
              maxZoom={2}
              label="Banner crop"
              onCropChange={(change) => {
                if (ready.current) {
                  setLog(cropText(change));
                }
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
        "The same cropper with disabled: the controls are disabled, the crop area leaves the tab order, and drags and the wheel are ignored.",
      render() {
        return <ImageCropper src={photo} aspect={1} disabled label="Locked crop" />;
      },
    },
  ],
};
