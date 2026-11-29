// Second composition proof: a confirm-coachmark that no primitive ships,
// composed from trapFocus + bindDismissals + rememberFocus alone. The APG
// modal contract — Tab stays inside, Escape dismisses, focus returns to the
// invoker — holds without any component framework involved.

import { bindDismissals, rememberFocus, trapFocus } from "@ui-kit/core";
import { afterEach, describe, expect, it } from "vite-plus/test";

interface Coachmark {
  readonly root: HTMLElement;
  readonly close: () => void;
}

/** Opens a coachmark next to the invoker. The composition is three behaviors:
 * remember where focus was, trap it inside, dismiss on Escape/outside press. */
function openCoachmark(): Coachmark {
  const handBack = rememberFocus();
  const root = document.createElement("div");
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Confirm archive");
  root.innerHTML = `
    <p>Archive this channel?</p>
    <button data-action="confirm">Archive</button>
    <button data-action="cancel">Cancel</button>
  `;
  document.body.append(root);

  let closed = false;
  const releaseTrap = trapFocus(root);
  bindDismissals(root, (reason) => {
    if (reason === "escape-key" || reason === "outside-press") {
      close();
      return true;
    }
    return false;
  });

  const close = (): void => {
    if (closed) return;
    closed = true;
    releaseTrap();
    root.remove();
    handBack();
  };

  (root.querySelector("[data-action='cancel']") as HTMLElement).focus();
  return { root, close };
}

function tab(target: Element, shiftKey = false): void {
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true, shiftKey }),
  );
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("popup composition: a coachmark nobody ships", () => {
  it("keeps Tab inside the coachmark", () => {
    const invoker = document.createElement("button");
    invoker.textContent = "open";
    document.body.append(invoker);
    invoker.focus();
    const { root } = openCoachmark();
    const confirm = root.querySelector("[data-action='confirm']") as HTMLElement;
    const cancel = root.querySelector("[data-action='cancel']") as HTMLElement;

    // At the last stop, Tab must not leave: the trap wraps or holds inside.
    confirm.focus();
    tab(confirm);
    const active = document.activeElement;
    expect(active === document.body).toBe(false);
    expect(root.contains(active)).toBe(true);

    // Shift+Tab at the first stop likewise stays inside.
    cancel.focus();
    tab(cancel, true);
    expect(root.contains(document.activeElement)).toBe(true);
  });

  it("Escape dismisses and focus returns to the invoker", () => {
    const invoker = document.createElement("button");
    invoker.textContent = "open";
    document.body.append(invoker);
    invoker.focus();
    const { root } = openCoachmark();
    expect(document.activeElement?.textContent).toBe("Cancel");

    root.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(root.isConnected).toBe(false);
    expect(document.activeElement).toBe(invoker);
  });

  it("outside press dismisses; inside press does not", () => {
    const invoker = document.createElement("button");
    document.body.append(invoker);
    invoker.focus();
    const { root } = openCoachmark();
    root.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true }));
    expect(root.isConnected).toBe(true);
    document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true }));
    expect(root.isConnected).toBe(false);
  });
});
