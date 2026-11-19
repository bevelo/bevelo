import { useEffect, useState, type ChangeEvent, type JSX } from "react";
import { canvasTools, drawImage, drawRect, loadImageBitmap, orderAfter, renderToBitmap } from "@ui-kit/canvas";
import type {
  CanvasElement,
  CanvasImageCrop,
  CanvasImageFilter,
  CanvasImageMask,
  CanvasRenderer,
  ImageFit,
  MemoryDocument,
  ToolIntent,
} from "@ui-kit/canvas";
import type { Rect } from "@ui-kit/core";
import type { Experiment } from "../types";
import { BoardReadout, BoardStage, ToolBar } from "./support/board-chrome";
import { inset } from "./support/board-model";
import { downloadDataUrl } from "./support/download";
import { useBoardSession } from "./support/use-board-session";

// A picture on the board: the document holds a reference, and the host holds the decoded pixels.
//
// An element names its picture by `src`, and carries a status the host writes: pending while the load
// runs, ready once the bitmap is decoded, failed when it is not. The engine reads none of this. It paints
// through the renderer, which draws the bitmap when it is ready and a dashed placeholder otherwise, so the
// export and the screen take the same path. The host keeps one bitmap per source, shares it between
// elements with that source, and closes it once no element names it.
//
// A picture is placed where it is inserted, and fitted to a 240 long side once it is known. The picture
// tools are select and pan only: a picture board has no shapes to draw.
//
// Three more fields change what a picture shows, and none of them changes where it is. A crop keeps part
// of the source, a mask clips the picture to a shape, and a filter recolours it. Each is plain data on the
// element, and the renderer hands it to drawImage, which applies it to that picture alone. The buttons act
// on the selected picture, or the last one inserted when nothing is selected.

/** The long side a picture is fitted to once its size is known. */
const LONG_SIDE = 240;

/** Where an inserted picture lands: a fixed spot to the right of the opening one. */
const PLACE: Rect = { x: 400, y: 60, width: 240, height: 240 };

/** The corner radius of the rounded mask, in world units. */
const MASK_RADIUS = 48;

/** One step a toggle button can take: its word on the button, and the value the element stores for it. */
interface Preset<T> {
  readonly name: string;
  readonly value: T | null;
}

/** The crops a Crop button steps through: the whole picture, then its right half. */
const CROP_PRESETS: readonly Preset<CanvasImageCrop>[] = [
  { name: "off", value: null },
  { name: "right half", value: { x: 0.5, y: 0, width: 0.5, height: 1 } },
];

/** The masks a Mask button steps through: none, a circle or ellipse, then a rounded rectangle. */
const MASK_PRESETS: readonly Preset<CanvasImageMask>[] = [
  { name: "none", value: null },
  { name: "ellipse", value: { shape: "ellipse" } },
  { name: "rounded", value: { shape: "rounded-rect", radius: MASK_RADIUS } },
];

/** The filters a Filter button steps through. Each is one colour function from the picture's filter record. */
const FILTER_PRESETS: readonly Preset<CanvasImageFilter>[] = [
  { name: "none", value: null },
  { name: "grayscale", value: { grayscale: 1 } },
  { name: "sepia", value: { sepia: 1 } },
  { name: "invert", value: { invert: 1 } },
];

/** The index of the preset a stored value is. Presets are plain data, so equal data is the same preset. */
function presetIndex<T>(presets: readonly Preset<T>[], value: T | null | undefined): number {
  const wanted = JSON.stringify(value ?? null);
  const index = presets.findIndex((preset) => JSON.stringify(preset.value) === wanted);
  return index < 0 ? 0 : index;
}

/** The preset a button moves to from the stored value, wrapping at the end. */
function nextPreset<T>(presets: readonly Preset<T>[], value: T | null | undefined): Preset<T> {
  const next = presets[(presetIndex(presets, value) + 1) % presets.length];
  if (next === undefined) throw new Error("a preset cycle is never empty");
  return next;
}

/** The word a button shows for the stored value. */
function presetName<T>(presets: readonly Preset<T>[], value: T | null | undefined): string {
  return presets[presetIndex(presets, value)]?.name ?? "off";
}

/** A square SVG of one colour. Inline, so the board needs no network to open. */
function squareSvg(fill: string): string {
  return (
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="' + fill + '"/></svg>')
  );
}

export type ImageStatus = "pending" | "ready" | "failed";

/**
 * A picture element: the engine's three fields, the source key, the status the host writes, and the three
 * optional looks. An absent or null look is the picture as it is.
 */
