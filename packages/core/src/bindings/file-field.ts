// The DOM half of a composed file input: the hidden input's files and form
// part, drop zones (drags, drops and pastes), moving focus between the list's
// items, and announcements.
//
// @internal — the file field primitive's DOM binding.

import { announce } from "@bevelo/dom";
import type { PrimitiveBoundContext } from "../primitive";
import type {
  FileDragStatus,
  FileFieldPasteTarget,
  PrimitiveFileFieldApi,
  PrimitiveFileFieldOptions,
  PrimitiveFileFieldState,
} from "../primitives/file-field";
import { inDisabledFieldset } from "./form-carrier";
import { readDirection } from "./roving-dom";

type Context = PrimitiveBoundContext<PrimitiveFileFieldOptions, PrimitiveFileFieldState, PrimitiveFileFieldApi>;

interface Elements {
  input: HTMLInputElement | null;
}

const bound = /* @__PURE__ */ new WeakMap<PrimitiveFileFieldApi, Elements>();

function elementsOf(api: PrimitiveFileFieldApi): Elements {
  let found = bound.get(api);
  if (found === undefined) {
    found = { input: null };
    bound.set(api, found);
  }
  return found;
}

/** The root around the hidden input, where the trigger and the items are. */
function rootOf(api: PrimitiveFileFieldApi): Element | null {
  return elementsOf(api).input?.closest('[data-slot="file-input"]') ?? null;
}

/** Opens the picker. False when the hidden input isn't bound. */
export function openFileFieldPicker(api: PrimitiveFileFieldApi): boolean {
  const input = elementsOf(api).input;
  if (input === null) {
    return false;
  }
  input.click();
  return true;
}

/** Moves focus to the file input's trigger. */
export function focusFileFieldTrigger(api: PrimitiveFileFieldApi): void {
  rootOf(api)?.querySelector<HTMLElement>('[data-slot="file-input-trigger"]')?.focus();
}

/** Says a change through the polite live region. */
export function announceFileChange(api: PrimitiveFileFieldApi, message: string): void {
  const doc = elementsOf(api).input?.ownerDocument ?? (typeof document === "undefined" ? undefined : document);
  if (doc !== undefined) {
    announce(message, { doc });
  }
}

// Puts files in a file input, so its form submits exactly those.
function setInputFiles(input: HTMLInputElement, files: readonly File[]): void {
  const current = Array.from(input.files ?? []);
  if (current.length === files.length && current.every((file, index) => file === files[index])) {
    return;
  }
  if (typeof DataTransfer !== "function") {
    return;
  }
  const transfer = new DataTransfer();
  for (const file of files) {
    transfer.items.add(file);
  }
  input.files = transfer.files;
}

/** Binds the hidden input: the picker's choices, the files it holds, a reset, a blocked submit and a fieldset. */
export function bindFileFieldInput(el: Element, ctx: Context): () => void {
  if (typeof HTMLInputElement !== "function" || !(el instanceof HTMLInputElement)) {
    return () => {};
  }
  const { api } = ctx;
  const elements = elementsOf(api);
  elements.input = el;

  // The input keeps its files only when a form needs them. Otherwise it's
  // emptied after each choice, so choosing the same file again reports it again.
  const write = (): void => {
    const { name = "", required = false } = ctx.options();
    if (name !== "" || required) {
      setInputFiles(el, ctx.get().value);
    } else if (el.value !== "") {
      el.value = "";
    }
  };
  write();

  // Its own input and change events, after a drop or a removal, aren't choices.
  let echoing = false;
  // Set while the picker or a reset changes the value, which fire their own events.
  let choosing = false;
  let written = ctx.get().value;
  const stopValue = ctx.subscribe(() => {
    const value = ctx.get().value;
    if (value === written) {
      return;
    }
    const chosen = choosing;
    written = value;
    write();
    if (!chosen) {
      queueMicrotask(() => {
        if (!el.isConnected) {
          return;
        }
        echoing = true;
        el.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        echoing = false;
      });
    }
  });
  const stopCommit = ctx.onCommit?.(write);

  const onChange = (event: Event): void => {
    if (echoing) {
      return;
    }
    choosing = true;
    api.addFiles(Array.from(el.files ?? []), { reason: "picker", event });
    choosing = false;
    // A canceled change, or rejected files, leave the input as the value is.
    write();
  };
  // A blocked submit, or a press on a label that names the input, focuses the
  // input, which is hidden: the trigger takes focus instead.
  const onFocus = (): void => api.focus();
  // The reset event fires before the form resets its controls.
  const form = el.form;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const onReset = (event: Event): void => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!event.defaultPrevented) {
        choosing = true;
        api.reset(event);
        choosing = false;
        write();
      }
    }, 0);
  };
  el.addEventListener("change", onChange);
  el.addEventListener("focus", onFocus);
  form?.addEventListener("reset", onReset);

  const syncFieldset = (): void => api.setFormDisabled(inDisabledFieldset(el));
  syncFieldset();
  const observer = new MutationObserver(syncFieldset);
  for (let fieldset = el.parentElement?.closest("fieldset"); fieldset; fieldset = fieldset.parentElement?.closest("fieldset")) {
    observer.observe(fieldset, { attributes: true, attributeFilter: ["disabled"] });
  }

  return () => {
    stopValue();
    stopCommit?.();
    el.removeEventListener("change", onChange);
    el.removeEventListener("focus", onFocus);
    form?.removeEventListener("reset", onReset);
    clearTimeout(timer);
    observer.disconnect();
    if (elements.input === el) {
      elements.input = null;
    }
  };
}

