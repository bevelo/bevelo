// The canonical sortable list on React's headless path: the primitive owns the drag,
// the keyboard and the aria wiring; React owns every element. These tests pin the
// markup the view-based component produced, the controlled contract, the ref seam and
// the reorder-between-renders path (where no ref runs).

import { act, createRef, StrictMode } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createManualFrameLoop } from "@bevelo/runtime";
import type { ManualFrameLoop } from "@bevelo/runtime";
import { SortableEngine, createSortableEngineController } from "../src/sortable-engine";
import type { SortableEngineProps } from "../src/sortable-engine";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ROW = 100;
const ITEMS = ["a", "b", "c"] as const;
const HANDLE_GLYPH = "\u28ff";

let container: HTMLDivElement | undefined;

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

const loops: ManualFrameLoop[] = [];

function loop(): ManualFrameLoop {
  const frame = createManualFrameLoop();
  loops.push(frame);
  return frame;
}

afterEach(() => {
  for (const frame of loops.splice(0)) frame.dispose();
  document.body.innerHTML = "";
});

const rootOf = (host: HTMLElement): HTMLElement => {
  const found = host.firstElementChild;
  if (!(found instanceof HTMLElement)) {
    throw new Error("no list root");
  }
  return found;
};

const rowOf = (root: HTMLElement, id: string): HTMLElement => {
  const found = root.querySelector<HTMLElement>(`[data-id="${id}"]`);
  if (found === null) {
    throw new Error('the list has no row "' + id + '"');
  }
  return found;
};

const itemsOf = (root: HTMLElement): string[] =>
  [...root.querySelectorAll("[data-id]")].map((node) => node.getAttribute("data-id") ?? "");

const tabbable = (root: HTMLElement): Element[] => [
  ...root.querySelectorAll('[tabindex="0"]'),
];

const translateOf = (element: Element): { x: number; y: number } | undefined => {
  const match = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px, (?:-?[\d.]+)(?:px)?\)/.exec(
    (element as HTMLElement).style.transform,
  );
  if (match === null) return undefined;
  return { x: Number(match[1]), y: Number(match[2]) };
};

function pointerEvent(
  type: string,
  init: { clientX?: number; clientY?: number; timeStamp?: number } = {},
): PointerEvent {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientX: init.clientX ?? 0,
    clientY: init.clientY ?? 0,
  });
  for (const [property, value] of [
    ["pointerId", 1],
    ["isPrimary", true],
    ["pointerType", "mouse"],
    ["timeStamp", init.timeStamp ?? 1000],
  ] as const) {
    Object.defineProperty(event, property, { configurable: true, value });
  }
  return event as unknown as PointerEvent;
}

function stubLayout(root: HTMLElement, orientation: "vertical" | "horizontal" = "vertical"): void {
  for (const [index, id] of itemsOf(root).entries()) {
    const element = rowOf(root, id);
    const x = orientation === "vertical" ? 0 : index * ROW;
    const y = orientation === "vertical" ? index * ROW : 0;
    const width = orientation === "vertical" ? 200 : ROW;
    const height = orientation === "vertical" ? ROW : 200;
    element.getBoundingClientRect = () =>
      ({
        x,
        y,
        top: y,
        left: x,
        width,
        height,
        right: x + width,
        bottom: y + height,
        toJSON: () => ({}),
      }) as DOMRect;
  }
}

function press(root: HTMLElement, id: string): void {
  act(() => {
    rowOf(root, id).dispatchEvent(pointerEvent("pointerdown", { clientX: 20, clientY: 50 }));
  });
}

function travel(toIndex: number, orientation: "vertical" | "horizontal" = "vertical"): void {
  act(() => {
    if (orientation === "vertical") {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 20, clientY: 62, timeStamp: 1016 }));
      document.dispatchEvent(
        pointerEvent("pointermove", { clientX: 20, clientY: 50 + toIndex * ROW + 20, timeStamp: 1032 }),
      );
    } else {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 62, clientY: 20, timeStamp: 1016 }));
      document.dispatchEvent(
        pointerEvent("pointermove", { clientX: 50 + toIndex * ROW + 20, clientY: 20, timeStamp: 1032 }),
      );
    }
  });
}

function release(): void {
  act(() => {
    document.dispatchEvent(pointerEvent("pointerup", { clientX: 20, clientY: 170 }));
  });
}

