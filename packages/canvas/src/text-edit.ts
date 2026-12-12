// The text editor: a host textarea laid over one element, and the way its text returns to the document.
//
// The textarea is the editing surface. While an edit is open the canvas paints nothing of that element,
// and the textarea shows its text in the same place, at the same size, with the same font. Nothing is
// written to the document until the edit ends, so typing costs no document writes.
//
// Host wiring, using hooks the kit already has (no separate marking mechanism is needed):
//
// - The host's renderer `draw` returns at its first line when `editor.editing() === element.id`, so the
//   element is not painted twice. The selection outline is still painted by the composer.
// - The host calls `editor.reposition(camera)` from the same place it applies the camera.
// - The host's export calls `editor.commit()` before `renderToBitmap`, so the bitmap has the latest text.
// - The host's `onEnd(id)` calls `engine.invalidate()`, so the element that stopped being edited is
//   repainted from the document.
// - Unmount calls `editor.destroy()` before `session.destroy()`.
//
// The editor reads `document` and `window` only inside function bodies, so importing this module in a
// Node process with no DOM is safe. The host owns the textarea; the editor never creates or removes it.
//
// @experimental — may change in any minor release.

import { TEXT_FONT_FAMILY, TEXT_FONT_SIZE, TEXT_LINE_HEIGHT } from "./draw";
import { TEXT_BOX } from "./tools/text";
import type { Camera, CanvasEditableDocument, CanvasElement } from "./types";

/** What {@link createTextEditor} takes. */
export interface CanvasTextEditorOptions<T extends CanvasElement> {
  /** The document an edit reads and writes. The editor never keeps a copy of an element. */
  readonly document: CanvasEditableDocument<T>;
  /** The host's textarea, already inside a `position: relative` container with the canvas's origin. */
  readonly textarea: HTMLTextAreaElement;
  /** The authored field the text is written to. Defaults to `"text"`. */
  readonly textField?: string;
  /** The smallest height a committed box may take, in world units. Defaults to the text tool's box height. */
  readonly minHeight?: number;
  /** The colours the textarea takes for an element. Without it the textarea keeps its own colours. */
  readonly styleOf?: (element: T) => { readonly colour: string; readonly background: string | null };
  /**
   * Called once each time an edit ends by commit, cancel, or the element's removal. Not called by
   * `destroy`, which is the host tearing the editor down rather than the user finishing an edit.
   */
  readonly onEnd: (id: string) => void;
}

/** The editor a host creates once and hands to the session. */
export interface CanvasTextEditor {
  /**
   * Opens the editor on an element.
   *
   * Returns false, touching nothing, when the id does not resolve or the camera's scale is not a
   * finite positive number. An edit already open is committed first, with the camera it was given.
   */
  begin(id: string, camera: Camera): boolean;
  /** Places the textarea again for the camera it is given. A no-op while no edit is open. */
  reposition(camera: Camera): void;
  /** Writes the text back and ends the edit. A no-op while no edit is open. */
  commit(): void;
  /** Ends the edit without writing text. An element left with no text is removed. A no-op while idle. */
  cancel(): void;
  /** The id of the element being edited, or `undefined` when no edit is open. */
  editing(): string | undefined;
  /**
   * Commits any open edit without calling `onEnd`, hides the textarea, and removes the listeners and
   * the document subscription. The editor cannot be opened again after this.
   */
  destroy(): void;
}

/** The smallest committed height in world units when the host gives none: the text tool's box height. */
const DEFAULT_MIN_HEIGHT = TEXT_BOX.height;

/** The keyCode an input method reports for a key it handles itself (Safari, and older browsers). */
const IME_KEY_CODE = 229;

/** A camera scale the editor can place with: finite and positive. */
function usableScale(scale: number): boolean {
  return Number.isFinite(scale) && scale > 0;
}

/**
 * Runs a callback on the next frame, and returns the function that cancels it.
 *
 * Focus waits for a frame because a textarea focused in the same event that created it loses the focus
 * to the pointer release that follows. Without `requestAnimationFrame` a timer does the same job.
 */
function nextFrame(callback: () => void): () => void {
  if (typeof requestAnimationFrame === "function") {
    const id = requestAnimationFrame(callback);
    return () => cancelAnimationFrame(id);
  }
  const id = setTimeout(callback, 0);
  return () => clearTimeout(id);
}

/** What ends an edit, and so decides what is written before the textarea is hidden. */
type EndAction = "commit" | "cancel" | "lost" | "destroy";

