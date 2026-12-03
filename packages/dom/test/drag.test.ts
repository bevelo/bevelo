/** @vitest-environment jsdom */
import { describe, expect, it } from "vite-plus/test";
import { createDragGroupOverlay, createDragOverlay } from "../src/drag";

describe("drag overlays", () => {
  it("clones a row without reusable identity and moves the fixed copy declaratively", () => {
    const row = document.createElement("div");
    row.id = "source";
    row.setAttribute("data-id", "a");
    row.setAttribute("role", "listitem");
    row.setAttribute("tabindex", "0");
    row.style.color = "red";
    row.innerHTML = '<input id="inside" name="answer" tabindex="0"><details name="group"></details>';
    document.body.append(row);

    const overlay = createDragOverlay(row, { x: 10, y: 20, width: 100, height: 40 });
    expect(overlay.element.parentNode).toBe(document.body);
    expect(overlay.element.getAttribute("data-drag-overlay")).toBe("");
    expect(overlay.element.getAttribute("aria-hidden")).toBe("true");
    expect(overlay.element.hasAttribute("id")).toBe(false);
    expect(overlay.element.hasAttribute("data-id")).toBe(false);
    expect(overlay.element.hasAttribute("role")).toBe(false);
    expect(overlay.element.hasAttribute("tabindex")).toBe(false);
    expect(overlay.element.querySelector("input")?.hasAttribute("name")).toBe(false);
    expect(overlay.element.querySelector("details")?.hasAttribute("name")).toBe(false);
    expect(overlay.element.style.position).toBe("fixed");
    expect(overlay.element.style.left).toBe("10px");
    expect(overlay.element.style.top).toBe("20px");
    expect(overlay.element.style.width).toBe("100px");
    expect(overlay.element.style.height).toBe("40px");

    overlay.move({ x: 30, y: -5 }, "transform 80ms ease");
    expect(overlay.element.style.transform).toBe("translate3d(30px, -5px, 0)");
    expect(overlay.element.style.transition).toBe("transform 80ms ease");
    overlay.remove();
    overlay.remove();
    expect(overlay.element.isConnected).toBe(false);
    row.remove();
  });

  it("positions multi-select copies inside one bounding-box group layer", () => {
    const first = document.createElement("div");
    first.textContent = "first";
    const second = document.createElement("div");
    second.textContent = "second";
    document.body.append(first, second);

    const overlay = createDragGroupOverlay([
      { element: first, origin: { x: 20, y: 50, width: 100, height: 30 } },
      { element: second, origin: { x: 0, y: 0, width: 80, height: 20 } },
    ]);
    expect(overlay.origin).toEqual({ x: 0, y: 0, width: 120, height: 80 });
    expect(overlay.element.getAttribute("data-drag-group")).toBe("");
    const copies = [...overlay.element.querySelectorAll<HTMLElement>("[data-drag-overlay-item]")];
    expect(copies).toHaveLength(2);
    expect(copies.map((copy) => [copy.style.left, copy.style.top, copy.style.width, copy.style.height])).toEqual([
      ["20px", "50px", "100px", "30px"],
      ["0px", "0px", "80px", "20px"],
    ]);
    overlay.move({ x: 4, y: 6 });
    expect(overlay.element.style.transform).toBe("translate3d(4px, 6px, 0)");
    overlay.remove();
    first.remove();
    second.remove();
  });

  it("refuses an empty group honestly", () => {
    expect(() => createDragGroupOverlay([])).toThrow("at least one row");
  });
});
