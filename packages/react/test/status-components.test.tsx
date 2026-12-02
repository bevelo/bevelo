import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { Alert } from "../src/alert";
import { AlertClosePart, AlertDescriptionPart, AlertIconPart, AlertRootPart, AlertTitlePart } from "../src/alert-parts";
import { AspectRatio } from "../src/aspect-ratio";
import { AspectRatioFramePart, AspectRatioRootPart } from "../src/aspect-ratio-parts";
import { Direction } from "../src/direction";
import { DirectionRootPart, DirectionSurfacePart } from "../src/direction-parts";
import { EmptyState } from "../src/empty-state";
import { EmptyStateActionPart, EmptyStateDescriptionPart, EmptyStateIconPart, EmptyStateRootPart, EmptyStateTitlePart } from "../src/empty-state-parts";
import { ErrorState } from "../src/error-state";
import { ErrorStateErrorPart, ErrorStateRetryPart, ErrorStateRootPart } from "../src/error-state-parts";
import { Image } from "../src/image";
import { ImageFallbackPart, ImageFramePart } from "../src/image-parts";
import { ImageRootPart, ImageSurfacePart } from "../src/image-parts";

let root: Root | undefined;
afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.innerHTML = "";
});

function mount(node: ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

function rerender(node: ReactElement): void {
  act(() => {
    root?.render(node);
  });
}

describe("Alert", () => {
  it("waits its turn for an informational note and interrupts for an urgent one", () => {
    const info = mount(createElement(Alert, { variant: "info" })).firstElementChild as HTMLElement;
    expect(info.getAttribute("role")).toBe("status");
    expect(info.getAttribute("aria-live")).toBe("polite");
    expect(info.getAttribute("data-slot")).toBe("alert");
    expect(info.getAttribute("data-variant")).toBe("info");
    const warning = mount(createElement(Alert, { variant: "warning" }))
      .firstElementChild as HTMLElement;
    expect(warning.getAttribute("role")).toBe("alert");
    expect(warning.getAttribute("aria-live")).toBe("assertive");
  });

  it("renders only the parts it was given, in reading order", () => {
    const bare = mount(createElement(Alert, null)).firstElementChild as HTMLElement;
    expect(bare.querySelector("[data-slot=alert-title]")).toBeNull();
    expect(bare.querySelector("[data-slot=alert-description]")).toBeNull();
    expect(bare.querySelector("[data-slot=alert-close]")).toBeNull();
    expect(bare.querySelector("[data-slot=content]")).not.toBeNull();

    const full = mount(
      createElement(Alert, { title: "Saved", description: "It is on disk." }),
    ).firstElementChild as HTMLElement;
    expect(full.querySelector("[data-slot=alert-title]")?.textContent).toBe("Saved");
    expect(full.querySelector("[data-slot=alert-description]")?.textContent).toBe(
      "It is on disk.",
    );
    const slots = Array.from(full.querySelectorAll("[data-slot]")).map((node) =>
      node.getAttribute("data-slot"),
    );
    expect(slots).toEqual(["alert-title", "alert-description", "content"]);
  });

  it("hides a leading icon and puts the host's content in the content part", () => {
    const host = mount(
      createElement(
        Alert,
        { leading: createElement("svg", { "data-icon": "check" }) },
        createElement("p", null, "Retrying."),
      ),
    );
    const icon = host.querySelector("[data-slot=alert-icon]");
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(icon?.querySelector("svg")).not.toBeNull();
    expect(host.querySelector("[data-slot=content]")?.textContent).toBe("Retrying.");
  });

  it("dismisses once from the close button and stays gone", () => {
    const onDismiss = vi.fn();
    const host = mount(createElement(Alert, { dismissible: true, onDismiss }));
    const alert = host.firstElementChild as HTMLElement;
    const close = host.querySelector<HTMLButtonElement>("[data-slot=alert-close]");
    expect(close?.getAttribute("aria-label")).toBe("Dismiss");
    expect(close?.querySelector("[aria-hidden=true]")?.textContent).toBe("\u00d7");
    act(() => {
      close?.click();
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(alert.hasAttribute("hidden")).toBe(true);
    expect(alert.getAttribute("data-state")).toBe("dismissed");
    act(() => {
      close?.click();
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("keeps a host close label and drops an empty one", () => {
    const custom = mount(
      createElement(Alert, { dismissible: true, closeLabel: "Close message" }),
    );
    expect(custom.querySelector("[data-slot=alert-close]")?.getAttribute("aria-label")).toBe(
      "Close message",
    );
    const nameless = mount(createElement(Alert, { dismissible: true, closeLabel: "" }));
    expect(nameless.querySelector("[data-slot=alert-close]")?.hasAttribute("aria-label")).toBe(
      false,
    );
  });

  it("forwards className and data-* to the alert element", () => {
    const host = mount(
      createElement(Alert, { className: "host-alert", "data-testid": "a" }),
    );
    const alert = host.querySelector("[data-testid=a]") as HTMLElement;
    expect(alert.classList.contains("host-alert")).toBe(true);
  });

  it("composes through AlertRootPart and its parts", () => {
    const host = mount(
      createElement(
        AlertRootPart,
        { title: "Heads up", dismissible: true },
        createElement(AlertIconPart, null, createElement("svg")),
        createElement(AlertTitlePart, null, "Heads up"),
        createElement(AlertDescriptionPart, null, "Something happened."),
        createElement(AlertClosePart, null, "close"),
      ),
    );
    expect(host.querySelector("[data-part=icon] svg")).not.toBeNull();
    expect(host.querySelector("[data-part=title]")?.textContent).toBe("Heads up");
    expect(host.querySelector("[data-part=description]")?.textContent).toBe("Something happened.");
    expect(host.querySelector("[data-part=close]")?.textContent).toBe("close");
    expect(host.querySelector("[data-slot=alert]")?.getAttribute("role")).toBe("status");
  });
});

describe("AspectRatio", () => {
  it("writes the ratio style and reports it", () => {
    const host = mount(createElement(AspectRatio, { ratio: 16 / 9 }));
    const frame = host.querySelector("[data-part=frame]") as HTMLElement;
    expect(frame.style.aspectRatio).toBe(String(16 / 9));
    expect(frame.getAttribute("data-ratio")).toBe(String(16 / 9));
    expect(frame.hasAttribute("data-unusable-ratio")).toBe(false);
  });

  it("drops the style for a ratio that cannot hold a box", () => {
    const host = mount(createElement(AspectRatio, { ratio: 0 }));
    const frame = host.querySelector("[data-part=frame]") as HTMLElement;
    expect(frame.style.aspectRatio).toBe("");
    expect(frame.hasAttribute("data-unusable-ratio")).toBe(true);
  });

  it("keeps the host's own style beside the ratio", () => {
    const host = mount(
      createElement(AspectRatio, { ratio: 2, style: { backgroundColor: "red" } }),
    );
    const frame = host.querySelector("[data-part=frame]") as HTMLElement;
    expect(frame.style.aspectRatio).toBe("2");
    expect(frame.style.backgroundColor).toBe("red");
  });

  it("renders the host's content in the content part", () => {
    const host = mount(createElement(AspectRatio, { ratio: 1 }, "inside"));
    expect(host.querySelector("[data-slot=content]")?.textContent).toBe("inside");
  });

  it("composes through AspectRatioRootPart and AspectRatioFramePart", () => {
    const host = mount(
      createElement(
        AspectRatioRootPart,
        { ratio: 3 },
        createElement(AspectRatioFramePart, { "data-testid": "f" }),
      ),
    );
    const frame = host.querySelector("[data-testid=f]") as HTMLElement;
    expect(frame.getAttribute("data-part")).toBe("frame");
    expect(frame.getAttribute("style")).toContain("aspect-ratio");
  });
});

describe("Direction", () => {
  it("puts the attribute where inheritance can read it", () => {
    const host = mount(createElement(Direction, { direction: "rtl" }, "مرحبا"));
    const provider = host.firstElementChild as HTMLElement;
    expect(provider.getAttribute("dir")).toBe("rtl");
    expect(provider.getAttribute("data-direction")).toBe("rtl");
    expect(provider.textContent).toBe("مرحبا");
  });

  it("defaults to ltr and follows a prop change", () => {
    const host = mount(createElement(Direction, null));
    expect((host.firstElementChild as HTMLElement).getAttribute("dir")).toBe("ltr");
    rerender(createElement(Direction, { direction: "rtl" }));
    expect((host.firstElementChild as HTMLElement).getAttribute("dir")).toBe("rtl");
  });

  it("composes through DirectionRootPart and DirectionSurfacePart", () => {
    const host = mount(
      createElement(DirectionRootPart, { direction: "rtl" }, createElement(DirectionSurfacePart, null)),
    );
    const parts = host.querySelectorAll("[dir=rtl]");
    expect(parts.length).toBeGreaterThan(0);
  });
});

describe("EmptyState", () => {
  it("renders a title as a heading and no description when there is none", () => {
    const host = mount(createElement(EmptyState, { title: "No projects" }));
    const title = host.querySelector("[data-slot=empty-state-title]");
    expect(title?.tagName).toBe("H2");
    expect(title?.textContent).toBe("No projects");
    expect(host.querySelector("[data-slot=empty-state-description]")).toBeNull();
  });

  it("takes a heading level from the host", () => {
    const host = mount(createElement(EmptyState, { headingLevel: 4 }));
    expect(host.querySelector("[data-slot=empty-state-title]")?.tagName).toBe("H4");
  });

  it("hides the illustration and is not a live region", () => {
    const host = mount(createElement(EmptyState, { icon: createElement("svg") }));
    expect(host.querySelector("[data-slot=empty-state-icon]")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    const root = host.firstElementChild as HTMLElement;
    expect(root.hasAttribute("role")).toBe(false);
    expect(root.hasAttribute("aria-live")).toBe(false);
  });

  it("renders its description, action and the host's content in reading order", () => {
    const host = mount(
      createElement(
        EmptyState,
        { description: "Create one to start.", action: createElement("button", null, "Open") },
        createElement("p", null, "Host content"),
      ),
    );
    expect(host.querySelector("[data-slot=empty-state-description]")?.textContent).toBe(
      "Create one to start.",
    );
    expect(host.querySelector("[data-slot=empty-state-action]")?.textContent).toBe("Open");
    expect(host.querySelector("[data-slot=content]")?.textContent).toBe("Host content");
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
    const host = mount(
      createElement(
        EmptyStateRootPart,
        { title: "Nothing", headingLevel: 3, action: ["go"] },
        createElement(EmptyStateIconPart, null, createElement("svg")),
        createElement(EmptyStateTitlePart, null, "Nothing"),
        createElement(EmptyStateDescriptionPart, null, "Yet."),
        createElement(EmptyStateActionPart, null, createElement("button", null, "Go")),
      ),
    );
    expect(host.querySelector("[data-part=title]")?.tagName).toBe("H3");
    expect(host.querySelector("[data-part=icon] svg")).not.toBeNull();
    expect(host.querySelector("[data-part=description]")?.textContent).toBe("Yet.");
    expect(host.querySelector("[data-part=action]")?.textContent).toBe("Go");
  });
});

describe("ErrorState", () => {
  it("announces itself assertively, unlike an empty state", () => {
    const host = mount(createElement(ErrorState, null));
    const root = host.firstElementChild as HTMLElement;
    expect(root.getAttribute("role")).toBe("alert");
    expect(root.getAttribute("aria-live")).toBe("assertive");
    expect(root.getAttribute("data-slot")).toBe("error-state");
  });

  it("renders the shared layout under its own parts", () => {
    const host = mount(
      createElement(ErrorState, { title: "Could not load", description: "Try later." }),
    );
    expect(host.querySelector("[data-slot=error-state-title]")?.textContent).toBe(
      "Could not load",
    );
    expect(host.querySelector("[data-slot=error-state-description]")?.textContent).toBe(
      "Try later.",
    );
  });

  it("renders no retry button until it can do something", () => {
    const host = mount(createElement(ErrorState, null));
    expect(host.querySelector("[data-slot=error-state-retry]")).toBeNull();
    expect(host.querySelector("[data-slot=error-state-action]")).toBeNull();
  });

  it("reports a retry and keeps the button's name from its label", () => {
    const onRetry = vi.fn();
    const host = mount(createElement(ErrorState, { onRetry, retryLabel: "Load again" }));
    const button = host.querySelector<HTMLButtonElement>("[data-slot=error-state-retry]");
    expect(button?.textContent).toBe("Load again");
    expect(button?.getAttribute("aria-label")).toBe("Load again");
    act(() => {
      button?.click();
    });
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("keeps further actions beside the retry in one action row", () => {
    const host = mount(
      createElement(ErrorState, {
        onRetry: () => {},
        action: createElement("a", { href: "/docs" }, "Docs"),
      }),
    );
    const action = host.querySelector("[data-slot=error-state-action]");
    expect(action?.querySelector("button")).not.toBeNull();
    expect(action?.querySelector("a")?.textContent).toBe("Docs");
  });

  it("composes through ErrorStateRootPart and its parts", () => {
    const onRetry = vi.fn();
    const host = mount(
      createElement(
        ErrorStateRootPart,
        { onRetry, retryLabel: "Again", title: "Failed" },
        createElement(ErrorStateRetryPart, null, "Again"),
        createElement(ErrorStateErrorPart, null),
      ),
    );
    expect(host.querySelector("[data-part=error]")?.getAttribute("role")).toBe("alert");
    const retry = host.querySelector<HTMLButtonElement>("[data-part=retry]");
    expect(retry?.textContent).toBe("Again");
    act(() => {
      retry?.click();
    });
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("Image", () => {
  it("renders a picture with its source, alternative and fetch policy", () => {
    const host = mount(
      createElement(Image, { src: "/a.png", alt: "A cat", srcset: "/a2.png 2x", sizes: "100px" }),
    );
    const img = host.querySelector("img") as HTMLImageElement;
    expect(img.getAttribute("src")).toBe("/a.png");
    expect(img.getAttribute("alt")).toBe("A cat");
    expect(img.getAttribute("srcset")).toBe("/a2.png 2x");
    expect(img.getAttribute("sizes")).toBe("100px");
    expect(img.getAttribute("loading")).toBe("lazy");
    expect(img.getAttribute("decoding")).toBe("async");
    const frame = host.querySelector("[data-part=frame]") as HTMLElement;
    expect(frame.getAttribute("data-state")).toBe("loading");
    expect(frame.hasAttribute("role")).toBe(false);
  });

  it("follows the load event the primitive binds to the img", () => {
    const onStatusChange = vi.fn();
    const host = mount(createElement(Image, { src: "/a.png", alt: "A cat", onStatusChange }));
    const img = host.querySelector("img") as HTMLImageElement;
    act(() => {
      img.dispatchEvent(new Event("load"));
    });
    expect(
      (host.querySelector("[data-part=frame]") as HTMLElement).getAttribute("data-state"),
    ).toBe("loaded");
    expect(onStatusChange).toHaveBeenCalledWith("loaded");
    act(() => {
      img.dispatchEvent(new Event("error"));
    });
    expect(onStatusChange).toHaveBeenCalledWith("error");
    expect(onStatusChange).toHaveBeenCalledTimes(2);
  });

  it("keeps the text alternative of a picture that has no source", () => {
    const host = mount(createElement(Image, { src: "", alt: "A cat" }));
    const frame = host.querySelector("[data-part=frame]") as HTMLElement;
    expect(frame.getAttribute("role")).toBe("img");
    expect(frame.getAttribute("aria-label")).toBe("A cat");
    expect(host.querySelector("img")).toBeNull();
    const fallback = host.querySelector("[data-slot=image-fallback]");
    expect(fallback?.textContent).toBe("A cat");
    expect(fallback?.getAttribute("aria-hidden")).toBe("true");
  });

  it("prefers the host's fallback content to the alt text", () => {
    const host = mount(
      createElement(Image, {
        src: "/bad.png",
        alt: "A cat",
        fallback: createElement("span", null, "broken"),
      }),
    );
    act(() => {
      (host.querySelector("img") as HTMLImageElement).dispatchEvent(new Event("error"));
    });
    const fallback = host.querySelector("[data-slot=image-fallback]");
    expect(fallback?.textContent).toBe("broken");
    expect(fallback?.querySelector("span")).not.toBeNull();
  });

  it("writes a frame only when both dimensions are usable", () => {
    const framed = mount(createElement(Image, { src: "/a.png", alt: "A", width: 800, height: 600 }));
    const frame = framed.querySelector("[data-part=frame]") as HTMLElement;
    expect(frame.style.aspectRatio).toBe("800 / 600");
    expect(framed.querySelector("img")?.getAttribute("width")).toBe("800");
    const half = mount(createElement(Image, { src: "/a.png", alt: "A", width: 800 }));
    expect((half.querySelector("[data-part=frame]") as HTMLElement).style.aspectRatio).toBe("");
    expect(half.querySelector("img")?.hasAttribute("width")).toBe(false);
  });

  it("lets a declared status correct the lifecycle", () => {
    const host = mount(createElement(Image, { src: "/a.png", alt: "A", status: "loaded" }));
    expect(
      (host.querySelector("[data-part=frame]") as HTMLElement).getAttribute("data-state"),
    ).toBe("loaded");
    expect(host.querySelector("img")).not.toBeNull();
  });

  it("composes through ImageRootPart and its parts", () => {
    const host = mount(
      createElement(
        ImageRootPart,
        { src: "", alt: "Missing", status: "error" },
        createElement(ImageFramePart, null),
        createElement(ImageSurfacePart, null),
        createElement(ImageFallbackPart, null, "No picture"),
      ),
    );
    expect(host.querySelector("[data-part=frame]")).not.toBeNull();
    // The img part is omitted while the picture failed; the fallback is not.
    expect(host.querySelector("[data-part=image]")).toBeNull();
    expect(host.querySelector("[data-part=fallback]")?.textContent).toBe("No picture");
  });
});