export interface ImageElement extends CanvasElement {
  readonly src: string;
  readonly status: ImageStatus;
  /** The part of the source the picture shows, in 0–1 of its own size. */
  readonly crop?: CanvasImageCrop | null | undefined;
  /** The shape the picture is clipped to. Inside `bounds` by construction, so the engine's culling still holds. */
  readonly mask?: CanvasImageMask | null | undefined;
  /** The colour filter the picture is drawn through. */
  readonly filter?: CanvasImageFilter | null | undefined;
}

/** The host's picture store: decoded bitmaps by source, the loads in flight, and the fit the renderer uses. */
interface ImageStore {
  readonly cache: Map<string, ImageBitmap>;
  readonly pending: Set<string>;
  /** Bumped when the page unmounts, so a load that finishes after that is dropped rather than applied. */
  generation: number;
  /** The fit the renderer paints with. The button writes it, then repaints. */
  fit: ImageFit;
  /** The counter behind inserted ids. */
  serial: number;
}

function createStore(): ImageStore {
  return { cache: new Map(), pending: new Set(), generation: 0, fit: "stretch", serial: 0 };
}

/**
 * The renderer: the bitmap when it is ready, a placeholder when it is not.
 *
 * The placeholder is a dashed box at the element's bounds, red when the load failed. It is inset by half
 * its stroke so the outline sits inside the bounds the engine culls by.
 */
function imageRenderer(store: ImageStore): CanvasRenderer<ImageElement> {
  return {
    draw(ctx, element) {
      const bitmap = store.cache.get(element.src);
      if (bitmap !== undefined && element.status === "ready") {
        // The looks ride the style, so drawImage saves and restores them around this one picture: the next
        // element in the same rect starts from a clean context, whatever this one set.
        drawImage(ctx, bitmap, element.bounds, {
          fit: store.fit,
          crop: element.crop,
          mask: element.mask,
          filter: element.filter,
        });
        return;
      }
      const hue = element.status === "failed" ? 0 : 210;
      drawRect(ctx, inset(element.bounds, 0.5), {
        fill: "hsla(" + String(hue) + ", 20%, 30%, 0.5)",
        stroke: "rgba(255, 255, 255, 0.25)",
        strokeWidth: 1,
        dash: [4, 4],
      });
    },
  };
}

/** The box a picture takes once its size is known: the long side is LONG_SIDE, the short side keeps its ratio. */
function fitBox(origin: Rect, width: number, height: number): Rect {
  const scale = LONG_SIDE / Math.max(width, height);
  return { x: origin.x, y: origin.y, width: width * scale, height: height * scale };
}

/** The ids of every element that names this source. */
function idsWithSource(document: MemoryDocument<ImageElement>, src: string): string[] {
  return document.ids().filter((id) => document.get(id)?.src === src);
}

/**
 * Marks one picture ready, and fits it the first time.
 *
 * Two writes, both ordinary document changes: the status, then the bounds. An element that is already
 * ready keeps the box it was given, so a second element on the same source is left as it is.
 */
function markReady(document: MemoryDocument<ImageElement>, id: string, bitmap: ImageBitmap): void {
  const element = document.get(id);
  if (element === undefined || element.status === "ready") return;
  document.set(id, "status", "ready");
  document.set(id, "bounds", fitBox(element.bounds, bitmap.width, bitmap.height));
}

/**
 * Loads a source once. Every outcome writes the status of the elements that name it.
 *
 * The load does not depend on a session: it is the host's own work, started by the mount and by each
 * insert. A load that finishes after the page has unmounted (the generation has moved on) closes its
 * bitmap and writes nothing.
 */
function load(store: ImageStore, document: MemoryDocument<ImageElement>, src: string): void {
  if (store.cache.has(src) || store.pending.has(src)) return;
  store.pending.add(src);
  const generation = store.generation;
  void loadImageBitmap(src).then((bitmap) => {
    if (generation !== store.generation) {
      bitmap?.close();
      return;
    }
    store.pending.delete(src);
    const ids = idsWithSource(document, src);
    if (bitmap === undefined || bitmap.width <= 0 || bitmap.height <= 0) {
      bitmap?.close();
      for (const id of ids) document.set(id, "status", "failed");
      return;
    }
    if (ids.length === 0) {
      // Every element that named it was removed while it loaded: nothing needs the pixels.
      bitmap.close();
      return;
    }
    store.cache.set(src, bitmap);
    for (const id of ids) markReady(document, id, bitmap);
  });
}

/**
 * Closes the bitmaps no element names any more.
 *
 * Runs on every remove. The engine knows nothing of assets, so the host finds the unreferenced ones by
 * reading what the document still holds.
 */
