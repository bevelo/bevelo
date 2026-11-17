import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { DndContext, useSortable } from "../src/compat";

let root: Root | undefined;
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.innerHTML = ""; });

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}

function Row(props: { id: string; animateLayoutChanges?: boolean }): React.ReactElement {
  const sortable = useSortable({
    id: props.id,
    ...(props.animateLayoutChanges === undefined ? {} : { animateLayoutChanges: props.animateLayoutChanges }),
  });
  return createElement("div", {
    ref: sortable.setNodeRef,
    style: {
      transition: sortable.transition,
      transform: sortable.transform === null
        ? undefined
        : "translate3d(" + String(sortable.transform.x) + "px, " + String(sortable.transform.y) + "px, 0)",
    },
  }, props.id);
}

describe("animated gaps", () => {
  it("writes a CSS transition by default", () => {
    const host = mount(createElement(DndContext, {}, createElement(Row, { id: "a" })));
    const row = host.querySelector("div > div") as HTMLElement | null;
    expect(row?.style.transition).toContain("transform");
  });

  it("drops the CSS transition when the engine drives the gap", () => {
    const host = mount(
      createElement(DndContext, {}, createElement(Row, { id: "a", animateLayoutChanges: true })),
    );
    const row = host.querySelector("div > div") as HTMLElement | null;
    // The engine writes transform per frame; a CSS transition on top would fight it.
    expect(row?.style.transition).toBe("");
  });
});
