// A component's own message on a native input, kept apart from the one the app
// set. The browser holds one custom message per input, so a component that
// reports a problem through it would otherwise wipe the app's message, like a
// server error, or leave its own behind when the problem is gone.
//
// Internal module: not a public subpath.

const held = /* @__PURE__ */ new WeakMap<HTMLInputElement, { message: string; app: string }>();

/**
 * Sets the component's message on an input, or with "" takes it away. The
 * app's message, set before the component's, comes back when the component's
 * goes.
 */
export function setComponentValidity(input: HTMLInputElement, message: string): void {
  const current = held.get(input);
  if ((current?.message ?? "") === message) {
    return;
  }
  if (message !== "") {
    if (current === undefined) {
      held.set(input, { message, app: input.validity.customError ? input.validationMessage : "" });
    } else {
      current.message = message;
    }
    input.setCustomValidity(message);
    return;
  }
  if (current === undefined) {
    return;
  }
  held.delete(input);
  // The app may have set its own message while the component's was showing.
  if (input.validationMessage === current.message || !input.willValidate) {
    input.setCustomValidity(current.app);
  }
}
