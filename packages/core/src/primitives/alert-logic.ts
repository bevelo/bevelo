// The pure logic of the `alert` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// An alert: a message in a bordered surface, which can be dismissed.
//
// The role follows the severity, because the two kinds of message are different
// promises: an error or a warning interrupts the reader (role=alert, assertive),
// while an informational or success note waits its turn (role=status, polite).
// The rejected alternative is the reference's one role=alert for every variant,
// which makes a "Saved" note interrupt a screen reader mid-word.
//
// Dismissal is the component's own state and it is final: a dismissed alert is
// hidden and stays hidden, and the host decides when to mount a new one. The
// alternative — a press that toggles the alert back — would mean a message that
// reopens by pressing the close button twice.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.


export const ALERT_VARIANTS = ["info", "success", "warning", "destructive"] as const;

export type AlertVariant = (typeof ALERT_VARIANTS)[number];

export type AlertStates = "visible" | "dismissed";

export interface AlertEvents {
  dismiss: { source: "button" | "programmatic" };
}

