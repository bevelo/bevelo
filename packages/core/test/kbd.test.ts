import { afterEach, describe, expect, it } from "vite-plus/test";
import { kbd } from "../src/components/kbd";

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof kbd>[0] = {}) {
  const instance = kbd(options);
  document.body.append(instance.element);
  return instance;
}

describe("kbd", () => {
  it("renders a single key as the element's own text", () => {
    const element = mount({ label: "Esc" }).element;
    expect(element.tagName).toBe("KBD");
    expect(element.textContent).toBe("Esc");
    expect(element.hasAttribute("aria-label")).toBe(false);
  });

  it("renders a chord as one key per element with decorative separators", () => {
    const element = mount({ keys: ["Ctrl", "K"] }).element;
    const keys = element.querySelectorAll("[data-slot=kbd-key]");
    const separators = element.querySelectorAll("[data-slot=kbd-separator]");
    expect(keys).toHaveLength(2);
    expect(separators).toHaveLength(1);
    expect(separators[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(element.textContent).toBe("Ctrl+K");
    expect(element.getAttribute("data-keys")).toBe("2");
  });

  it("drops blank keys instead of rendering an empty keycap", () => {
    const element = mount({ keys: ["Ctrl", " ", ""] }).element;
    expect(element.querySelectorAll("[data-slot=kbd-key]")).toHaveLength(1);
    expect(element.querySelectorAll("[data-slot=kbd-separator]")).toHaveLength(0);
    expect(element.getAttribute("data-keys")).toBe("1");
  });

  it("takes the chord separator from the host", () => {
    const element = mount({ keys: ["Ctrl", "K"], separator: " then " }).element;
    expect(element.textContent).toBe("Ctrl then K");
  });

  it("prefers keys to the label and keeps a host name when one is given", () => {
    const element = mount({ label: "Open the palette", keys: ["Ctrl", "K"] }).element;
    expect(element.getAttribute("aria-label")).toBe("Open the palette");
    expect(element.querySelectorAll("[data-slot=kbd-key]")).toHaveLength(2);
  });

  it("follows the size prop", () => {
    expect(mount({ size: "sm" }).element.getAttribute("data-size")).toBe("sm");
  });
});
