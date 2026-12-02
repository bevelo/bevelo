// The six status/layout/error components on the Solid headless path.
//
// Each one's attributes, ARIA, listener binding and part composition are
// asserted against the DOM Solid renders — the primitive's own element, no
// adapter container — so a change that moves the markup or drops a listener
// fails here.

import type { JSX } from "solid-js";
import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Alert } from "../src/alert";
import {
  AlertClosePart,
  AlertDescriptionPart,
  AlertIconPart,
  AlertRootPart,
  AlertTitlePart,
} from "../src/alert-parts";
import { AspectRatio } from "../src/aspect-ratio";
import { AspectRatioFramePart, AspectRatioRootPart } from "../src/aspect-ratio-parts";
import { Direction } from "../src/direction";
import { DirectionRootPart, DirectionSurfacePart } from "../src/direction-parts";
import {
  EmptyState,
} from "../src/empty-state";
import {
  EmptyStateActionPart,
  EmptyStateDescriptionPart,
  EmptyStateIconPart,
  EmptyStateRootPart,
  EmptyStateTitlePart,
} from "../src/empty-state-parts";
import { ErrorState } from "../src/error-state";
import { ErrorStateErrorPart, ErrorStateRetryPart, ErrorStateRootPart } from "../src/error-state-parts";
import { Image } from "../src/image";
import { ImageFallbackPart, ImageFramePart, ImageRootPart, ImageSurfacePart } from "../src/image-parts";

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

function query(root: ParentNode, selector: string): HTMLElement {
  const element = root.querySelector<HTMLElement>(selector);
  if (element === null) {
    throw new Error(`expected to find \`${selector}\` inside the container`);
  }
  return element;
}

