import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { avatar, initials } from "../src/components/avatar";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof avatar>[0] = {}) {
  const instance = avatar(options);
  document.body.append(instance.element);
  return instance;
}

const image = (root: Element): HTMLImageElement | null =>
  root.querySelector<HTMLImageElement>("img");
const initialsNode = (root: Element): HTMLElement | null =>
  root.querySelector<HTMLElement>("[data-part='initials']");
const fire = (element: Element, type: string): void => {
  element.dispatchEvent(new Event(type));
};

describe("initials", () => {
  it("uses the first letter of the first and last words", () => {
    expect(initials("Ada Lovelace")).toBe("AL");
    expect(initials("  Grace   Brewster Hopper ")).toBe("GH");
    expect(initials("Ada")).toBe("A");
    expect(initials("")).toBe("");
    expect(initials("   ")).toBe("");
  });
});

describe("avatar", () => {
  it("renders the initials fallback when there is no source", () => {
    const instance = mount({ name: "Ada Lovelace" });
    const root = instance.element;
    expect(image(root)).toBeNull();
    expect(initialsNode(root)?.textContent).toBe("AL");
    expect(root.getAttribute("data-state")).toBe("error");
    expect(root.getAttribute("role")).toBe("img");
    expect(root.getAttribute("aria-label")).toBe("Ada Lovelace");
    expect(instance.api.status).toBe("error");
  });

  it("renders the image while it is loading", () => {
    const instance = mount({ src: "/ada.png", alt: "Ada", name: "Ada Lovelace" });
    const img = image(instance.element);
    expect(img).not.toBeNull();
    expect(img?.getAttribute("src")).toBe("/ada.png");
    expect(img?.getAttribute("alt")).toBe("Ada");
    expect(img?.getAttribute("loading")).toBe("lazy");
    expect(initialsNode(instance.element)).toBeNull();
    expect(instance.element.getAttribute("data-state")).toBe("loading");
    // The alt is the image's label, so the root does not repeat it.
    expect(instance.element.hasAttribute("role")).toBe(false);
    expect(instance.element.hasAttribute("aria-label")).toBe(false);
  });

  it("loads eagerly when asked", () => {
    const instance = mount({ src: "/ada.png", loading: false });
    expect(image(instance.element)?.getAttribute("loading")).toBe("eager");
  });

  it("marks the image decorative when the name is the label", () => {
    const instance = mount({ src: "/ada.png", name: "Ada Lovelace" });
    const img = image(instance.element);
    expect(img?.getAttribute("alt")).toBe("");
    expect(img?.getAttribute("aria-hidden")).toBe("true");
    expect(instance.element.getAttribute("role")).toBe("img");
    expect(instance.element.getAttribute("aria-label")).toBe("Ada Lovelace");
  });

  it("moves to loaded when the image loads and reports it once", () => {
    const onStatusChange = vi.fn();
    const instance = mount({ src: "/ada.png", onStatusChange });
    const img = image(instance.element);
    fire(img!, "load");
    settle();
    expect(instance.api.status).toBe("loaded");
    expect(instance.element.getAttribute("data-state")).toBe("loaded");
    expect(onStatusChange).toHaveBeenCalledTimes(1);
    expect(onStatusChange).toHaveBeenCalledWith("loaded");
    fire(img!, "load");
    settle();
    expect(onStatusChange).toHaveBeenCalledTimes(1);
  });

  it("falls back to the initials when the image errors, and never retries", () => {
    const onStatusChange = vi.fn();
    const instance = mount({ src: "/ada.png", name: "Ada Lovelace", onStatusChange });
    const img = image(instance.element);
    fire(img!, "error");
    settle();
    expect(instance.api.status).toBe("error");
    expect(image(instance.element)).toBeNull();
    expect(initialsNode(instance.element)?.textContent).toBe("AL");
    expect(instance.element.getAttribute("data-state")).toBe("error");
    expect(onStatusChange).toHaveBeenCalledTimes(1);

    // A late load or a second error from the same source changes nothing.
    fire(img!, "load");
    fire(img!, "error");
    settle();
    expect(instance.api.status).toBe("error");
    expect(onStatusChange).toHaveBeenCalledTimes(1);
  });

  it("labels the fallback with the alt when the image is gone", () => {
    const instance = mount({ alt: "Ada Lovelace" });
    expect(image(instance.element)).toBeNull();
    expect(initialsNode(instance.element)?.getAttribute("aria-hidden")).toBe("true");
    expect(instance.element.getAttribute("aria-label")).toBe("Ada Lovelace");
    expect(initialsNode(instance.element)?.textContent).toBe("");
  });

  it("declares a status through the prop", () => {
    const error = mount({ src: "/ada.png", status: "error" });
    expect(image(error.element)).toBeNull();
    expect(error.element.getAttribute("data-state")).toBe("error");

    const loaded = mount({ src: "/ada.png", status: "loaded" });
    expect(image(loaded.element)).not.toBeNull();
    expect(loaded.element.getAttribute("data-state")).toBe("loaded");
  });

  it("takes a corrected status from the prop", () => {
    const instance = mount({ src: "/ada.png" });
    fire(image(instance.element)!, "error");
    settle();
    expect(instance.api.status).toBe("error");
    instance.update({ src: "/ada.png", status: "loading" });
    settle();
    expect(instance.api.status).toBe("loading");
    expect(image(instance.element)).not.toBeNull();
  });

  it("resets to loading for a new source and reports the reset", () => {
    const onStatusChange = vi.fn();
    const instance = mount({ src: "/a.png", onStatusChange });
    fire(image(instance.element)!, "error");
    settle();
    expect(instance.api.status).toBe("error");

    instance.update({ src: "/b.png", onStatusChange });
    settle();
    expect(instance.api.status).toBe("loading");
    expect(image(instance.element)?.getAttribute("src")).toBe("/b.png");
    expect(onStatusChange).toHaveBeenLastCalledWith("loading");
  });

  it("does not report the state it started in", () => {
    const onStatusChange = vi.fn();
    const instance = mount({ src: "/ada.png", onStatusChange });
    settle();
    expect(onStatusChange).not.toHaveBeenCalled();
    expect(instance.api.status).toBe("loading");
  });

  it("sizes the root through an attribute", () => {
    const instance = mount({ name: "Ada", size: "lg" });
    expect(instance.element.getAttribute("data-size")).toBe("lg");
    instance.update({ name: "Ada", size: "sm" });
    settle();
    expect(instance.element.getAttribute("data-size")).toBe("sm");
  });

  it("updates the name and its initials", () => {
    const instance = mount({ name: "Ada Lovelace" });
    instance.update({ name: "Grace Hopper" });
    settle();
    expect(initialsNode(instance.element)?.textContent).toBe("GH");
    expect(instance.element.getAttribute("aria-label")).toBe("Grace Hopper");
  });

  it("renders no label at all for an empty avatar", () => {
    const instance = mount();
    expect(instance.element.hasAttribute("role")).toBe(false);
    expect(instance.element.hasAttribute("aria-label")).toBe(false);
    expect(initialsNode(instance.element)?.textContent).toBe("");
    expect(image(instance.element)).toBeNull();
  });

  it("stops reporting after dispose", () => {
    const onStatusChange = vi.fn();
    const instance = mount({ src: "/ada.png", onStatusChange });
    const img = image(instance.element);
    instance.dispose();
    fire(img!, "load");
    fire(img!, "error");
    settle();
    expect(onStatusChange).not.toHaveBeenCalled();
    expect(instance.api.status).toBe("loading");
  });
});

