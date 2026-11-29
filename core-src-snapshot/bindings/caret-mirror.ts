// The caret's viewport box, for the mention menu's anchor.
//
// A textarea has no caret element, so the only way to find where the caret is
// is to lay the same text out again in a hidden mirror and read the offset of a
// zero-width marker at the caret's position. It lives with the other DOM
// bindings so every adapter measures the caret the same way.
//
// jsdom has no layout, so every number is 0 there; the point is that the same
// code runs in a test and in a browser and cannot throw.
//
// @experimental — the shape may change in any minor release.

import { layerRoot } from "@ui-kit/dom";
import { createAnchoredPanel } from "./anchored-panel";

/** How far below the caret's line the panel starts, in pixels. */
export const CARET_OFFSET = 4;

const CARET_MARKER = "\u200b";

/** The field properties the mirror has to reproduce to lay text out the same
 * way. Layout-affecting ones only: a copy that reproduced paint would still
 * measure the same boxes. */
const MIRROR_STYLES = [
  "direction",
  "box-sizing",
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "font-style",
  "font-variant",
  "font-weight",
  "font-stretch",
  "font-size",
  "line-height",
  "font-family",
  "font-feature-settings",
  "text-align",
  "text-transform",
  "text-indent",
  "letter-spacing",
  "word-spacing",
  "tab-size",
  "word-break",
  "overflow-wrap",
] as const;

export type MentionFieldElement = HTMLInputElement | HTMLTextAreaElement;

/** The box of the caret at an offset, in viewport coordinates. */
export interface CaretBox {
  readonly x: number;
  readonly y: number;
  readonly height: number;
}

/**
 * Copies the field's text layout into a hidden element and measures where the
 * caret at the offset lands.
 */
export function mirrorCaret(
  field: MentionFieldElement,
  offset: number,
): { x: number; y: number; height: number } | null {
  const doc = field.ownerDocument;
  const view = doc.defaultView;
  const body = doc.body;
  if (view === null || body === null) {
    return null;
  }
  let style: CSSStyleDeclaration;
  try {
    style = view.getComputedStyle(field);
  } catch {
    return null;
  }
  const mirror = doc.createElement("div");
  const target = mirror.style;
  for (const property of MIRROR_STYLES) {
    const value = style.getPropertyValue(property);
    if (value !== "") {
      target.setProperty(property, value);
    }
  }
  target.setProperty("position", "absolute");
  target.setProperty("visibility", "hidden");
  target.setProperty("top", "0");
  target.setProperty("left", "-9999px");
  target.setProperty("overflow", "hidden");
  target.setProperty("box-sizing", "content-box");
  target.setProperty("border-style", "solid");
  target.setProperty("white-space", field.localName === "textarea" ? "pre-wrap" : "pre");
  const paddingLeft = Number.parseFloat(style.getPropertyValue("padding-left"));
  const paddingRight = Number.parseFloat(style.getPropertyValue("padding-right"));
  const width =
    field.clientWidth -
    (Number.isFinite(paddingLeft) ? paddingLeft : 0) -
    (Number.isFinite(paddingRight) ? paddingRight : 0);
  target.setProperty("width", Math.max(width, 0) + "px");
  const marker = doc.createElement("span");
  marker.textContent = CARET_MARKER;
  const value = field.value;
  mirror.append(value.slice(0, offset), marker, value.slice(offset));
  body.append(mirror);
  const measured = { x: marker.offsetLeft, y: marker.offsetTop, height: marker.offsetHeight };
  mirror.remove();
  return measured;
}

/** The caret's box in viewport coordinates, or null when the field cannot be
 * measured. */
export function caretBoxAt(field: MentionFieldElement, offset: number): CaretBox | null {
  if (!field.isConnected) {
    return null;
  }
  const point = mirrorCaret(field, offset);
  if (point === null) {
    return null;
  }
  const box = field.getBoundingClientRect();
  return {
    x: box.left + point.x - field.scrollLeft,
    y: box.top + point.y - field.scrollTop,
    height: point.height,
  };
}

