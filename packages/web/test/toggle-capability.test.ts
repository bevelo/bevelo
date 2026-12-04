// What <bevelo-toggle> and <bevelo-toggle-group> offer beyond the primitive's
// options: slotted icon content, and slotted per-value toggle content.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import "../src/elements";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("web toggle capabilities", () => {
  it("capability(toggle.icon) places slot=icon children in the icon part, decorative beside a label", () => {
    const element = document.createElement("bevelo-toggle");
    element.label = "Bold";
    const glyph = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    glyph.setAttribute("slot", "icon");
    element.append(glyph);
    document.body.append(element);
    flush();
    const icon = element.querySelector<HTMLElement>('[data-part="icon"]')!;
    expect(icon.querySelector("svg")).toBe(glyph);
    expect(icon.getAttribute("aria-hidden")).toBe("true");
    expect(element.textContent).toBe("Bold");
  });

  it("capability(toggle.group) places slot=item-<value> children in that group toggle", () => {
    const group = document.createElement("bevelo-toggle-group");
    group.items = [
      { value: "bold", label: "Bold" },
      { value: "italic", label: "Italic" },
    ];
    group.type = "multiple";
    const mark = document.createElement("i");
    mark.slot = "item-italic";
    mark.textContent = "I";
    group.append(mark);
    const reports: string[][] = [];
    group.addEventListener("bevelo-change", (event) => reports.push((event as CustomEvent<string[]>).detail));
    document.body.append(group);
    flush();
    const toggles = [...group.querySelectorAll<HTMLElement>('[data-part="toggle"]')];
    expect(toggles[1]!.querySelector("i")).toBe(mark);
    toggles[1]!.click();
    flush();
    expect(toggles[1]!.getAttribute("aria-pressed")).toBe("true");
    expect(reports).toEqual([[["italic"], expect.objectContaining({ reason: "item-press" })]]);
  });
});
