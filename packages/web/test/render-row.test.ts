// The web adapter's row-renderer seam: a host callback returns nodes, the adapter
// converts them into the description tree the component renders.

import { flush, virtualList } from "@ui-kit/core";
import { describe, expect, it } from "vite-plus/test";
import { defineElement } from "../src/element";
import { nodeToChildren } from "../src/children";

// The converter wraps the host's callback: it converts what the callback returns,
// not the callback itself (a function is not content).
defineElement(virtualList, {
  tag: "ui-kit-virtual-list",
  renderProps: {
    renderRow: (render) =>
      (index: number) =>
        nodeToChildren((render as (index: number) => Node | Node[] | null)(index)),
  },
});

function connect(): HTMLElement {
  const element = document.createElement("ui-kit-virtual-list") as HTMLElement & {
    count: number;
    itemSize: number;
    height: number;
    label: string;
    renderRow?: (index: number) => Node | Node[];
  };
  element.count = 100;
  element.itemSize = 20;
  element.height = 200;
  element.label = "Rows";
  document.body.append(element);
  flush();
  return element;
}

describe("row rendering", () => {
  it("converts host nodes returned by renderRow into row content", () => {
    const element = connect();
    (element as unknown as { renderRow: (index: number) => Node }).renderRow = (index) => {
      const span = document.createElement("span");
      span.setAttribute("data-cell", String(index));
      span.textContent = "Row " + index;
      return span;
    };
    flush();
    const cell = element.querySelector("[data-cell]") as HTMLElement;
    expect(cell).toBeTruthy();
    expect(cell.textContent).toBe("Row " + cell.dataset["cell"]);
    element.remove();
  });

  it("nodeToChildren keeps structure and attributes but drops style and listeners", () => {
    const wrap = document.createElement("div");
    wrap.innerHTML = '<p class="lead" style="color:red">Hello <b>world</b></p>';
    const children = nodeToChildren(wrap.firstElementChild as Element);
    expect(children).toEqual([
      { tag: "p", attrs: { class: "lead" }, children: ["Hello ", { tag: "b", attrs: {}, children: ["world"] }] },
    ]);
  });

  it("nodeToChildren flattens a list of nodes and skips empty text", () => {
    const a = document.createTextNode("a");
    const empty = document.createTextNode("");
    const b = document.createElement("i");
    expect(nodeToChildren([a, empty, b])).toEqual(["a", { tag: "i", attrs: {}, children: [] }]);
  });
});
