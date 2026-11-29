// The Solid spinner, on the headless primitive: one status region, one silent
// ring, and the host's channels on the element itself.

import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { Spinner } from "../src/spinner";

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
});

describe("Spinner", () => {
  it("renders one element announcing a polite wait", () => {
    const root = renderView(() => <Spinner />);
    expect(root.children.length).toBe(1);
    const spinner = root.firstElementChild as HTMLElement;
    expect(spinner.tagName).toBe("SPAN");
    expect(spinner.getAttribute("data-slot")).toBe("spinner");
    expect(spinner.getAttribute("role")).toBe("status");
    expect(spinner.getAttribute("aria-label")).toBe("Loading");
    expect(spinner.getAttribute("data-size")).toBe("md");
  });

  it("keeps the ring out of the accessibility tree", () => {
    const root = renderView(() => <Spinner />);
    const ring = root.querySelector<HTMLElement>("[data-slot=spinner-ring]");
    expect(ring?.getAttribute("aria-hidden")).toBe("true");
    expect(ring?.getAttribute("data-part")).toBe("ring");
    expect(ring?.textContent).toBe("");
  });

  it("goes silent when decorative", () => {
    const root = renderView(() => <Spinner decorative size="lg" />);
    const spinner = root.firstElementChild as HTMLElement;
    expect(spinner.hasAttribute("role")).toBe(false);
    expect(spinner.hasAttribute("aria-label")).toBe(false);
    expect(spinner.getAttribute("aria-hidden")).toBe("true");
    expect(spinner.getAttribute("data-decorative")).toBe("");
    expect(spinner.getAttribute("data-size")).toBe("lg");
  });

  it("treats an empty label as decorative", () => {
    const root = renderView(() => <Spinner label="" />);
    const spinner = root.firstElementChild as HTMLElement;
    expect(spinner.hasAttribute("role")).toBe(false);
    expect(spinner.getAttribute("aria-hidden")).toBe("true");
  });

  it("follows the size and label through a signal", () => {
    const root = renderView(() => <Spinner size="sm" label="Saving" />);
    const spinner = root.firstElementChild as HTMLElement;
    expect(spinner.getAttribute("data-size")).toBe("sm");
    expect(spinner.getAttribute("aria-label")).toBe("Saving");
  });

  it("forwards the host's channels to the element", () => {
    const root = renderView(() => (
      <Spinner class="host-spinner" data-testid="s" data-kind="wait" />
    ));
    const spinner = root.firstElementChild as HTMLElement;
    expect(spinner.classList.contains("host-spinner")).toBe(true);
    expect(spinner.getAttribute("data-testid")).toBe("s");
    expect(spinner.getAttribute("data-kind")).toBe("wait");
  });
});
