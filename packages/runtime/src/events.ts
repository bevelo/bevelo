// Typed DOM event subscription returning an idempotent disposer that always
// matches the registered `capture` flag on removal.
//
// @experimental

/** Attaches a listener to `window` and returns an idempotent disposer. */
export function listen<K extends keyof WindowEventMap>(
  target: Window,
  type: K,
  listener: (event: WindowEventMap[K]) => void,
  options?: boolean | AddEventListenerOptions,
): () => void;
/** Attaches a listener to `document` and returns an idempotent disposer. */
export function listen<K extends keyof DocumentEventMap>(
  target: Document,
  type: K,
  listener: (event: DocumentEventMap[K]) => void,
  options?: boolean | AddEventListenerOptions,
): () => void;
/** Attaches a listener to an element and returns an idempotent disposer. */
export function listen<K extends keyof HTMLElementEventMap>(
  target: HTMLElement,
  type: K,
  listener: (event: HTMLElementEventMap[K]) => void,
  options?: boolean | AddEventListenerOptions,
): () => void;
/** Attaches a listener to an `EventTarget` and returns an idempotent disposer. */
export function listen<E extends Event = Event>(
  target: EventTarget,
  type: string,
  listener: (event: E) => void,
  options?: boolean | AddEventListenerOptions,
): () => void;
export function listen(
  target: EventTarget,
  type: string,
  listener: (event: Event) => void,
  options?: boolean | AddEventListenerOptions,
): () => void {
  target.addEventListener(type, listener as EventListener, options);
  const capture = typeof options === "boolean" ? options : (options?.capture ?? false);
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    if (capture) target.removeEventListener(type, listener as EventListener, true);
    else target.removeEventListener(type, listener as EventListener);
  };
}