describe("Alert on Solid", () => {
  it("waits its turn for an informational note and interrupts for an urgent one", () => {
    const info = renderView(() => <Alert variant="info" />);
    const alert = info.firstElementChild as HTMLElement;
    expect(alert.getAttribute("role")).toBe("status");
    expect(alert.getAttribute("aria-live")).toBe("polite");
    expect(alert.getAttribute("data-variant")).toBe("info");
    const warning = renderView(() => <Alert variant="destructive" />).firstElementChild as HTMLElement;
    expect(warning.getAttribute("role")).toBe("alert");
    expect(warning.getAttribute("aria-live")).toBe("assertive");
  });

  it("renders the parts the options ask for, in reading order", () => {
    const host = renderView(() => (
      <Alert
        title="Saved"
        description="It is on disk."
        leading={<svg />}
        dismissible
      >
        <p>Retrying.</p>
      </Alert>
    ));
    const alert = host.firstElementChild as HTMLElement;
    expect(query(alert, "[data-slot=alert-icon]").getAttribute("aria-hidden")).toBe("true");
    expect(query(alert, "[data-slot=alert-title]").textContent).toBe("Saved");
    expect(query(alert, "[data-slot=alert-description]").textContent).toBe("It is on disk.");
    expect(query(alert, "[data-slot=content]").textContent).toBe("Retrying.");
    expect(query(alert, "[data-slot=alert-close]").getAttribute("aria-label")).toBe("Dismiss");
    const slots = Array.from(alert.querySelectorAll("[data-slot]")).map((node) =>
      node.getAttribute("data-slot"),
    );
    expect(slots).toEqual([
      "alert-icon",
      "alert-title",
      "alert-description",
      "content",
      "alert-close",
    ]);
  });

  it("omits the parts it was not asked for", () => {
    const alert = renderView(() => <Alert />).firstElementChild as HTMLElement;
    expect(alert.querySelector("[data-slot=alert-icon]")).toBeNull();
    expect(alert.querySelector("[data-slot=alert-title]")).toBeNull();
    expect(alert.querySelector("[data-slot=alert-description]")).toBeNull();
    expect(alert.querySelector("[data-slot=alert-close]")).toBeNull();
  });

  it("dismisses once from the close button and stays gone", () => {
    const onDismiss = vi.fn();
    const host = renderView(() => <Alert dismissible onDismiss={onDismiss} />);
    const alert = host.firstElementChild as HTMLElement;
    const close = query(alert, "[data-slot=alert-close]");
    expect(close.querySelector("[aria-hidden=true]")?.textContent).toBe("\u00d7");
    close.click();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(alert.hasAttribute("hidden")).toBe(true);
    expect(alert.getAttribute("data-state")).toBe("dismissed");
    close.click();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("forwards class and data-* to the alert element", () => {
    const host = renderView(() => <Alert class="host-alert" data-testid="a" />);
    const alert = query(host, "[data-testid=a]");
    expect(alert.classList.contains("host-alert")).toBe(true);
  });

  it("composes through AlertRootPart and its parts", () => {
    const host = renderView(() => (
      <AlertRootPart title="Heads up" dismissible>
        <AlertIconPart>
          <svg />
        </AlertIconPart>
        <AlertTitlePart>Heads up</AlertTitlePart>
        <AlertDescriptionPart>Something happened.</AlertDescriptionPart>
        <AlertClosePart>close</AlertClosePart>
      </AlertRootPart>
    ));
    expect(host.querySelector("[data-part=icon] svg")).not.toBeNull();
    expect(query(host, "[data-part=title]").textContent).toBe("Heads up");
    expect(query(host, "[data-part=description]").textContent).toBe("Something happened.");
    expect(query(host, "[data-part=close]").textContent).toBe("close");
  });
});

describe("AspectRatio on Solid", () => {
  it("writes the ratio style and reports it", () => {
    const host = renderView(() => <AspectRatio ratio={16 / 9} />);
    const frame = query(host, "[data-part=frame]");
    expect(frame.getAttribute("style")).toContain("aspect-ratio");
    expect(frame.getAttribute("data-ratio")).toBe(String(16 / 9));
  });

  it("drops the style for a ratio that cannot hold a box", () => {
    const host = renderView(() => <AspectRatio ratio={0} />);
    expect(query(host, "[data-part=frame]").hasAttribute("data-unusable-ratio")).toBe(true);
  });

  it("renders the host's content in the content part", () => {
    const host = renderView(() => <AspectRatio ratio={1}>inside</AspectRatio>);
    expect(query(host, "[data-slot=content]").textContent).toBe("inside");
  });

  it("composes through AspectRatioRootPart and AspectRatioFramePart", () => {
    const host = renderView(() => (
      <AspectRatioRootPart ratio={3}>
        <AspectRatioFramePart data-testid="f" />
      </AspectRatioRootPart>
    ));
    expect(query(host, "[data-testid=f]").getAttribute("data-part")).toBe("frame");
  });
});

describe("Direction on Solid", () => {
  it("puts the attribute where inheritance can read it", () => {
    const host = renderView(() => <Direction direction="rtl">مرحبا</Direction>);
    const provider = host.firstElementChild as HTMLElement;
    expect(provider.getAttribute("dir")).toBe("rtl");
    expect(provider.getAttribute("data-direction")).toBe("rtl");
    expect(provider.textContent).toBe("مرحبا");
  });

  it("defaults to ltr", () => {
    const host = renderView(() => <Direction />);
    expect((host.firstElementChild as HTMLElement).getAttribute("dir")).toBe("ltr");
  });

  it("composes through DirectionRootPart and DirectionSurfacePart", () => {
    const host = renderView(() => (
      <DirectionRootPart direction="rtl">
        <DirectionSurfacePart />
      </DirectionRootPart>
    ));
    expect(host.querySelectorAll("[dir=rtl]").length).toBeGreaterThan(0);
  });
});

describe("EmptyState on Solid", () => {
  it("renders a title as a heading and takes the level from the host", () => {
    const host = renderView(() => <EmptyState title="No projects" headingLevel={4} />);
    const title = query(host, "[data-slot=empty-state-title]");
    expect(title.tagName).toBe("H4");
    expect(title.textContent).toBe("No projects");
    expect(host.querySelector("[data-slot=empty-state-description]")).toBeNull();
  });

  it("is not a live region and hides the illustration", () => {
    const host = renderView(() => <EmptyState icon={<svg />} />);
    const root = host.firstElementChild as HTMLElement;
    expect(root.hasAttribute("role")).toBe(false);
    expect(root.hasAttribute("aria-live")).toBe(false);
    expect(query(host, "[data-slot=empty-state-icon]").getAttribute("aria-hidden")).toBe("true");
  });

  it("renders description, action and host content in reading order", () => {
    const host = renderView(() => (
      <EmptyState description="Create one to start." action={<button>Open</button>}>
        <p>Host content</p>
      </EmptyState>
    ));
    expect(query(host, "[data-slot=empty-state-description]").textContent).toBe(
      "Create one to start.",
    );
    expect(query(host, "[data-slot=empty-state-action]").textContent).toBe("Open");
    expect(query(host, "[data-slot=content]").textContent).toBe("Host content");
    const slots = Array.from(host.querySelectorAll("[data-slot]")).map((node) =>
      node.getAttribute("data-slot"),
    );
    expect(slots).toEqual([
      "empty-state",
      "empty-state-title",
      "content",
      "empty-state-description",
      "empty-state-action",
    ]);
  });

  it("composes through EmptyStateRootPart and its parts", () => {
    const host = renderView(() => (
      <EmptyStateRootPart title="Nothing" headingLevel={3}>
        <EmptyStateIconPart>
          <svg />
        </EmptyStateIconPart>
        <EmptyStateTitlePart>Nothing</EmptyStateTitlePart>
        <EmptyStateDescriptionPart>Yet.</EmptyStateDescriptionPart>
        <EmptyStateActionPart>
          <button>Go</button>
        </EmptyStateActionPart>
      </EmptyStateRootPart>
    ));
    expect(query(host, "[data-part=title]").tagName).toBe("H3");
    expect(host.querySelector("[data-part=icon] svg")).not.toBeNull();
    expect(query(host, "[data-part=description]").textContent).toBe("Yet.");
    expect(query(host, "[data-part=action]").textContent).toBe("Go");
  });
});

describe("ErrorState on Solid", () => {
  it("announces itself assertively", () => {
    const root = renderView(() => <ErrorState />).firstElementChild as HTMLElement;
    expect(root.getAttribute("role")).toBe("alert");
    expect(root.getAttribute("aria-live")).toBe("assertive");
    expect(root.getAttribute("data-slot")).toBe("error-state");
  });

  it("renders the shared layout under its own parts", () => {
    const host = renderView(() => (
      <ErrorState title="Could not load" description="Try later." />
    ));
    expect(query(host, "[data-slot=error-state-title]").textContent).toBe("Could not load");
    expect(query(host, "[data-slot=error-state-description]").textContent).toBe("Try later.");
  });

  it("renders no retry until it can do something", () => {
    const host = renderView(() => <ErrorState />);
    expect(host.querySelector("[data-slot=error-state-retry]")).toBeNull();
    expect(host.querySelector("[data-slot=error-state-action]")).toBeNull();
  });

  it("reports a retry and keeps the button's name from its label", () => {
    const onRetry = vi.fn();
    const host = renderView(() => <ErrorState onRetry={onRetry} retryLabel="Load again" />);
    const button = query(host, "[data-slot=error-state-retry]");
    expect(button.textContent).toBe("Load again");
    expect(button.getAttribute("aria-label")).toBe("Load again");
    button.click();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("keeps further actions beside the retry in one action row", () => {
    const host = renderView(() => (
      <ErrorState onRetry={() => {}} action={<a href="/docs">Docs</a>} />
    ));
    const action = query(host, "[data-slot=error-state-action]");
    expect(action.querySelector("button")).not.toBeNull();
    expect(action.querySelector("a")?.textContent).toBe("Docs");
  });

  it("composes through ErrorStateRootPart and its parts", () => {
    const onRetry = vi.fn();
    const host = renderView(() => (
      <ErrorStateRootPart onRetry={onRetry} retryLabel="Again" title="Failed">
        <ErrorStateRetryPart>Again</ErrorStateRetryPart>
        <ErrorStateErrorPart />
      </ErrorStateRootPart>
    ));
    expect(query(host, "[data-part=error]").getAttribute("role")).toBe("alert");
    const retry = query(host, "[data-part=retry]");
    expect(retry.textContent).toBe("Again");
    retry.click();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("Image on Solid", () => {
  it("renders a picture with its source, alternative and fetch policy", () => {
    const host = renderView(() => (
      <Image src="/a.png" alt="A cat" srcset="/a2.png 2x" sizes="100px" />
    ));
    const img = query(host, "img");
    expect(img.getAttribute("src")).toBe("/a.png");
    expect(img.getAttribute("alt")).toBe("A cat");
    expect(img.getAttribute("srcset")).toBe("/a2.png 2x");
    expect(img.getAttribute("sizes")).toBe("100px");
    expect(img.getAttribute("loading")).toBe("lazy");
    expect(img.getAttribute("decoding")).toBe("async");
    expect(query(host, "[data-part=frame]").getAttribute("data-state")).toBe("loading");
  });

  it("follows the load and error listeners the primitive binds to the img", () => {
    const onStatusChange = vi.fn();
    const host = renderView(() => (
      <Image src="/a.png" alt="A cat" onStatusChange={onStatusChange} />
    ));
    const img = query(host, "img");
    img.dispatchEvent(new Event("load"));
    expect(query(host, "[data-part=frame]").getAttribute("data-state")).toBe("loaded");
    expect(onStatusChange).toHaveBeenCalledWith("loaded");
    img.dispatchEvent(new Event("error"));
    expect(onStatusChange).toHaveBeenCalledWith("error");
    expect(onStatusChange).toHaveBeenCalledTimes(2);
  });

  it("keeps the text alternative of a picture that has no source", () => {
    const host = renderView(() => <Image src="" alt="A cat" />);
    const frame = query(host, "[data-part=frame]");
    expect(frame.getAttribute("role")).toBe("img");
    expect(frame.getAttribute("aria-label")).toBe("A cat");
    expect(host.querySelector("img")).toBeNull();
    const fallback = query(host, "[data-slot=image-fallback]");
    expect(fallback.textContent).toBe("A cat");
    expect(fallback.getAttribute("aria-hidden")).toBe("true");
  });

  it("prefers the host's fallback content to the alt text", () => {
    const host = renderView(() => (
      <Image src="/bad.png" alt="A cat" fallback={<span>broken</span>} />
    ));
    query(host, "img").dispatchEvent(new Event("error"));
    const fallback = query(host, "[data-slot=image-fallback]");
    expect(fallback.textContent).toBe("broken");
    expect(fallback.querySelector("span")).not.toBeNull();
  });

  it("writes a frame only when both dimensions are usable", () => {
    const framed = renderView(() => <Image src="/a.png" alt="A" width={800} height={600} />);
    expect(query(framed, "[data-part=frame]").style.aspectRatio).toBe("800 / 600");
    expect(query(framed, "img").getAttribute("width")).toBe("800");
    const half = renderView(() => <Image src="/a.png" alt="A" width={800} />);
    expect(query(half, "[data-part=frame]").style.aspectRatio).toBe("");
  });

  it("lets a declared status correct the lifecycle", () => {
    const host = renderView(() => <Image src="/a.png" alt="A" status="loaded" />);
    expect(query(host, "[data-part=frame]").getAttribute("data-state")).toBe("loaded");
    expect(host.querySelector("img")).not.toBeNull();
  });

  it("follows a changing source", () => {
    const [src, setSrc] = createSignal("/a.png");
    const host = renderView(() => <Image src={src()} alt="A" />);
    expect(query(host, "img").getAttribute("src")).toBe("/a.png");
    setSrc("/b.png");
    expect(query(host, "img").getAttribute("src")).toBe("/b.png");
    expect(query(host, "[data-part=frame]").getAttribute("data-state")).toBe("loading");
  });

  it("composes through ImageRootPart and its parts", () => {
    const host = renderView(() => (
      <ImageRootPart src="" alt="Missing" status="error">
        <ImageFramePart />
        <ImageSurfacePart />
        <ImageFallbackPart>No picture</ImageFallbackPart>
      </ImageRootPart>
    ));
    expect(host.querySelector("[data-part=frame]")).not.toBeNull();
    expect(host.querySelector("[data-part=image]")).toBeNull();
    expect(query(host, "[data-part=fallback]").textContent).toBe("No picture");
  });
});
