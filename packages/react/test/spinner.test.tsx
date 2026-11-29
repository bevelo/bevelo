// The React spinner, on the headless primitive: one status region, one silent
// ring, and the host's channels on the element itself.

import { act } from "react";
import type { ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { Spinner } from "../src/spinner";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: ReturnType<typeof createRoot> | undefined;

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.innerHTML = "";
});

function render(node: ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

describe("Spinner", () => {
  it("renders one element announcing a polite wait", () => {
    const host = render(<Spinner />);
    expect(host.children.length).toBe(1);
    const spinner = host.firstElementChild as HTMLElement;
    expect(spinner.tagName).toBe("SPAN");
    expect(spinner.getAttribute("data-slot")).toBe("spinner");
    expect(spinner.getAttribute("role")).toBe("status");
    expect(spinner.getAttribute("aria-label")).toBe("Loading");
    expect(spinner.getAttribute("data-size")).toBe("md");
  });

  it("keeps the ring out of the accessibility tree", () => {
    const host = render(<Spinner />);
    const ring = host.querySelector<HTMLElement>("[data-slot=spinner-ring]");
    expect(ring?.getAttribute("aria-hidden")).toBe("true");
    expect(ring?.getAttribute("data-part")).toBe("ring");
    expect(ring?.textContent).toBe("");
  });

  it("goes silent when decorative", () => {
    const host = render(<Spinner decorative size="lg" />);
    const spinner = host.firstElementChild as HTMLElement;
    expect(spinner.hasAttribute("role")).toBe(false);
    expect(spinner.hasAttribute("aria-label")).toBe(false);
    expect(spinner.getAttribute("aria-hidden")).toBe("true");
    expect(spinner.getAttribute("data-decorative")).toBe("");
    expect(spinner.getAttribute("data-size")).toBe("lg");
  });

  it("treats an empty label as decorative", () => {
    const host = render(<Spinner label="" />);
    const spinner = host.firstElementChild as HTMLElement;
    expect(spinner.hasAttribute("role")).toBe(false);
    expect(spinner.getAttribute("aria-hidden")).toBe("true");
  });

  it("follows the size and label through a rerender", () => {
    const host = render(<Spinner size="sm" />);
    expect((host.firstElementChild as HTMLElement).getAttribute("data-size")).toBe("sm");
    act(() => {
      root?.render(<Spinner size="sm" label="Saving" />);
    });
    expect((host.firstElementChild as HTMLElement).getAttribute("aria-label")).toBe("Saving");
  });

  it("forwards the host's channels to the element", () => {
    const host = render(
      <Spinner className="host-spinner" data-testid="s" data-kind="wait" />,
    );
    const spinner = host.firstElementChild as HTMLElement;
    expect(spinner.classList.contains("host-spinner")).toBe(true);
    expect(spinner.getAttribute("data-testid")).toBe("s");
    expect(spinner.getAttribute("data-kind")).toBe("wait");
  });

  it("renders the status and the ring on the server", () => {
    const markup = renderToString(<Spinner label="Loading results" />);
    expect(markup).toContain('role="status"');
    expect(markup).toContain('aria-label="Loading results"');
    expect(markup).toContain('data-slot="spinner-ring"');
    expect(markup).toContain('aria-hidden="true"');
  });
});