// ---------------------------------------------------------------------------
// The list's items
// ---------------------------------------------------------------------------

function itemsAround(el: Element): HTMLElement[] {
  const list = el.closest('[data-slot="file-input-list"]');
  return list === null ? [] : Array.from(list.querySelectorAll<HTMLElement>('[data-slot="file-input-item"]'));
}

/**
 * Removes an item's file. When the item had focus, focus goes to the next
 * item, else the one before, else the trigger, once the file has gone. A
 * controlled value comes back later, and one its owner ignored keeps the item
 * and its focus.
 */
export function removeFileItem(api: PrimitiveFileFieldApi, file: File, event: unknown): void {
  const target = (event as { currentTarget?: unknown; target?: unknown } | null)?.target;
  const item = target instanceof Element ? target.closest<HTMLElement>('[data-slot="file-input-item"]') : null;
  const items = item === null ? [] : itemsAround(item);
  const index = item === null ? -1 : items.indexOf(item);
  const hadFocus = item !== null && item.contains(item.ownerDocument.activeElement);
  const neighbour = items[index + 1] ?? items[index - 1];
  if (!api.removeFile(file, { reason: "remove-press", event }) || !hadFocus) {
    return;
  }
  const moveFocus = (): void => {
    if (api.getValue().includes(file)) {
      return;
    }
    if (neighbour?.isConnected === true) {
      neighbour.focus();
    } else {
      api.focus();
    }
  };
  if (api.getValue().includes(file)) {
    setTimeout(moveFocus, 0);
  } else {
    moveFocus();
  }
}

/** Arrow keys, Home and End move between items; Backspace and Delete remove the focused one. */
export function pressFileItemKey(api: PrimitiveFileFieldApi, event: Event, file: File): void {
  const key = event as KeyboardEvent;
  const target = key.target;
  const el = target instanceof HTMLElement && target.matches('[data-slot="file-input-item"]') ? target : null;
  if (el === null || key.altKey || key.ctrlKey || key.metaKey) {
    return;
  }
  if (key.key === "Backspace" || key.key === "Delete") {
    key.preventDefault();
    removeFileItem(api, file, event);
    return;
  }
  const items = itemsAround(el);
  const index = items.indexOf(el);
  const rtl = readDirection(el) === "rtl";
  const forward = rtl ? "ArrowLeft" : "ArrowRight";
  const backward = rtl ? "ArrowRight" : "ArrowLeft";
  const next =
    key.key === "ArrowDown" || key.key === forward
      ? (index + 1) % items.length
      : key.key === "ArrowUp" || key.key === backward
        ? (index - 1 + items.length) % items.length
        : key.key === "Home"
          ? 0
          : key.key === "End"
            ? items.length - 1
            : undefined;
  const destination = next === undefined ? undefined : items[next];
  if (destination === undefined) {
    return;
  }
  key.preventDefault();
  destination.focus();
}

// ---------------------------------------------------------------------------
// Drop zones
// ---------------------------------------------------------------------------

// Drags that started in this document: text, links, images and draggable
// elements. They can carry "Files" too, but they're never uploads.
let pageDrag = false;

/** Whether a drag carries files from outside the page. */
function carriesFiles(event: DragEvent): boolean {
  const data = event.dataTransfer;
  if (pageDrag || data === null) {
    return false;
  }
  const types = Array.from(data.types ?? []);
  return (
    types.includes("Files") ||
    types.includes("application/x-moz-file") ||
    Array.from(data.items ?? []).some((item) => item.kind === "file")
  );
}

function draggedTypes(data: DataTransfer | null): string[] {
  return Array.from(data?.items ?? [])
    .filter((item) => item.kind === "file")
    .map((item) => item.type);
}

function pastedFiles(event: ClipboardEvent): File[] {
  const data = event.clipboardData;
  if (data === null) {
    return [];
  }
  const files = Array.from(data.files ?? []);
  if (files.length > 0) {
    return files;
  }
  return Array.from(data.items ?? [])
    .filter((item) => item.kind === "file")
    .map((item) => item.getAsFile())
    .filter((file): file is File => file !== null);
}