function key(target: Element, name: string): void {
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
  });
}

/** A drop commits when the landing glide finishes, not at pointerup. */
function afterDrop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 260));
}

/**
 * Waits out the glide inside act: the commit is a primitive notify, so React has to
 * see it inside an act scope or every drop warns about an unwrapped update.
 */
async function settle(): Promise<void> {
  await act(async () => {
    await afterDrop();
  });
}

describe("SortableEngine", () => {
  it("renders a labelled list, the instructions first and one roving row per item", () => {
    const view = render(<SortableEngine items={ITEMS} label="Sections" frame={loop()} />);
    const root = rootOf(view.container);
    expect(root.tagName).toBe("DIV");
    expect(root.getAttribute("role")).toBe("list");
    expect(root.getAttribute("aria-label")).toBe("Sections");
    expect(root.getAttribute("data-orientation")).toBe("vertical");
    expect(root.getAttribute("data-state")).toBe("idle");
    expect(root.hasAttribute("data-disabled")).toBe(false);

    const instructions = root.firstElementChild as HTMLElement;
    expect(instructions.getAttribute("data-part")).toBe("instructions");
    expect(instructions.getAttribute("id")).not.toBeNull();
    expect(instructions.textContent).toContain("Space");
    // APG: the list and every row describe the keyboard contract.
    expect(root.getAttribute("aria-describedby")).toBe(instructions.getAttribute("id"));

    expect(itemsOf(root)).toEqual(["a", "b", "c"]);
    const first = rowOf(root, "a");
    expect(first.getAttribute("role")).toBe("listitem");
    expect(first.getAttribute("aria-roledescription")).toBe("sortable item");
    expect(first.getAttribute("aria-describedby")).toBe(instructions.getAttribute("id"));
    expect(first.textContent).toBe("a");
    expect(tabbable(root)).toHaveLength(1);
    expect(tabbable(root)[0]?.getAttribute("data-id")).toBe("a");
    // No adapter container: the list is the component's own element.
    expect(view.container.childElementCount).toBe(1);
    view.unmount();
  });

  it("keeps host data attributes on the list and joins a className", () => {
    const view = render(
      <SortableEngine items={ITEMS} className="board" data-tone="quiet" frame={loop()} />,
    );
    const root = rootOf(view.container);
    expect(root.className).toBe("board");
    expect(root.getAttribute("data-tone")).toBe("quiet");
    view.unmount();
  });

  it("drags past the activation distance and reports the order once the glide ends", async () => {
    const calls: string[][] = [];
    const frame = loop();
    const view = render(
      <SortableEngine
        items={ITEMS}
        frame={frame}
        onSortChange={(ids) => {
          calls.push(ids);
        }}
      />,
    );
    const root = rootOf(view.container);
    stubLayout(root);
    press(root, "a");
    travel(1);

    expect(root.getAttribute("data-state")).toBe("dragging");
    expect(rowOf(root, "a").getAttribute("data-dragging")).toBe("");
    expect(rowOf(root, "b").getAttribute("data-over")).toBe("");
    // Direct manipulation: the pressed row is under the pointer in the same tick.
    expect(translateOf(rowOf(root, "a"))).toEqual({ x: 0, y: 120 });

    release();
    await settle();
    expect(calls).toEqual([["b", "a", "c"]]);
    expect(root.getAttribute("data-state")).toBe("idle");
    // Controlled: the rendered order is still the one the props gave.
    expect(itemsOf(root)).toEqual(["a", "b", "c"]);
    view.unmount();
  });

  it("adopts a host reorder between renders and measures it before the next drag", async () => {
    const calls: string[][] = [];
    const frame = loop();
    const renderList = (items: readonly string[]) => (
      <SortableEngine
        items={items}
        frame={frame}
        onSortChange={(ids) => {
          calls.push(ids);
        }}
      />
    );
    const view = render(renderList(ITEMS));
    const root = rootOf(view.container);
    stubLayout(root);
    press(root, "a");
    travel(1);
    release();
    await settle();
    expect(calls).toEqual([["b", "a", "c"]]);
    expect(rowOf(root, "b").style.transform).toBeDefined();

    // The host adopts: React moves the keyed rows; no ref runs, so only the effect's
    // reconcile tells the primitive the list moved.
    view.rerender(renderList(["b", "a", "c"]));
    expect(itemsOf(root)).toEqual(["b", "a", "c"]);
    // The held offsets clear in the same flush as the reorder: the strict
    // arrangement retires rather than writing a zero transform, which is the
    // same visual fact.
    expect(translateOf(rowOf(root, "b"))).toBeUndefined();
    expect(translateOf(rowOf(root, "a"))).toBeUndefined();

    stubLayout(root);
    press(root, "b");
    travel(1);
    expect(rowOf(root, "a").getAttribute("data-over")).toBe("");
    release();
    await settle();
    expect(calls).toEqual([
      ["b", "a", "c"],
      ["a", "b", "c"],
    ]);
    view.unmount();
  });

  it("lifts, moves and drops with the keyboard, announcing each move", () => {
    const messages: string[] = [];
    const calls: string[][] = [];
    const frame = loop();
    const view = render(
      <SortableEngine
        items={ITEMS}
        frame={frame}
        reducedMotion
        announce={(message) => messages.push(message)}
        onSortChange={(ids) => calls.push(ids)}
      />,
    );
    const root = rootOf(view.container);
    stubLayout(root);

    key(rowOf(root, "a"), " ");
    expect(root.getAttribute("data-state")).toBe("dragging");
    key(rowOf(root, "a"), "ArrowDown");
    act(() => frame.advance(16));
    expect(rowOf(root, "b").getAttribute("data-over")).toBe("");
    expect(messages.some((message) => message.includes("moved to position 2 of 3"))).toBe(true);
    expect(translateOf(rowOf(root, "a"))).toEqual({ x: 0, y: ROW });
    expect(translateOf(rowOf(root, "b"))).toEqual({ x: 0, y: -ROW });

    key(rowOf(root, "a"), " ");
    expect(calls).toEqual([["b", "a", "c"]]);
    expect(root.getAttribute("data-state")).toBe("idle");
    expect(document.activeElement).toBe(rowOf(root, "a"));
    view.unmount();
  });

  it("moves the roving tab stop with the arrows and ignores the cross axis", () => {
    const view = render(<SortableEngine items={ITEMS} frame={loop()} />);
    const root = rootOf(view.container);
    key(rowOf(root, "a"), "ArrowDown");
    expect(tabbable(root)[0]?.getAttribute("data-id")).toBe("b");
    expect(document.activeElement).toBe(rowOf(root, "b"));
    key(rowOf(root, "b"), "ArrowRight");
    expect(tabbable(root)[0]?.getAttribute("data-id")).toBe("b");
    key(rowOf(root, "b"), "ArrowUp");
    expect(tabbable(root)[0]?.getAttribute("data-id")).toBe("a");
    view.unmount();
  });

  it("renders the handle glyph and drags from it only", async () => {
    const calls: string[][] = [];
    const frame = loop();
    const view = render(
      <SortableEngine
        items={ITEMS}
        frame={frame}
        handle
        onSortChange={(ids) => calls.push(ids)}
      />,
    );
    const root = rootOf(view.container);
    stubLayout(root);
    const glyph = rowOf(root, "a").querySelector('[data-part="handle"]');
    expect(glyph?.textContent).toBe(HANDLE_GLYPH);
    expect(glyph?.getAttribute("aria-hidden")).toBe("true");

    // The row body is not a drag surface when a handle exists.
    press(root, "a");
    travel(1);
    release();
    expect(calls).toEqual([]);

    act(() => {
      glyph?.dispatchEvent(pointerEvent("pointerdown", { clientX: 20, clientY: 50 }));
    });
    travel(1);
    expect(rowOf(root, "b").getAttribute("data-over")).toBe("");
    release();
    await settle();
    expect(calls).toEqual([["b", "a", "c"]]);
    view.unmount();
  });

  it("hands the host ref the list element and its api through a controller", () => {
    const ref = createRef<HTMLElement>();
    const engine = createSortableEngineController();
    const view = render(
      <SortableEngine items={ITEMS} ref={ref} controller={engine} frame={loop()} />,
    );
    const root = rootOf(view.container);
    expect(ref.current).toBe(root);
    expect(engine.order()).toEqual(["a", "b", "c"]);
    view.unmount();
    expect(ref.current).toBeNull();
  });

  it("cancels a keyboard drag through the controller without committing", () => {
    const calls: string[][] = [];
    const engine = createSortableEngineController();
    const view = render(
      <SortableEngine
        controller={engine}
        items={ITEMS}
        frame={loop()}
        reducedMotion
        onSortChange={(ids) => calls.push(ids)}
      />,
    );
    const root = rootOf(view.container);
    stubLayout(root);
    key(rowOf(root, "a"), " ");
    key(rowOf(root, "a"), "ArrowDown");
    act(() => engine.cancel());
    expect(calls).toEqual([]);
    expect(root.getAttribute("data-state")).toBe("idle");
    expect(engine.order()).toEqual(["a", "b", "c"]);
    view.unmount();
  });

  it("refuses to lift or drag while disabled", () => {
    const calls: string[][] = [];
    const view = render(
      <SortableEngine
        items={ITEMS}
        frame={loop()}
        disabled
        onSortChange={(ids) => calls.push(ids)}
      />,
    );
    const root = rootOf(view.container);
    stubLayout(root);
    expect(root.getAttribute("data-disabled")).toBe("");
    expect(tabbable(root)).toHaveLength(0);
    key(rowOf(root, "a"), " ");
    press(root, "a");
    travel(1);
    release();
    expect(calls).toEqual([]);
    expect(root.getAttribute("data-state")).toBe("idle");
    view.unmount();
  });

  it("survives StrictMode's cleanup and setup and still drags", () => {
    const frame = loop();
    const view = render(
      <StrictMode>
        <SortableEngine items={ITEMS} frame={frame} reducedMotion />
      </StrictMode>,
    );
    const root = rootOf(view.container);
    stubLayout(root);
    press(root, "a");
    travel(1);
    expect(rowOf(root, "b").getAttribute("data-over")).toBe("");
    release();
    view.unmount();
  });

  it("uses a seeded instructions id so a server render and hydration agree", () => {
    const view = render(<SortableEngine items={ITEMS} frame={loop()} />);
    const root = rootOf(view.container);
    const id = root.querySelector('[data-part="instructions"]')?.getAttribute("id") ?? "";
    // React's useId, stripped to id-safe characters.
    expect(id).toMatch(/^ui-kit-strict-sortable-instructions-[a-zA-Z0-9_-]+$/u);
    view.unmount();
  });

  it("keeps a host's id prefix for the instructions element", () => {
    const view = render(<SortableEngine items={ITEMS} id="sections" frame={loop()} />);
    const root = rootOf(view.container);
    expect(root.querySelector('[data-part="instructions"]')?.getAttribute("id")).toBe(
      "sections-instructions",
    );
    expect(root.getAttribute("aria-describedby")).toBe("sections-instructions");
    view.unmount();
  });

  it("accepts a render function for the list element", () => {
    const seen: Record<string, unknown>[] = [];
    const view = render(
      <SortableEngine
        items={ITEMS}
        frame={loop()}
        render={(elementProps, state) => {
          seen.push(state as Record<string, unknown>);
          return (
            <section {...(elementProps as Record<string, unknown>)} data-rendered="true">
              {elementProps.children as ReactNode}
            </section>
          );
        }}
      />,
    );
    const root = rootOf(view.container);
    expect(root.tagName).toBe("SECTION");
    expect(root.getAttribute("data-rendered")).toBe("true");
    expect(root.getAttribute("role")).toBe("list");
    expect(itemsOf(root)).toEqual(["a", "b", "c"]);
    expect(seen[0]?.phase).toBe("idle");
    view.unmount();
  });

  it("reports a drop through the controller's order while the host has not adopted", async () => {
    const engine = createSortableEngineController();
    const frame = loop();
    const onSortChange = vi.fn();
    const view = render(
      <SortableEngine controller={engine} items={ITEMS} frame={frame} onSortChange={onSortChange} />,
    );
    const root = rootOf(view.container);
    stubLayout(root);
    press(root, "a");
    travel(1);
    expect(rowOf(root, "a").getAttribute("data-dragging")).toBe("");
    expect(rowOf(root, "b").getAttribute("data-over")).toBe("");
    expect(engine.order()).toEqual(["b", "a", "c"]);
    release();
    await settle();
    expect(onSortChange).toHaveBeenCalledWith(["b", "a", "c"]);
    expect(engine.order()).toEqual(["a", "b", "c"]);
    view.unmount();
  });
});

/** The props the wrapper takes, so a breaking change is a type error here. */
const _props: SortableEngineProps = {
  items: ITEMS,
  orientation: "horizontal",
  handle: false,
};
void _props;