/** The zero-size marker the panel is positioned against. It lives under the
 * layer root because it is an overlay coordinate, not a box in the page. */
export function createCaretAnchor(doc: Document): HTMLElement {
  const anchor = doc.createElement("span");
  anchor.setAttribute("data-mention-anchor", "");
  anchor.setAttribute("aria-hidden", "true");
  const style = anchor.style;
  style.position = "fixed";
  style.width = "0";
  style.height = "1px";
  style.left = "0";
  style.top = "0";
  style.pointerEvents = "none";
  return anchor;
}

/** Puts the anchor on the caret's box, or on the field's own box when the caret
 * cannot be measured (a detached field, or a document with no layout). */
export function placeCaretAnchor(anchor: HTMLElement, field: MentionFieldElement): void {
  const offset = field.selectionEnd ?? field.value.length;
  const box = caretBoxAt(field, offset);
  if (box === null) {
    const rect = field.getBoundingClientRect();
    anchor.style.left = rect.left + "px";
    anchor.style.top = rect.top + rect.height + "px";
    anchor.style.height = "1px";
    return;
  }
  anchor.style.left = box.x + "px";
  anchor.style.top = box.y + "px";
  anchor.style.height = Math.max(box.height, 1) + "px";
}

/** What a caret-anchored panel needs from its primitive. */
export interface CaretPanelApi {
  isOpen(): boolean;
  close(): void;
}

export interface CaretPanel {
  /** Applies one commit: the panel and the field as rendered now. */
  sync(panel: HTMLElement | null, field: MentionFieldElement | null): void;
  dispose(): void;
}

/**
 * A panel that floats under the text caret of a field, the mention menu's. While
 * open it keeps a zero-size marker on the caret, positions the panel against it,
 * follows scrolls and resizes (which move the caret's viewport box) and closes on
 * Escape or a press outside, except a press in the field, which is the caret's.
 */
export function createCaretPanel(api: CaretPanelApi): CaretPanel {
  let anchor: HTMLElement | undefined;
  let field: MentionFieldElement | null = null;
  let panel: HTMLElement | undefined;
  let stopFollowing: (() => void) | undefined;
  const anchored = createAnchoredPanel({
    isOpen: () => api.isOpen(),
    dismiss: (reason, event) => {
      if (!api.isOpen()) return false;
      const target = event.target;
      // Closing on a press in the field would close and re-open in one gesture.
      if (reason === "outside-press" && field !== null && target instanceof Node && field.contains(target)) return false;
      api.close();
      return true;
    },
  });

  const place = (): void => {
    if (panel === undefined || field === null || anchor === undefined) return;
    placeCaretAnchor(anchor, field);
    anchored.sync(panel, { anchor, placement: "bottom-start", offset: CARET_OFFSET });
  };

  const follow = (view: Window): void => {
    if (stopFollowing !== undefined) return;
    const onMove = (): void => {
      if (api.isOpen()) place();
    };
    view.addEventListener("scroll", onMove, true);
    view.addEventListener("resize", onMove);
    stopFollowing = () => {
      view.removeEventListener("scroll", onMove, true);
      view.removeEventListener("resize", onMove);
      stopFollowing = undefined;
    };
  };

  return {
    sync(nextPanel, nextField) {
      field = nextField;
      if (!api.isOpen() || nextPanel === null || nextField === null) {
        anchored.dispose();
        panel = undefined;
        return;
      }
      const document = nextField.ownerDocument;
      if (anchor === undefined) {
        anchor = createCaretAnchor(document);
        layerRoot(document).append(anchor);
      }
      if (panel !== nextPanel) {
        panel = nextPanel;
        // The engine writes a transform in viewport coordinates, so the panel is
        // an overlay: position fixed is what makes those coordinates mean what
        // the engine measured.
        nextPanel.style.position = "fixed";
        nextPanel.style.left = "0";
        nextPanel.style.top = "0";
      }
      if (document.defaultView !== null) follow(document.defaultView);
      place();
    },
    dispose() {
      anchored.dispose();
      stopFollowing?.();
      anchor?.remove();
      anchor = undefined;
      panel = undefined;
      field = null;
    },
  };
}