const claimed = /* @__PURE__ */ new WeakSet<Event>();
const isFileInput = (target: EventTarget | null): boolean => target instanceof HTMLInputElement && target.type === "file";

// The MIME types common extensions arrive with, so a drag can be judged before
// names are readable.
const EXTENSION_TYPES: Readonly<Record<string, readonly string[]>> = {
  ".pdf": ["application/pdf"],
  ".png": ["image/png"],
  ".jpg": ["image/jpeg"],
  ".jpeg": ["image/jpeg"],
  ".gif": ["image/gif"],
  ".webp": ["image/webp"],
  ".svg": ["image/svg+xml"],
  ".txt": ["text/plain"],
  ".md": ["text/markdown", "text/x-markdown"],
  ".csv": ["text/csv", "application/vnd.ms-excel"],
  ".json": ["application/json"],
  ".zip": ["application/zip", "application/x-zip-compressed"],
  ".mp4": ["video/mp4"],
  ".mp3": ["audio/mpeg"],
};

/**
 * Whether a dragged file's type is accepted. Undefined when only an extension
 * this doesn't know could tell, or the platform reports no type; that counts as accepted.
 */
function acceptsType(type: string, accept: string): boolean | undefined {
  const tokens = accept
    .split(",")
    .map((token) => token.trim().toLowerCase())
    .filter((token) => token !== "");
  if (tokens.length === 0) {
    return true;
  }
  const mime = (type.split(";")[0] ?? "").trim().toLowerCase();
  if (mime === "") {
    return undefined;
  }
  const matches = tokens.some((token) => {
    if (token.startsWith(".")) {
      return EXTENSION_TYPES[token]?.includes(mime) === true;
    }
    if (token === "*" || token === "*/*") {
      return true;
    }
    return token.endsWith("/*") ? mime.startsWith(token.slice(0, -1)) : mime === token;
  });
  if (matches) {
    return true;
  }
  return tokens.some((token) => token.startsWith(".") && EXTENSION_TYPES[token] === undefined) ? undefined : false;
}

function dragStatus(types: readonly string[], rules: { accept: string; maxFiles: number }): FileDragStatus {
  if (types.length > rules.maxFiles) {
    return "reject";
  }
  return types.some((type) => acceptsType(type, rules.accept) === false) ? "reject" : "accept";
}

let guards = 0;
let releaseGuard: (() => void) | undefined;

/**
 * While any drop zone is on the page, a file dropped anywhere else does
 * nothing, instead of the browser opening it and leaving the page. Also tells
 * page drags from file drags. Returns a release.
 */
function guardFileDrops(view: Window): () => void {
  if (guards === 0) {
    const onDragStart = (): void => {
      pageDrag = true;
    };
    const onDragEnd = (): void => {
      pageDrag = false;
    };
    const onDragOver = (event: DragEvent): void => {
      if (claimed.has(event) || !carriesFiles(event) || isFileInput(event.target)) {
        return;
      }
      event.preventDefault();
      if (event.dataTransfer !== null) {
        event.dataTransfer.dropEffect = "none";
      }
    };
    const onDrop = (event: DragEvent): void => {
      if (!claimed.has(event) && carriesFiles(event) && !isFileInput(event.target)) {
        event.preventDefault();
      }
    };
    view.addEventListener("dragstart", onDragStart, true);
    view.addEventListener("dragend", onDragEnd, true);
    view.addEventListener("dragover", onDragOver);
    view.addEventListener("drop", onDrop);
    releaseGuard = () => {
      view.removeEventListener("dragstart", onDragStart, true);
      view.removeEventListener("dragend", onDragEnd, true);
      view.removeEventListener("dragover", onDragOver);
      view.removeEventListener("drop", onDrop);
      pageDrag = false;
    };
  }
  guards += 1;
  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    guards -= 1;
    if (guards === 0) {
      releaseGuard?.();
    }
  };
}

/**
 * Tracks whether a drag is over an element without flickering as it crosses
 * the element's children: `dragenter` on a child comes before `dragleave` on
 * the one it left, so the set of entered nodes empties only when the drag
 * leaves for good.
 */
function dragTracker(onChange: (over: boolean) => void): {
  enter(event: Event): void;
  leave(event: Event): void;
  reset(): void;
} {
  const entered = new Set<EventTarget>();
  return {
    enter(event) {
      if (event.target !== null) {
        entered.add(event.target);
      }
      if (entered.size === 1) {
        onChange(true);
      }
    },
    leave(event) {
      if (event.target === null || !entered.delete(event.target)) {
        return;
      }
      // A node that left the page sends no dragleave.
      for (const node of entered) {
        if (node instanceof Node && !node.isConnected) {
          entered.delete(node);
        }
      }
      if (entered.size === 0) {
        onChange(false);
      }
    },
    reset() {
      if (entered.size > 0) {
        entered.clear();
        onChange(false);
      }
    },
  };
}