function sweep(store: ImageStore, document: MemoryDocument<ImageElement>): void {
  const live = new Set<string>();
  for (const id of document.ids()) {
    const src = document.get(id)?.src;
    if (src !== undefined) live.add(src);
  }
  for (const [src, bitmap] of store.cache) {
    if (live.has(src)) continue;
    bitmap.close();
    store.cache.delete(src);
  }
}

/** Inserts a picture element at the fixed spot, then loads it, or marks it ready if its source is cached. */
function insertPicture(store: ImageStore, document: MemoryDocument<ImageElement>, src: string): string {
  store.serial += 1;
  const id = "pic-" + String(store.serial);
  const ids = document.ids();
  const last = ids[ids.length - 1];
  const order = orderAfter(last === undefined ? undefined : document.get(last)?.order);
  document.insert({ id, order, bounds: PLACE, src, status: "pending" });
  const bitmap = store.cache.get(src);
  if (bitmap !== undefined) markReady(document, id, bitmap);
  else load(store, document, src);
  return id;
}

/** The opening picture: a red square, drawn at load, so the board is not empty. */
function pictureOpening(): ImageElement[] {
  return [{ id: "img-1", order: "a", bounds: { x: 120, y: 60, width: 240, height: 240 }, src: squareSvg("#e11d2e"), status: "pending" }];
}

/** The shape policy: this board places pictures, so no tool ever asks for a shape. */
function noShapes(_intent: ToolIntent, id: string): ImageElement {
  throw new Error("canvas-image places pictures, not shapes: " + id);
}

/** Select and pan only: a picture board has no shapes for the other tools to make. */
const PICTURE_TOOLS = canvasTools<ImageElement>().filter((registration) =>
  registration.keys.some((key) => key === "v" || key === "h"),
);

