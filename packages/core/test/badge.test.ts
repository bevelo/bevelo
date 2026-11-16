import { afterEach, describe, expect, it } from "vite-plus/test";
import { badge } from "../src/components/badge";
import { flush } from "../src/signal";

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof badge>[0] = {}) {
  const instance = badge(options);
  document.body.append(instance.element);
  return instance;
}

describe("badge", () => {
  it("reads as its own text with no role", () => {
    const instance = mount({ label: "Beta" });
    expect(instance.element.tagName).toBe("SPAN");
    expect(instance.element.textContent).toBe("Beta");
    expect(instance.element.hasAttribute("role")).toBe(false);
    expect(instance.element.hasAttribute("aria-label")).toBe(false);
  });

  it("prefers children to the label fallback", () => {
    const instance = mount({ label: "ignored", children: [{ tag: "strong", children: ["9"] }] });
    expect(instance.element.textContent).toBe("9");
    expect(instance.element.querySelector("strong")).not.toBeNull();
  });

  it("carries the variant and size the stylesheet selects", () => {
    const instance = mount({ variant: "destructive", size: "lg" });
    expect(instance.element.getAttribute("data-variant")).toBe("destructive");
    expect(instance.element.getAttribute("data-size")).toBe("lg");
    instance.update({ variant: "outline", size: "sm" });
    flush();
    expect(instance.element.getAttribute("data-variant")).toBe("outline");
    expect(instance.element.getAttribute("data-size")).toBe("sm");
  });

  it("hides the dot from the accessibility tree and renders none by default", () => {
    expect(mount().element.querySelector("[data-slot=badge-dot]")).toBeNull();
    const instance = mount({ dot: true, label: "3" });
    const dot = instance.element.querySelector("[data-slot=badge-dot]");
    expect(dot?.getAttribute("aria-hidden")).toBe("true");
    expect(dot?.textContent).toBe("");
  });

  it("offers a content slot between the dot and the text", () => {
    const instance = mount({ dot: true, label: "3" });
    const slot = instance.element.querySelector("[data-slot=content]");
    expect(instance.slots?.content).toBe(slot);
    expect(slot?.previousElementSibling?.getAttribute("data-slot")).toBe("badge-dot");
  });
});