function resolvePasteTarget(target: FileFieldPasteTarget | undefined, doc: Document): Element | "document" | null | undefined {
  if (typeof target === "function") {
    return target();
  }
  if (typeof target === "string" && target !== "document") {
    return doc.querySelector(target);
  }
  return target;
}

type Listener = [EventTarget, string, (event: Event) => void, boolean?];

/** Binds a drop zone. Its settings are read when each event happens. */
export function bindFileFieldDropzone(el: Element, ctx: Context): () => void {
  const view = el.ownerDocument.defaultView;
  if (view === null) {
    return () => {};
  }
  const { api } = ctx;
  const key = ctx.address().scope ?? "";
  const targetsDocument = (): boolean => api.zone(key).target === "document";

  const take = (files: readonly File[], reason: "drop" | "paste", event: Event): void => {
    api.addFiles(files, { reason, event });
  };

  // A paste reaches the zone and its paste target, but only the first takes it.
  const onPaste = (event: Event): void => {
    const paste = event as ClipboardEvent;
    if (api.disabled() || claimed.has(paste)) {
      return;
    }
    const files = pastedFiles(paste);
    if (files.length === 0) {
      return;
    }
    claimed.add(paste);
    paste.preventDefault();
    take(files, "paste", paste);
  };

  // Files over the zone, or over the window for a page-wide zone, show their
  // state. Text and elements dragged within the page are ignored.
  const trackDrags = (target: EventTarget, active: () => boolean): Listener[] => {
    let status: FileDragStatus = "accept";
    const tracker = dragTracker((over) => api.setDrag(key, over && !api.disabled() ? status : null));
    return [
      [
        target,
        "dragenter",
        (event) => {
          const drag = event as DragEvent;
          if (!active() || !carriesFiles(drag)) {
            return;
          }
          status = dragStatus(draggedTypes(drag.dataTransfer), api.rules());
          tracker.enter(drag);
        },
      ],
      [target, "dragleave", (event) => tracker.leave(event)],
      [
        target,
        "dragover",
        (event) => {
          const drag = event as DragEvent;
          if (!active() || !carriesFiles(drag) || claimed.has(drag) || isFileInput(drag.target)) {
            return;
          }
          claimed.add(drag);
          drag.preventDefault();
          if (drag.dataTransfer !== null) {
            drag.dataTransfer.dropEffect = api.disabled() ? "none" : "copy";
          }
        },
      ],
      // A drop anywhere ends the drag, even one another zone took.
      [view, "drop", () => tracker.reset(), true],
    ];
  };

  const listeners: Listener[] = [
    ...trackDrags(el, () => !targetsDocument()),
    ...trackDrags(view, targetsDocument),
    // In the capture phase, so the zone takes the drop before anything inside
    // it, and no drop reaches listeners past the zone.
    [
      el,
      "drop",
      (event) => {
        const drag = event as DragEvent;
        const zone = drag.target instanceof Element ? drag.target.closest('[data-slot="file-input-dropzone"]') : null;
        if (targetsDocument() || drag.dataTransfer === null || !carriesFiles(drag) || zone !== el) {
          return;
        }
        claimed.add(drag);
        drag.preventDefault();
        drag.stopImmediatePropagation();
        if (!api.disabled()) {
          take(Array.from(drag.dataTransfer.files), "drop", drag);
        }
      },
      true,
    ],
    // A page-wide zone takes what no other zone did, since those stop their drops.
    [
      view,
      "drop",
      (event) => {
        const drag = event as DragEvent;
        if (!targetsDocument() || drag.dataTransfer === null || !carriesFiles(drag)) {
          return;
        }
        if (claimed.has(drag) || isFileInput(drag.target)) {
          return;
        }
        claimed.add(drag);
        drag.preventDefault();
        if (!api.disabled()) {
          take(Array.from(drag.dataTransfer.files), "drop", drag);
        }
      },
    ],
    [el, "paste", onPaste],
    // Pastes into the paste target, read when the paste happens, so the target can render after the zone.
    [
      el.ownerDocument,
      "paste",
      (event) => {
        const target = resolvePasteTarget(api.zone(key).pasteTarget, el.ownerDocument);
        if (target === "document" || (target instanceof Node && target.contains(event.target as Node))) {
          onPaste(event);
        }
      },
      true,
    ],
  ];
  const release = guardFileDrops(view);
  for (const [target, type, listener, capture] of listeners) {
    target.addEventListener(type, listener, capture === true);
  }
  return () => {
    for (const [target, type, listener, capture] of listeners) {
      target.removeEventListener(type, listener, capture === true);
    }
    release();
    api.setDrag(key, null);
  };
}