export function ImageExperiment(): JSX.Element {
  // The store is made before the hook, because the renderer closes over it and the hook makes the renderer.
  const [store] = useState(createStore);
  const [fitMode, setFitMode] = useState<ImageFit>(store.fit);
  const [exported, setExported] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [picked, setPicked] = useState("img-1");

  const session = useBoardSession<ImageElement>({
    opening: pictureOpening,
    renderer: () => imageRenderer(store),
    shape: noShapes,
    tools: PICTURE_TOOLS,
    idPrefix: "pic",
    initialLog: "drag the picture, or insert one by URL or file",
    noContextLog: "no 2d context here: the board needs a browser",
    onChange: (change, document) => {
      if (change.kind === "remove") sweep(store, document);
    },
  });

  const { document } = session;

  // The opening picture, and any picture already in the document, start loading on mount. This does not
  // wait for a session: the load is the host's, and the document write it causes is the session's to paint.
  useEffect(() => {
    for (const id of document.ids()) {
      const src = document.get(id)?.src;
      if (src !== undefined && !store.cache.has(src)) load(store, document, src);
    }
    return () => {
      // Under StrictMode the mount runs twice: the close and the generation bump make the second run start clean.
      store.generation += 1;
      for (const bitmap of store.cache.values()) bitmap.close();
      store.cache.clear();
      store.pending.clear();
      // The bitmaps are gone, so an element that said "ready" is no longer painted: put it back to
      // "pending" before the next mount looks at it. Without this the next `load` decodes and caches
      // the bitmap but `markReady` returns early (the status is already ready), so no field is written,
      // no change reaches the engine, and the picture stays a placeholder until something else
      // repaints — the Fast Refresh case. The write is cheap and the status is the truth.
      for (const id of document.ids()) {
        if (document.get(id)?.status === "ready") document.set(id, "status", "pending");
      }
    };
  }, [store, document]);

  const insertUrl = (source: string): void => {
    const trimmed = source.trim();
    if (trimmed === "") {
      session.setLog("type an image URL first");
      return;
    }
    const id = insertPicture(store, document, trimmed);
    setPicked(id);
    session.setLog("inserted " + id);
  };

  const onFile = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    if (file === undefined) return;
    // A data URL: a local file needs no server and no object URL to revoke.
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") insertUrl(reader.result);
    };
    reader.readAsDataURL(file);
    event.target.value = "";
  };

  /** Switches the fit between stretch and contain, then repaints every picture with it. */
  const toggleFit = (): void => {
    store.fit = store.fit === "stretch" ? "contain" : "stretch";
    setFitMode(store.fit);
    session.invalidate();
    session.sync();
  };

  /** Renders the document to a PNG, and hands it to the browser as a download. Pictures are in it when they are decoded. */
  const exportPng = (): void => {
    try {
      const rendered = renderToBitmap({ document, renderer: session.renderer, padding: 16, background: "#141416" });
      setExported(rendered.dataUrl);
      downloadDataUrl(rendered.dataUrl, "canvas-image.png");
      session.setLog("exported " + String(rendered.width) + "×" + String(rendered.height) + " png");
    } catch (error) {
      session.setLog("export failed: " + (error instanceof Error ? error.message : String(error)));
    }
  };

  /** The picture the look buttons act on: the selected one, else the last one inserted. */
  const target = (): ImageElement | undefined => document.get(session.selectedIds[0] ?? picked);

  /** Writes one look on the target picture, one field, and says what it is now. The board's follower is not involved. */
  const writeLook = (field: "crop" | "mask" | "filter", look: { readonly name: string; readonly value: unknown }): void => {
    const element = target();
    if (element === undefined) {
      session.setLog("insert a picture first");
      return;
    }
    document.set(element.id, field, look.value);
    session.setLog(field + ": " + look.name + " for " + element.id);
  };

  const looked = target();
  const status = document.get(picked)?.status ?? "pending";

  return (
    <div data-example="canvas-image" className="board-root">
      <ToolBar session={session}>
        <div className="board-tools">
          <button type="button" className="board-tool" data-example="image-fit" onClick={toggleFit}>
            Fit: {fitMode}
          </button>
          <button
            type="button"
            className="board-tool"
            data-example="image-crop"
            title="Show the whole picture, or only its right half"
            disabled={looked === undefined}
            onClick={() => writeLook("crop", nextPreset(CROP_PRESETS, looked?.crop))}
          >
            Crop: {presetName(CROP_PRESETS, looked?.crop)}
          </button>
          <button
            type="button"
            className="board-tool"
            data-example="image-mask"
            title="Clip the picture to an ellipse, or a rounded rectangle"
            disabled={looked === undefined}
            onClick={() => writeLook("mask", nextPreset(MASK_PRESETS, looked?.mask))}
          >
            Mask: {presetName(MASK_PRESETS, looked?.mask)}
          </button>
          <button
            type="button"
            className="board-tool"
            data-example="image-filter"
            title="Recolour the picture: grayscale, sepia or invert"
            disabled={looked === undefined}
            onClick={() => writeLook("filter", nextPreset(FILTER_PRESETS, looked?.filter))}
          >
            Filter: {presetName(FILTER_PRESETS, looked?.filter)}
          </button>
          <button type="button" className="board-tool" onClick={exportPng}>
            Export PNG
          </button>
        </div>
      </ToolBar>

      <div className="image-source">
        <input
          data-example="image-url"
          type="url"
          value={url}
          placeholder="an image URL, or a data: URL"
          aria-label="Image URL"
          onChange={(event) => setUrl(event.target.value)}
        />
        <button type="button" className="board-tool" data-example="image-load" onClick={() => insertUrl(url)}>
          Load URL
        </button>
        <input
          data-example="image-file"
          type="file"
          accept="image/*"
          aria-label="A local image file"
          onChange={onFile}
        />
        <span>
          picture <output data-example="image-status">{status}</output>
        </span>
      </div>

      <BoardStage session={session} label="A picture board. Insert an image by URL or file, then drag it." />
      <BoardReadout session={session} />
      {exported !== null && (
        <img data-example="board-export" className="board-export" src={exported} alt="The board exported as a PNG bitmap" width={220} />
      )}
      <p className="board-hint">
        Insert a picture by URL or file · a remote image needs CORS headers, or it stays a placeholder · drag a
        picture with select · Fit switches stretch and contain · Crop, Mask and Filter change the selected picture ·
        Export PNG draws the decoded pictures in, looks included
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "canvas-image",
  group: "canvas",
  title: "Pictures on the board, decoded off the engine",
  blurb: "A picture is a reference the host decodes: a placeholder until it is ready, then the same bitmap on screen and in the export.",
  tryThis: [
    "Open the board: the red square loads with no click, and its placeholder turns into the picture.",
    "Paste an image URL and press Load URL: the picture lands to the right, and a failed URL shows failed.",
    "Drag the picture: its pixels move with its bounds, and the readout names the dirty rects.",
    "Press Fit to switch stretch and contain, then Export PNG: the export holds the decoded pictures.",
    "Select a picture and press Crop: only its right half shows. Press Mask: it is clipped to an ellipse.",
    "Press Filter: grayscale, then sepia, then invert. The looks are data on the picture, so Export PNG shows them too.",
  ],
  uses: ["drawImage", "loadImageBitmap", "renderToBitmap", "orderAfter", "createCanvasSession", "memoryDocument"],
  Component: ImageExperiment,
};
