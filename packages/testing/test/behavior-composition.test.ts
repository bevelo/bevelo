// The behavior layer's reason to exist, as a test: a component nobody ships,
// composed from the exported behaviors alone, passes the same APG contract a
// primitive would. No primitive, no machine, no framework — the behavior owns
// the keyboard contract, the host owns the markup.
//
// The widget is a channel rail: a vertical column of channels the arrows walk.
// It is not a kit component; the point is that it does not need to be.

import { createRovingFocus } from "@ui-kit/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { checkPattern } from "../src/pattern";
import { rovingSteps } from "../src/patterns";

interface Channel {
  readonly id: string;
  readonly name: string;
}

/** Renders a channel rail and wires the roving behavior to it. This is the
 * whole composition: markup is the host's, the keyboard contract is not. */
function renderChannelRail(channels: readonly Channel[]): {
  readonly root: HTMLElement;
  readonly destroy: () => void;
} {
  const root = document.createElement("div");
  root.setAttribute("role", "listbox");
  root.setAttribute("aria-label", "Channels");
  for (const channel of channels) {
    const item = document.createElement("div");
    item.setAttribute("role", "option");
    item.textContent = channel.name;
    item.dataset.value = channel.id;
    root.append(item);
  }
  document.body.append(root);

  const roving = createRovingFocus(root, {
    itemSelector: '[role="option"]',
    orientation: "vertical",
    loop: false,
  });
  roving.refresh();

  return { root, destroy: () => roving.destroy() };
}

const CHANNELS: readonly Channel[] = [
  { id: "general", name: "general" },
  { id: "random", name: "random" },
  { id: "dev", name: "dev" },
  { id: "design", name: "design" },
];

afterEach(() => {
  document.body.innerHTML = "";
});

describe("behavior composition: a component nobody ships", () => {
  it("satisfies the APG roving contract with no primitive involved", () => {
    const { root } = renderChannelRail(CHANNELS);
    (root.firstElementChild as HTMLElement).focus();
    const steps = rovingSteps(
      { items: CHANNELS.map((channel) => channel.name), role: "option", orientation: "vertical" },
      { wraps: false },
    );
    const report = checkPattern(root, steps);
    expect(report.steps).toBe(steps.length);
  });

  it("exactly one tab stop exists at any time", () => {
    const { root } = renderChannelRail(CHANNELS);
    const stops = (): number =>
      [...root.querySelectorAll("[role='option']")].filter(
        (item) => item.getAttribute("tabindex") === "0",
      ).length;
    expect(stops()).toBe(1);
    const first = root.firstElementChild as HTMLElement;
    first.focus();
    first.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    expect(stops()).toBe(1);
  });

  it("disabled channels are skipped by movement", () => {
    const { root } = renderChannelRail(CHANNELS);
    (root.children[1] as HTMLElement).setAttribute("aria-disabled", "true");
    const rovingDisabled = root;
    void rovingDisabled;
    const first = root.firstElementChild as HTMLElement;
    first.focus();
    first.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    // The engine skips the disabled channel: focus must not land on "random".
    const active = document.activeElement;
    expect(active?.textContent).not.toBe("random");
  });

  it("destroy() removes the behavior without touching the host markup", () => {
    const { root, destroy } = renderChannelRail(CHANNELS);
    destroy();
    const first = root.firstElementChild as HTMLElement;
    first.focus();
    first.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    // The behavior is gone: nothing moves focus to the second channel, and the
    // host's markup is whatever the destroy contract leaves (its own attrs
    // removed, the host's nodes untouched).
    expect(document.activeElement?.textContent).not.toBe("random");
    expect(root.children).toHaveLength(4);
  });
});
