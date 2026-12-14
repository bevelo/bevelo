// The last pointer press in a document, so a click can tell a screen reader's
// tap from a finger's. Both send the same `click` with `pointerType` "touch";
// only the `pointerdown` before it differs. A screen reader's press has no
// contact area and no pressure.
//
// The listener is attached once per document, from the module that reads the
// press. A key press clears the record, so a click from the keyboard is not
// taken for a tap.
//
// @stable

const trackedDocuments = /* @__PURE__ */ new WeakSet<Document>();
let lastPressVirtual = false;

/** Whether a pointer event is a screen reader's tap: a touch with no contact area and no pressure. */
export function isScreenReaderPress(event: {
  readonly pointerType?: unknown;
  readonly pressure?: unknown;
  readonly width?: unknown;
  readonly height?: unknown;
}): boolean {
  return (
    event.pointerType === "touch" &&
    event.pressure === 0 &&
    typeof event.width === "number" &&
    event.width <= 1 &&
    typeof event.height === "number" &&
    event.height <= 1
  );
}

/** Attaches the press record to a document, once. Does nothing in a document already tracked. */
export function trackPresses(doc: Document): void {
  if (trackedDocuments.has(doc)) return;
  trackedDocuments.add(doc);
  doc.addEventListener(
    "pointerdown",
    (event) => {
      lastPressVirtual = isScreenReaderPress(event);
    },
    { capture: true, passive: true },
  );
  doc.addEventListener(
    "keydown",
    () => {
      lastPressVirtual = false;
    },
    { capture: true, passive: true },
  );
}

/** Whether the most recent press in a tracked document was a screen reader's tap. */
export function lastPressWasScreenReader(): boolean {
  return lastPressVirtual;
}
