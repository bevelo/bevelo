// The shared types of the button family, extracted ahead of the legacy
// component layer's retirement: the press contract the primitives and every
// adapter speak.

// @stable — follows semver.

/** How a press was made, and the event behind it. */
export interface PressDetails {
  readonly event: Event | undefined;
  readonly source: "mouse" | "keyboard" | "programmatic";
}

export type ButtonStates = "idle" | "pending";

export interface ButtonEvents {
  press: { event: Event | undefined; source: PressDetails["source"] };
  settle: { ok: boolean; error?: unknown };
}

export interface ButtonContext {
  /** What the last press failed with; cleared by the next press. */
  error: unknown;
}
