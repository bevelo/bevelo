import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { image } from "../src/components/image";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof image>[0] = {}) {
  const instance = image(options);
  document.body.append(instance.element);
  return instance;
}

const picture = (element: Element): HTMLImageElement =>
  element.querySelector("img") as HTMLImageElement;

describe("image", () => {
  it("renders a picture with its source, alternative and fetch policy", () => {
    const instance = mount({ src: "/a.png", alt: "A cat", srcset: "/a2.png 2x", sizes: "100px" });
    const img = picture(instance.element);
    expect(img.getAttribute("src")).toBe("/a.png");
    expect(img.getAttribute("alt")).toBe("A cat");
    expect(img.getAttribute("srcset")).toBe("/a2.png 2x");
    expect(img.getAttribute("sizes")).toBe("100px");
    expect(img.getAttribute("loading")).toBe("lazy");
    expect(img.getAttribute("decoding")).toBe("async");
    expect(instance.element.getAttribute("data-state")).toBe("loading");
    expect(instance.element.hasAttribute("role")).toBe(false);
  });

  it("follows the load and error events exactly once", () => {
    const onStatusChange = vi.fn();
    const instance = mount({ src: "/a.png", alt: "A cat", onStatusChange });
    const img = picture(instance.element);
    img.dispatchEvent(new Event("load"));
    settle();
    expect(instance.api.status).toBe("loaded");
    expect(instance.element.getAttribute("data-state")).toBe("loaded");
    expect(onStatusChange).toHaveBeenCalledWith("loaded");

    img.dispatchEvent(new Event("error"));
    settle();
    expect(instance.api.status).toBe("error");
    expect(onStatusChange).toHaveBeenCalledWith("error");
    expect(onStatusChange).toHaveBeenCalledTimes(2);
  });

  it("keeps a failed picture failed even if a stale load arrives", () => {
    const instance = mount({ src: "/a.png", alt: "A cat" });
    const img = picture(instance.element);
    img.dispatchEvent(new Event("error"));
    settle();
    img.dispatchEvent(new Event("load"));
    settle();
    expect(instance.api.status).toBe("error");
  });

  it("keeps the text alternative of a picture that failed", () => {
    const instance = mount({ src: "", alt: "A cat" });
    const element = instance.element;
    expect(element.getAttribute("role")).toBe("img");
    expect(element.getAttribute("aria-label")).toBe("A cat");
    expect(element.querySelector("img")).toBeNull();
    const fallback = element.querySelector("[data-slot=image-fallback]");
    expect(fallback?.textContent).toBe("A cat");
    // The visible copy repeats the root's name, so it is not announced twice.
    expect(fallback?.getAttribute("aria-hidden")).toBe("true");
  });

  it("prefers the host's fallback content to the alt text", () => {
    const instance = mount({
      src: "/bad.png",
      alt: "A cat",
      fallback: [{ tag: "span", children: ["broken"] }],
    });
    picture(instance.element).dispatchEvent(new Event("error"));
    settle();
    const fallback = instance.element.querySelector("[data-slot=image-fallback]");
    expect(fallback?.textContent).toBe("broken");
    expect(fallback?.querySelector("span")).not.toBeNull();
  });

  it("lets a declared status correct the lifecycle, and a new source restart it", () => {
    const instance = mount({ src: "/a.png", alt: "A" });
    picture(instance.element).dispatchEvent(new Event("error"));
    settle();
    instance.update({ src: "/b.png", alt: "A", status: "loaded" });
    settle();
    expect(instance.api.status).toBe("loaded");
    instance.update({ src: "/c.png", alt: "A" });
    settle();
    expect(instance.api.status).toBe("loading");
    expect(picture(instance.element).getAttribute("src")).toBe("/c.png");
  });

  it("writes a frame only when both dimensions are usable", () => {
    const framed = mount({ src: "/a.png", alt: "A", width: 800, height: 600 }).element;
    expect(framed.getAttribute("style")).toBe("aspect-ratio: 800 / 600");
    expect(framed.querySelector("img")?.getAttribute("width")).toBe("800");
    const half = mount({ src: "/a.png", alt: "A", width: 800 }).element;
    expect(half.hasAttribute("style")).toBe(false);
    expect(half.querySelector("img")?.hasAttribute("width")).toBe(false);
  });

  it("carries the fit and the eager fetch when asked", () => {
    const instance = mount({ src: "/a.png", alt: "A", fit: "contain", loading: false, width: 4, height: 3 });
    expect(instance.element.getAttribute("data-fit")).toBe("contain");
    expect(picture(instance.element).getAttribute("style")).toContain("object-fit: contain");
    expect(picture(instance.element).getAttribute("loading")).toBe("eager");
  });
});
