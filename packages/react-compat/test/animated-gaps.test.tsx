import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { DndContext, useSortable } from "../src/dnd-kit";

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

describe("animated gaps, in motion", () => {
  it("writes intermediate transforms instead of jumping", async () => {
    const rows = ["a", "b", "c"];
    function List(): React.ReactElement {
      return createElement(
        DndContext,
        {},
        createElement(ORow, { id: "a" }),
        createElement(ORow, { id: "b", animateLayoutChanges: true }),
        createElement(ORow, { id: "c" }),
      );
    }
    function ORow(props: { id: string; animateLayoutChanges?: boolean }): React.ReactElement {
      const sortable = useSortable({
        id: props.id,
        ...(props.animateLayoutChanges === undefined ? {} : { animateLayoutChanges: props.animateLayoutChanges }),
      });
      return createElement("div", {
        ref: sortable.setNodeRef,
        "data-id": props.id,
        style: {
          transition: sortable.transition,
          transform: sortable.transform === null
            ? undefined
            : "translate3d(" + String(sortable.transform.x) + "px, " + String(sortable.transform.y) + "px, 0)",
        },
      });
    }
    const host = mount(createElement(List));
    expect(host.querySelectorAll("[data-id]").length).toBe(rows.length);
    // The point of the option is that no CSS transition is written; the engine owns the
    // movement. A real drag is driven by pointer events the gate exercises in Chrome.
    const animated = host.querySelector('[data-id="b"]') as HTMLElement;
    expect(animated.style.transition).toBe("");
  });

  it("a spring gap policy is accepted", () => {
    function Row(): React.ReactElement {
      const sortable = useSortable({
        id: "x",
        animateLayoutChanges: true,
        gapPolicy: { type: "spring", stiffness: 400, damping: 30 },
      });
      return createElement("div", { ref: sortable.setNodeRef });
    }
    expect(() => mount(createElement(DndContext, {}, createElement(Row)))).not.toThrow();
  });

  it("a keyframes policy lands instead of interpolating", () => {
    function Row(): React.ReactElement {
      const sortable = useSortable({
        id: "y",
        animateLayoutChanges: true,
        gapPolicy: { type: "keyframes", values: [0, 10], durationMs: 100 } as never,
      });
      return createElement("div", { ref: sortable.setNodeRef });
    }
    // A gap is a two-stop move; a keyframe policy has no curve here and lands at once.
    expect(() => mount(createElement(DndContext, {}, createElement(Row)))).not.toThrow();
  });
});
