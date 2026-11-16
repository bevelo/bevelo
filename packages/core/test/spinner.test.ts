import { afterEach, describe, expect, it } from "vite-plus/test";
import { spinner } from "../src/components/spinner";

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof spinner>[0] = {}) {
  const instance = spinner(options);
  document.body.append(instance.element);
  return instance;
}

describe("spinner", () => {
  it("announces one polite wait under its label", () => {
    const element = mount().element;
    expect(element.getAttribute("role")).toBe("status");
    expect(element.getAttribute("aria-label")).toBe("Loading");
    expect(element.hasAttribute("aria-hidden")).toBe(false);
    expect(element.getAttribute("data-size")).toBe("md");
  });

  it("keeps the ring out of the accessibility tree", () => {
    const ring = mount().element.querySelector("[data-slot=spinner-ring]");
    expect(ring?.getAttribute("aria-hidden")).toBe("true");
    expect(ring?.textContent).toBe("");
  });

  it("goes silent when decorative", () => {
    const element = mount({ decorative: true }).element;
    expect(element.hasAttribute("role")).toBe(false);
    expect(element.hasAttribute("aria-label")).toBe(false);
    expect(element.getAttribute("aria-hidden")).toBe("true");
    expect(element.getAttribute("data-decorative")).toBe("");
  });

  it("treats an empty label as decorative", () => {
    const element = mount({ label: "" }).element;
    expect(element.hasAttribute("role")).toBe(false);
    expect(element.getAttribute("aria-hidden")).toBe("true");
  });

  it("follows the size prop", () => {
    expect(mount({ size: "lg" }).element.getAttribute("data-size")).toBe("lg");
  });
});
