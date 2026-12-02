// Behaviour of the data and layout elements: what renders from the primitive's
// state, and what a user's action reports.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import "../src/elements";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("data and layout elements", () => {
  it("table renders one row per record and reports a sort", () => {
    const table = document.createElement("bevelo-table");
    table.label = "Orders";
    table.columns = [
      { id: "id", header: "Order", sortable: true },
      { id: "total", header: "Total" },
    ];
    table.rows = [
      { id: "a", cells: ["A-1", "10"] },
      { id: "b", cells: ["B-2", "20"] },
    ];
    const sorts: unknown[] = [];
    table.addEventListener("bevelo-sort-change", (event) => sorts.push(event.detail));
    document.body.append(table);
    flush();
    expect(table.querySelectorAll("tbody tr").length).toBe(2);
    expect(table.querySelector("tbody")?.textContent).toContain("B-2");
    (table.querySelector("thead button") as HTMLButtonElement).click();
    flush();
    expect(sorts.length).toBe(1);
  });

  it("tree shows children after expanding a parent", () => {
    const tree = document.createElement("bevelo-tree");
    tree.label = "Files";
    tree.items = [{ id: "src", label: "src", children: [{ id: "main", label: "main.ts" }] }];
    document.body.append(tree);
    flush();
    expect(tree.textContent).not.toContain("main.ts");
    tree.expanded = ["src"];
    flush();
    expect(tree.textContent).toContain("main.ts");
  });

  it("carousel counts its children as slides and advances with next", () => {
    const carousel = document.createElement("bevelo-carousel");
    carousel.label = "Photos";
    carousel.reducedMotion = true;
    for (const name of ["One", "Two", "Three"]) {
      const slide = document.createElement("div");
      slide.textContent = name;
      carousel.append(slide);
    }
    const changes: unknown[] = [];
    carousel.addEventListener("bevelo-change", (event) => changes.push(event.detail));
    document.body.append(carousel);
    flush();
    const slides = carousel.querySelectorAll("[data-part='slide'], [data-slot='carousel-item']");
    expect(slides.length).toBe(3);
    (carousel.querySelector("[data-part='next'], [data-slot='carousel-next']") as HTMLElement).click();
    flush();
    expect(changes).toContain(1);
  });

  it("virtual list renders rows through renderRow", () => {
    const list = document.createElement("bevelo-virtual-list");
    list.count = 100;
    list.itemSize = 20;
    list.height = 100;
    list.renderRow = (index) => ({ tag: "span", attrs: { "data-row": String(index) }, children: ["Row " + index] });
    document.body.append(list);
    flush();
    expect(list.querySelector("[data-row='0']")?.textContent).toBe("Row 0");
  });

  it("item places slotted leading and trailing content", () => {
    const item = document.createElement("bevelo-item");
    item.title = "Invoice";
    item.innerHTML = '<span slot="leading">L</span><span slot="trailing">T</span>';
    document.body.append(item);
    flush();
    expect(item.querySelector("[data-part='leading'], [data-slot='item-leading']")?.textContent).toBe("L");
    expect(item.textContent).toContain("Invoice");
    expect(item.textContent).toContain("T");
  });
});
