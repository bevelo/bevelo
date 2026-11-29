import { describe, expect, it, vi } from "vite-plus/test";
import { alertPrimitive } from "../src/primitives/alert";
import { aspectRatioPrimitive, usableRatio } from "../src/primitives/aspect-ratio";
import { directionPrimitive } from "../src/primitives/direction";
import { emptyStatePrimitive, statusHeadingTag } from "../src/primitives/empty-state";
import { errorStatePrimitive } from "../src/primitives/error-state";
import { imagePrimitive } from "../src/primitives/image";

describe("alertPrimitive", () => {
  it("waits its turn for an informational note and interrupts for an urgent one", () => {
    const info = alertPrimitive({ variant: "info" }).part("root");
    expect(info?.attrs["role"]).toBe("status");
    expect(info?.attrs["aria-live"]).toBe("polite");
    for (const variant of ["warning", "destructive"] as const) {
      const urgent = alertPrimitive({ variant }).part("root");
      expect(urgent?.attrs["role"]).toBe("alert");
      expect(urgent?.attrs["aria-live"]).toBe("assertive");
    }
  });

  it("exposes the content parts and the close control the options ask for", () => {
    // A content part has no option-driven presence: a composition host that
    // renders AlertTitle wants it, and the wrapper omits the parts it should not
    // show. The close control is the exception.
    const bare = alertPrimitive({});
    expect(bare.part("title")?.attrs["data-slot"]).toBe("alert-title");
    expect(bare.part("description")?.attrs["data-slot"]).toBe("alert-description");
    expect(bare.part("icon")?.attrs["aria-hidden"]).toBe("true");
    expect(bare.part("close")).toBeUndefined();
    // The content part is always there: it is where the adapter puts the host's
    // nodes, and the default chrome does not own them.
    expect(bare.part("content")?.attrs["data-slot"]).toBe("content");
    const full = alertPrimitive({ dismissible: true, title: "Saved" });
    expect(full.part("close")?.attrs["aria-label"]).toBe("Dismiss");
  });

  it("dismisses once from the close part and stays dismissed", () => {
    const onDismiss = vi.fn();
    const instance = alertPrimitive({ dismissible: true, onDismiss });
    const close = instance.part("close");
    (close?.on["click"] as (event: Event) => void)(new Event("click"));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(instance.api.dismissed).toBe(true);
    const root = instance.part("root");
    expect(root?.attrs["hidden"]).toBe(true);
    expect(root?.attrs["data-state"]).toBe("dismissed");
    (close?.on["click"] as (event: Event) => void)(new Event("click"));
    instance.api.dismiss();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("dismisses from the api when no close part was rendered", () => {
    const onDismiss = vi.fn();
    const instance = alertPrimitive({ onDismiss });
    expect(instance.part("close")).toBeUndefined();
    instance.api.dismiss();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(instance.part("root")?.attrs["hidden"]).toBe(true);
  });

  it("keeps a host-provided close label and drops an empty one", () => {
    expect(alertPrimitive({ dismissible: true, closeLabel: "Close message" }).part("close")?.attrs[
      "aria-label"
    ]).toBe("Close message");
    expect(
      alertPrimitive({ dismissible: true, closeLabel: "" }).part("close")?.attrs["aria-label"],
    ).toBeUndefined();
  });

  it("does not report twice when the variant changes after dismissal", () => {
    const onDismiss = vi.fn();
    const instance = alertPrimitive({ variant: "info", onDismiss });
    instance.api.dismiss();
    instance.update({ variant: "destructive" });
    expect(instance.part("root")?.attrs["role"]).toBe("alert");
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe("aspectRatioPrimitive", () => {
  it("accepts the ratios a frame can hold and refuses the rest", () => {
    expect(usableRatio(1)).toBe(true);
    expect(usableRatio(0)).toBe(false);
    expect(usableRatio(-1)).toBe(false);
    expect(usableRatio(Number.NaN)).toBe(false);
    expect(usableRatio(Number.POSITIVE_INFINITY)).toBe(false);
  });

  it("writes the ratio CSS takes and reports it", () => {
    const frame = aspectRatioPrimitive({ ratio: 1.7777 }).part("root");
    expect(frame?.attrs["style"]).toBe("aspect-ratio: 1.7777");
    expect(frame?.attrs["data-ratio"]).toBe("1.7777");
    expect(frame?.attrs["data-unusable-ratio"]).toBeUndefined();
    expect(frame?.attrs["data-part"]).toBe("frame");
  });

  it("writes no style for a ratio that cannot hold a box", () => {
    const frame = aspectRatioPrimitive({ ratio: 0 }).part("root");
    expect(frame?.attrs["style"]).toBeUndefined();
    expect(frame?.attrs["data-ratio"]).toBeUndefined();
    expect(frame?.attrs["data-unusable-ratio"]).toBe("");
  });

  it("re-renders from a usable ratio to an unusable one and back", () => {
    const instance = aspectRatioPrimitive({ ratio: 2 });
    instance.update({ ratio: -3 });
    expect(instance.part("root")?.attrs["style"]).toBeUndefined();
    instance.update({ ratio: 2 });
    expect(instance.part("root")?.attrs["style"]).toBe("aspect-ratio: 2");
  });

  it("names the same element root and frame", () => {
    const instance = aspectRatioPrimitive({ ratio: 3 });
    expect(instance.part("frame")?.attrs).toEqual(instance.part("root")?.attrs);
    expect(instance.part("content")?.attrs["data-slot"]).toBe("content");
  });
});

describe("directionPrimitive", () => {
  it("puts the attribute where inheritance can read it", () => {
    const instance = directionPrimitive({ direction: "rtl" });
    const root = instance.part("root");
    expect(root?.attrs["dir"]).toBe("rtl");
    expect(root?.attrs["data-direction"]).toBe("rtl");
    expect(root?.attrs["data-slot"]).toBe("direction");
    expect(instance.api.direction()).toBe("rtl");
    expect(instance.api.isRtl()).toBe(true);
  });

  it("defaults to ltr and flips when the option changes", () => {
    const instance = directionPrimitive({});
    expect(instance.part("root")?.attrs["dir"]).toBe("ltr");
    expect(instance.api.isRtl()).toBe(false);
    instance.update({ direction: "rtl" });
    expect(instance.part("root")?.attrs["dir"]).toBe("rtl");
    expect(instance.api.isRtl()).toBe(true);
  });

  it("names the same element root and direction", () => {
    const instance = directionPrimitive({ direction: "rtl" });
    expect(instance.part("direction")?.attrs).toEqual(instance.part("root")?.attrs);
  });
});

describe("statusHeadingTag", () => {
  it("clamps a level into the ones a document has", () => {
    expect(statusHeadingTag(0)).toBe("h1");
    expect(statusHeadingTag(-2)).toBe("h1");
    expect(statusHeadingTag(2.9)).toBe("h2");
    expect(statusHeadingTag(7)).toBe("h6");
    expect(statusHeadingTag(Number.NaN)).toBe("h2");
  });
});

describe("emptyStatePrimitive", () => {
  it("exposes the title as a heading and the description under its own part", () => {
    const instance = emptyStatePrimitive({});
    const title = instance.part("title");
    expect(title?.tag).toBe("h2");
    expect(title?.attrs["data-slot"]).toBe("empty-state-title");
    expect(instance.part("description")?.tag).toBe("p");
    expect(instance.part("description")?.attrs["data-slot"]).toBe("empty-state-description");
  });

  it("takes a heading level from the host", () => {
    expect(emptyStatePrimitive({ headingLevel: 4 }).part("title")?.tag).toBe("h4");
  });

  it("hides the illustration from the accessibility tree", () => {
    const icon = emptyStatePrimitive({ icon: ["svg"] }).part("icon");
    expect(icon?.attrs["aria-hidden"]).toBe("true");
    expect(icon?.attrs["data-slot"]).toBe("empty-state-icon");
  });

  it("is not a live region: it is there when the page paints", () => {
    const root = emptyStatePrimitive({}).part("root");
    expect(root?.attrs["role"]).toBeUndefined();
    expect(root?.attrs["aria-live"]).toBeUndefined();
    expect(root?.attrs["data-part"]).toBe("empty");
  });

  it("renders its description, actions and a content slot", () => {
    const instance = emptyStatePrimitive({
      description: "Create one to start.",
      action: ["Open"],
    });
    expect(instance.part("description")?.tag).toBe("p");
    expect(instance.part("action")?.attrs["data-slot"]).toBe("empty-state-action");
    expect(instance.part("content")?.attrs["data-slot"]).toBe("content");
  });

  it("names the same element root and empty", () => {
    const instance = emptyStatePrimitive({});
    expect(instance.part("empty")?.attrs).toEqual(instance.part("root")?.attrs);
  });
});

describe("errorStatePrimitive", () => {
  it("announces itself assertively, unlike an empty state", () => {
    const root = errorStatePrimitive({}).part("root");
    expect(root?.attrs["role"]).toBe("alert");
    expect(root?.attrs["aria-live"]).toBe("assertive");
    expect(root?.attrs["data-slot"]).toBe("error-state");
    expect(root?.attrs["data-part"]).toBe("error");
    expect(errorStatePrimitive({}).part("error")?.attrs).toEqual(root?.attrs);
  });

  it("renders the shared layout under its own parts", () => {
    const instance = errorStatePrimitive({ title: "Could not load", description: "Try later." });
    expect(instance.part("title")?.attrs["data-slot"]).toBe("error-state-title");
    expect(instance.part("description")?.attrs["data-slot"]).toBe("error-state-description");
  });

  it("renders no retry button until it can do something", () => {
    const instance = errorStatePrimitive({});
    expect(instance.part("retry")).toBeUndefined();
    // The action row is a content part the adapter places; its presence is the
    // wrapper's decision, not the primitive's.
    expect(instance.part("action")?.attrs["data-slot"]).toBe("error-state-action");
  });

  it("reports a retry from its own part and keeps the button's name from its label", () => {
    const onRetry = vi.fn();
    const instance = errorStatePrimitive({ onRetry, retryLabel: "Load again" });
    const retry = instance.part("retry");
    expect(retry?.tag).toBe("button");
    expect(retry?.attrs["aria-label"]).toBe("Load again");
    (retry?.on["click"] as (event: Event) => void)(new Event("click"));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("does not label the retry twice when the label is empty", () => {
    const retry = errorStatePrimitive({ onRetry: () => {}, retryLabel: "" }).part("retry");
    expect(retry?.attrs["aria-label"]).toBeUndefined();
  });

  it("keeps the retry and further actions in the one action part", () => {
    const retryOnly = errorStatePrimitive({ onRetry: () => {} });
    expect(retryOnly.part("action")?.attrs["data-slot"]).toBe("error-state-action");
    expect(retryOnly.part("action")?.tag).toBe("div");
    const withAction = errorStatePrimitive({ action: ["Docs"] });
    expect(withAction.part("retry")).toBeUndefined();
    expect(withAction.part("action")?.attrs["data-slot"]).toBe("error-state-action");
  });

  it("reads the current retry handler rather than one captured at setup", () => {
    const first = vi.fn();
    const second = vi.fn();
    const instance = errorStatePrimitive({ onRetry: first });
    (instance.part("retry")?.on["click"] as (event: Event) => void)(new Event("click"));
    instance.update({ onRetry: second });
    (instance.part("retry")?.on["click"] as (event: Event) => void)(new Event("click"));
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });
});

describe("imagePrimitive", () => {
  it("renders a picture with its source, alternative and fetch policy", () => {
    const instance = imagePrimitive({
      src: "/a.png",
      alt: "A cat",
      srcset: "/a2.png 2x",
      sizes: "100px",
    });
    const img = instance.part("image");
    expect(img?.tag).toBe("img");
    expect(img?.attrs["src"]).toBe("/a.png");
    expect(img?.attrs["alt"]).toBe("A cat");
    expect(img?.attrs["srcset"]).toBe("/a2.png 2x");
    expect(img?.attrs["sizes"]).toBe("100px");
    expect(img?.attrs["loading"]).toBe("lazy");
    expect(img?.attrs["decoding"]).toBe("async");
    expect(instance.part("root")?.attrs["data-state"]).toBe("loading");
    expect(instance.part("root")?.attrs["role"]).toBeUndefined();
    expect(instance.part("fallback")).toBeUndefined();
  });

  it("follows the load and error listeners exactly once", () => {
    const onStatusChange = vi.fn();
    const instance = imagePrimitive({ src: "/a.png", alt: "A cat", onStatusChange });
    const img = instance.part("image");
    (img?.on["load"] as (event: Event) => void)(new Event("load"));
    expect(instance.api.status).toBe("loaded");
    expect(instance.part("root")?.attrs["data-state"]).toBe("loaded");
    expect(onStatusChange).toHaveBeenCalledWith("loaded");
    (instance.part("image")?.on["error"] as (event: Event) => void)(new Event("error"));
    expect(instance.api.status).toBe("error");
    expect(onStatusChange).toHaveBeenCalledWith("error");
    expect(onStatusChange).toHaveBeenCalledTimes(2);
  });

  it("keeps a failed picture failed even if a stale load arrives", () => {
    const instance = imagePrimitive({ src: "/a.png", alt: "A cat" });
    (instance.part("image")?.on["error"] as (event: Event) => void)(new Event("error"));
    (instance.part("fallback")?.on["load"] as ((event: Event) => void) | undefined)?.(
      new Event("load"),
    );
    instance.api.loaded();
    expect(instance.api.status).toBe("error");
  });

  it("keeps the text alternative of a picture that failed", () => {
    const instance = imagePrimitive({ src: "", alt: "A cat" });
    const root = instance.part("root");
    expect(root?.attrs["role"]).toBe("img");
    expect(root?.attrs["aria-label"]).toBe("A cat");
    expect(instance.part("image")).toBeUndefined();
    const fallback = instance.part("fallback");
    expect(fallback?.tag).toBe("span");
    expect(fallback?.attrs["data-slot"]).toBe("image-fallback");
    expect(fallback?.attrs["aria-hidden"]).toBe("true");
  });

  it("lets a declared status correct the lifecycle, and a new source restart it", () => {
    const instance = imagePrimitive({ src: "/a.png", alt: "A" });
    (instance.part("image")?.on["error"] as (event: Event) => void)(new Event("error"));
    expect(instance.api.status).toBe("error");
    instance.update({ src: "/b.png", alt: "A", status: "loaded" });
    expect(instance.api.status).toBe("loaded");
    instance.update({ src: "/c.png", alt: "A" });
    expect(instance.api.status).toBe("loading");
    expect(instance.part("image")?.attrs["src"]).toBe("/c.png");
  });

  it("writes a frame only when both dimensions are usable", () => {
    const framed = imagePrimitive({ src: "/a.png", alt: "A", width: 800, height: 600 });
    expect(framed.part("root")?.attrs["style"]).toBe("aspect-ratio: 800 / 600");
    expect(framed.part("image")?.attrs["width"]).toBe(800);
    const half = imagePrimitive({ src: "/a.png", alt: "A", width: 800 });
    expect(half.part("root")?.attrs["style"]).toBeUndefined();
    expect(half.part("image")?.attrs["width"]).toBeUndefined();
  });

  it("carries the fit and the eager fetch when asked", () => {
    const instance = imagePrimitive({ src: "/a.png", alt: "A", fit: "contain", loading: false });
    expect(instance.part("root")?.attrs["data-fit"]).toBe("contain");
    expect(instance.part("image")?.attrs["style"]).toContain("object-fit: contain");
    expect(instance.part("image")?.attrs["loading"]).toBe("eager");
  });

  it("names the same element root and frame", () => {
    const instance = imagePrimitive({ src: "/a.png" });
    expect(instance.part("frame")?.attrs).toEqual(instance.part("root")?.attrs);
    expect(instance.part("root")?.attrs["data-part"]).toBe("frame");
  });
});
