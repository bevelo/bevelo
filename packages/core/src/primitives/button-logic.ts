// The shared types of the button family, extracted ahead of the legacy
// component layer's retirement: the press contract the primitives and every
// adapter speak.
//
// Internal module: not a public subpath.


/** How a press was made, and the event behind it. */
export interface PressDetails {
  readonly event: unknown;
  readonly source: "mouse" | "keyboard" | "programmatic";
}

export type ButtonStates = "idle" | "pending";

export interface ButtonEvents {
  press: { event: unknown; source: PressDetails["source"] };
  settle: { ok: boolean; error?: unknown };
}

export interface ButtonContext {
  /** What the last press failed with; cleared by the next press. */
  error: unknown;
}