// The composed form renders both parts at once, with hidden on whichever the
// state is not showing: the host placed both, so neither may vanish from the
// tree. The image's own events still own the lifecycle.
describe("avatar composed parts", () => {
  it("renders the image and the fallback, hiding the one that is not shown", () => {
    const instance = mount({ parts: true, src: "/ada.png", alt: "Ada", name: "Ada Lovelace" });
    const root = instance.element;
    const img = image(root);
    expect(img).not.toBeNull();
    expect(img?.hasAttribute("hidden")).toBe(false);
    const fallback = initialsNode(root);
    expect(fallback).not.toBeNull();
    expect(fallback?.hasAttribute("hidden")).toBe(true);
    expect(fallback?.textContent).toBe("AL");
  });

  it("swaps to the fallback when the image errors", () => {
    const instance = mount({ parts: true, src: "/ada.png", name: "Ada Lovelace" });
    const root = instance.element;
    fire(image(root)!, "error");
    settle();
    expect(image(root)?.hasAttribute("hidden")).toBe(true);
    expect(initialsNode(root)?.hasAttribute("hidden")).toBe(false);
    expect(root.getAttribute("data-state")).toBe("error");
  });

  it("keeps the whole component's single part when not composed", () => {
    const instance = mount({ src: "/ada.png", name: "Ada Lovelace" });
    expect(image(instance.element)).not.toBeNull();
    expect(initialsNode(instance.element)).toBeNull();
  });
});