/**
 * Creates a text editor over a document and a host textarea.
 *
 * The textarea is styled once here, and styled per element on each placement. Its listeners are the
 * editor's for as long as the editor lives, and `destroy` removes them.
 */
export function createTextEditor<T extends CanvasElement>(options: CanvasTextEditorOptions<T>): CanvasTextEditor {
  const { document, textarea, onEnd } = options;
  const field = options.textField ?? "text";
  const minHeight = options.minHeight ?? DEFAULT_MIN_HEIGHT;

  // Fixed styles: a textarea that matches the painted text and has no chrome of its own.
  textarea.style.position = "absolute";
  textarea.style.display = "none";
  textarea.style.padding = "0";
  textarea.style.border = "0";
  textarea.style.margin = "0";
  textarea.style.boxSizing = "border-box";
  textarea.style.whiteSpace = "pre-wrap";
  textarea.style.overflow = "hidden";
  textarea.style.resize = "none";
  textarea.style.fontFamily = TEXT_FONT_FAMILY;

  let current: string | undefined;
  let camera: Camera | undefined;
  // Whether the textarea has had focus since this edit began. A blur before that is not the user leaving.
  let focused = false;
  // Whether an input method is composing in the textarea. Its keys are not the editor's.
  let composing = false;
  let cancelFocus: (() => void) | undefined;
  let stopListening: (() => void) | undefined;
  let destroyed = false;

  /** The element's stored text, or the empty string when it has none. */
  const storedText = (element: T): string => {
    const value = (element as unknown as Record<string, unknown>)[field];
    return typeof value === "string" ? value : "";
  };

  /** Puts the textarea over the element's box, at the scale and offset of the last camera it was given. */
  const place = (): void => {
    if (current === undefined || camera === undefined) return;
    const element = document.get(current);
    if (element === undefined) return;
    const { scale, offset } = camera;
    const { x, y, width, height } = element.bounds;
    const style = textarea.style;
    style.left = `${x * scale + offset.x}px`;
    style.top = `${y * scale + offset.y}px`;
    style.width = `${width * scale}px`;
    style.minHeight = `${height * scale}px`;
    style.fontSize = `${TEXT_FONT_SIZE * scale}px`;
    style.lineHeight = String(TEXT_LINE_HEIGHT);
    // The paint path draws from `bounds.y` with `textBaseline: "top"` (draw.ts), so the
    // textarea's first line has to start at its own top edge. A textarea's default padding
    // and border push the text down by a few pixels, and its default `box-sizing` adds the
    // border to the width — both would leave the edited text sitting lower and wider than
    // what the canvas paints when the edit commits. Zeroing them is what makes the two
    // renderings agree; without it the text jumps on commit.
    style.padding = "0";
    style.border = "0";
    style.margin = "0";
    style.boxSizing = "border-box";
    // No scrollbars: the box is refitted to the text on every commit, and a scrollbar would
    // change the wrap width between editing and painting.
    style.overflow = "hidden";
    style.resize = "none";
    // Wrap only at spaces, like the paint path's `wrapText` (draw.ts). The platform default
    // would break a word wider than the box, and the canvas does not — so the edited text
    // would wrap differently from what commits. `pre-wrap` keeps newlines and spaces while
    // leaving a long word unbroken, which is the same rule the painter applies.
    style.whiteSpace = "pre-wrap";
    style.overflowWrap = "normal";
    style.wordBreak = "normal";
    if (options.styleOf !== undefined) {
      const painted = options.styleOf(element);
      style.color = painted.colour;
      style.backgroundColor = painted.background ?? "transparent";
    }
  };

  /**
   * The commit write: the text if it changed, then the height the text needs, one field per call.
   *
   * An empty value is not persisted, so it deletes the element. The height is read from the element as
   * it is now, not as it was when the edit began, so a remote move is kept. A scroll height the textarea
   * cannot report (a hidden or jsdom textarea reads 0) falls back to the minimum, never to zero.
   */
  const writeCommit = (id: string, element: T, value: string, scale: number): void => {
    if (value === "") {
      document.delete(id);
      return;
    }
    if (value !== storedText(element)) document.set(id, field, value);
    // The textarea's min-height is the element's height as `place` set it, and a textarea never reports
    // a scroll height below its min-height. So the content is measured with the floor in that place,
    // and an explicit height of zero, since the textarea's rows would otherwise set one. Both are put
    // back afterwards. The result is then the text's own height, which can shrink as well as grow.
    const savedMinHeight = textarea.style.minHeight;
    const savedHeight = textarea.style.height;
    textarea.style.minHeight = `${minHeight * scale}px`;
    textarea.style.height = "0px";
    const scrolled = textarea.scrollHeight;
    textarea.style.minHeight = savedMinHeight;
    textarea.style.height = savedHeight;
    const fitted = scrolled / scale;
    const height = Math.max(minHeight, Number.isFinite(fitted) ? fitted : 0);
    const now = document.get(id);
    if (now === undefined) return;
    if (height !== now.bounds.height) {
      // `height` only, so a concurrent move or width change of the same box is kept (fields.ts).
      document.set(id, "height", height);
    }
  };

  /**
   * Ends the open edit.
   *
   * The editor goes idle first, so a write below, which the editor's own subscription would otherwise
   * hear, is not treated as a remote change, and a re-entrant commit finds nothing to do. Then the
   * action decides what is written, the textarea is hidden and emptied, and `onEnd` runs unless the
   * action is `destroy`.
   */
  const finish = (action: EndAction): void => {
    const id = current;
    if (id === undefined) return;
    const value = textarea.value;
    const scale = camera?.scale ?? 1;
    const element = document.get(id);
    stopListening?.();
    stopListening = undefined;
    cancelFocus?.();
    cancelFocus = undefined;
    current = undefined;
    focused = false;
    if (element !== undefined) {
      if (action === "commit" || action === "destroy") writeCommit(id, element, value, scale);
      // A cancel that leaves the element with no text removes it, by the same rule as an empty commit.
      if (action === "cancel" && storedText(element) === "") document.delete(id);
    }
    textarea.style.display = "none";
    textarea.value = "";
    if (action !== "destroy") onEnd(id);
  };

  /** Watches the document for the element under edit: a change re-places the textarea, a removal ends it. */
  const listen = (): void => {
    stopListening?.();
    stopListening = document.subscribe((change) => {
      const id = current;
      if (id === undefined) return;
      if (change.kind === "remove" && change.ids.includes(id)) {
        finish("lost");
        return;
      }
      if (change.ids.includes(id)) place();
    });
  };

  const onFocus = (): void => {
    focused = true;
  };
  const onBlur = (): void => {
    if (focused) finish("commit");
  };
  const onCompositionStart = (): void => {
    composing = true;
  };
  const onCompositionEnd = (): void => {
    composing = false;
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    // Keys pressed while an input method is composing belong to the method: Escape closes its
    // candidate list and Enter confirms the text. Safari reports those keys with keyCode 229, and it
    // can send compositionend before the Enter keydown, so all three signals are checked.
    if (composing || event.isComposing || event.keyCode === IME_KEY_CODE) return;
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      finish("cancel");
      return;
    }
    // A plain Enter is a newline in the text, which is the textarea's own behaviour.
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      finish("commit");
    }
  };
  textarea.addEventListener("focus", onFocus);
  textarea.addEventListener("blur", onBlur);
  textarea.addEventListener("keydown", onKeyDown);
  textarea.addEventListener("compositionstart", onCompositionStart);
  textarea.addEventListener("compositionend", onCompositionEnd);

  return {
    begin(id: string, next: Camera): boolean {
      if (destroyed || !usableScale(next.scale)) return false;
      const element = document.get(id);
      if (element === undefined) return false;
      // A previous edit ends first, and is written with the camera it was placed by.
      finish("commit");
      camera = next;
      current = id;
      focused = false;
      composing = false;
      textarea.value = storedText(element);
      place();
      textarea.style.display = "block";
      listen();
      cancelFocus = nextFrame(() => {
        cancelFocus = undefined;
        // A host that focused the editor itself, to take the key that started the edit, keeps
        // its caret and any composition the key opened.
        if (textarea.ownerDocument.activeElement === textarea) return;
        textarea.focus();
        textarea.select();
      });
      return true;
    },

    reposition(next: Camera): void {
      if (current === undefined || !usableScale(next.scale)) return;
      camera = next;
      place();
    },

    commit(): void {
      finish("commit");
    },

    cancel(): void {
      finish("cancel");
    },

    editing: () => current,

    destroy(): void {
      if (destroyed) return;
      finish("destroy");
      destroyed = true;
      textarea.removeEventListener("focus", onFocus);
      textarea.removeEventListener("blur", onBlur);
      textarea.removeEventListener("keydown", onKeyDown);
      textarea.removeEventListener("compositionstart", onCompositionStart);
      textarea.removeEventListener("compositionend", onCompositionEnd);
    },
  };
}
