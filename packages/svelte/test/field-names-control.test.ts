// A control inside a Field is named by the field's label and described by its
// hint, whatever element or role the control renders.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import Harness from "./field-names-control-harness.svelte";

const apps: Array<Record<string, unknown>> = [];

function render(props: { kind: string; label: string; hint?: string }): HTMLElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(Harness, { target, props }) as Record<string, unknown>);
  flushSync();
  return target;
}

afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  document.body.innerHTML = "";
});

const textOfIds = (ids: string | null): string =>
  (ids ?? "")
    .split(" ")
    .filter((id) => id !== "")
    .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
    .join(" ");

/** The name an element gets from aria-labelledby, then aria-label. */
function nameOf(element: Element): string {
  return textOfIds(element.getAttribute("aria-labelledby")) || (element.getAttribute("aria-label") ?? "");
}

function only(host: ParentNode, selector: string): Element {
  const found = host.querySelectorAll(selector);
  expect(found).toHaveLength(1);
  return found[0]!;
}

describe("a Field names the control inside it", () => {
  it("names a slider", () => {
    expect(nameOf(only(render({ kind: "slider", label: "Volume" }), 'input[type="range"]'))).toBe("Volume");
  });

  it("names a number input", () => {
    expect(nameOf(only(render({ kind: "number-input", label: "Quantity" }), '[data-slot="number-input-control"]'))).toBe(
      "Quantity",
    );
  });

  it("names a textarea", () => {
    expect(nameOf(only(render({ kind: "textarea", label: "Message" }), "textarea"))).toBe("Message");
  });

  it("names and describes a listbox, and leaves its options their own names", () => {
    const host = render({ kind: "listbox", label: "Email me about", hint: "Hold Shift to select a range." });
    const listbox = only(host, '[role="listbox"]');
    expect(nameOf(listbox)).toBe("Email me about");
    expect(textOfIds(listbox.getAttribute("aria-describedby"))).toBe("Hold Shift to select a range.");
    for (const option of host.querySelectorAll('[role="option"]')) {
      expect(option.hasAttribute("aria-labelledby")).toBe(false);
    }
  });

  it("names a segmented control", () => {
    const host = render({ kind: "segmented-control", label: "View" });
    expect(nameOf(only(host, '[data-slot="segmented-control"]'))).toBe("View");
  });

  it("names a radio group", () => {
    const host = render({ kind: "radio", label: "Shipping speed" });
    expect(nameOf(only(host, '[role="radiogroup"]'))).toBe("Shipping speed");
  });

  it("leaves a control with its own name alone", () => {
    const host = render({ kind: "named-slider", label: "Volume" });
    expect(only(host, 'input[type="range"]').hasAttribute("aria-labelledby")).toBe(false);
  });
});
