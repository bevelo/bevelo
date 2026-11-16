// Copying and pasting, as a port and a set of outcomes rather than an API call
// that may throw.
//
// The clipboard is the least reliable thing in the browser: it is missing in an
// insecure context, refused in an unfocused document, absent entirely in some
// embeds, and the difference between "the user said no" and "this browser cannot"
// is a different message on screen. Every component that copies something today
// does its own try/catch and reports "copy failed", which tells the user nothing
// they can act on.
//
// So the port returns data: `{ ok: false, reason }` with the four reasons that
// imply four different messages, and never rejects. The decision about which
// mechanism a write should use is a pure function of four flags, and the adapter
// that implements the port lives in `dom.ts` — where the `navigator` and the
// temporary textarea belong.
//
// @experimental — the shape may change in any minor release; it becomes semver-stable
// when a component ships on it.

/** Why a clipboard operation did not happen. */
export type ClipboardFailure =
  /** No clipboard API here at all: an insecure page, an embed, a worker, jsdom. */
  | "unsupported"
  /** The page is not allowed to use the clipboard: no user gesture, no permission,
   * an unfocused document. */
  | "denied"
  /** The API exists and could not be used right now, for a reason the page cannot
   * fix from CSS or a setting. */
  | "unavailable"
  /** The data could not be put on the clipboard (or was not readable as text). */
  | "invalid";

/**
 * What a write did.
 * @experimental
 */
export type ClipboardWrite =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: ClipboardFailure };

/**
 * What a read did. A successful read of an empty clipboard is `ok` with an empty
 * string: "nothing was selected when the user pressed copy" is not a failure.
 * @experimental
 */
export type ClipboardRead =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: ClipboardFailure };

/**
 * The whole clipboard surface a component needs.
 *
 * Both methods answer rather than reject. A rejected promise would be caught at
 * every call site and mapped to the same "failed" message, which is the bug this
 * port replaces; an adapter that cannot implement a method answers
 * `{ ok: false, reason: "unsupported" }` instead of leaving it out, so a caller
 * never has to ask whether the feature exists.
 * @experimental
 */
export interface ClipboardPort {
  readonly writeText: (text: string) => Promise<ClipboardWrite>;
  readonly readText: () => Promise<ClipboardRead>;
}

/** The reasons `DOMException` names map to. Anything not named here — including
 * an error that is not an object, or one with no name — is "unavailable": a
 * failure that identifies nothing must not be reported as a refusal, because
 * "denied" sends the user to a permission setting that may not exist. */
const REASONS: Readonly<Record<string, ClipboardFailure>> = {
  NotAllowedError: "denied",
  SecurityError: "denied",
  NotSupportedError: "unsupported",
  NotFoundError: "unavailable",
  AbortError: "unavailable",
  DataError: "invalid",
};

/**
 * The reason an error means.
 *
 * `undefined` is "unsupported", not "unavailable": a missing API answers by not
 * being there, so an adapter that found nothing to call has no error to classify
 * and passes `undefined`. The rejected alternative is an `instanceof DOMException`
 * check, which is false for the error an iframe's clipboard rejects with — a
 * cross-realm object — and true for a DOMException a page threw for another reason,
 * which is why the name is read structurally.
 * @experimental
 */
export function clipboardFailure(error: unknown): ClipboardFailure {
  if (error === undefined || error === null) {
    return "unsupported";
  }
  if (typeof error !== "object") {
    return "unavailable";
  }
  const name = (error as { readonly name?: unknown }).name;
  if (typeof name !== "string" || name === "") {
    return "unavailable";
  }
  return REASONS[name] ?? "unavailable";
}

/** What the page can do, as four flags a caller can read from the environment. */
export interface ClipboardEnvironment {
  /** `navigator.clipboard` and its methods exist. */
  readonly api: boolean;
  /** The page is a secure context (https, localhost). */
  readonly secure: boolean;
  /** The document has focus; both directions are refused without it in Safari and
   * Firefox. */
  readonly focused: boolean;
  /** `document.execCommand("copy")` exists and the page can select a node — the
   * only route an insecure context has. */
  readonly fallback: boolean;
}

/** Which mechanism a copy should use. */
export type ClipboardStrategy = "clipboard-api" | "exec-command" | "none";

/**
 * How a write should be attempted.
 *
 * The async API is preferred everywhere it can be used. The synchronous
 * `execCommand` route is not a "todo": it is the correct answer for an insecure
 * context and for an unfocused document, both of which refuse the async API
 * outright, and it costs a visible selection change, which is why it is the
 * fallback and not the default. A read has no fallback at all — see
 * {@link canReadClipboard} — so a caller must not assume the two directions share a
 * strategy.
 * @experimental
 */
export function clipboardStrategy(environment: ClipboardEnvironment): ClipboardStrategy {
  if (environment.api && environment.secure && environment.focused) {
    return "clipboard-api";
  }
  return environment.fallback ? "exec-command" : "none";
}

/**
 * Whether a read can be attempted at all.
 *
 * A read is refused unless the document is focused and the context is secure, and
 * there is no synchronous route to fall back to — the old `execCommand("paste")`
 * was disabled by every engine years ago. So a component that offers "paste" must
 * hide it when this answers false, instead of showing a button that can only fail.
 * @experimental
 */
export function canReadClipboard(environment: ClipboardEnvironment): boolean {
  return environment.api && environment.secure && environment.focused;
}
