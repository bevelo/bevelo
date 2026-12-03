// The canonical sortable list on Solid's headless path: the primitive owns the drag,
// the keyboard and the aria wiring; Solid owns every element. These tests pin the
// markup, the controlled contract, the DOM ref and controller, the keyed-row identity
// (a reorder moves nodes rather than rebuilding them) and the removal path Solid
// reports through a row's own cleanup rather than through a ref call.
//
// Every drag test passes `animateGaps={false}`, which is the primitive's synchronous
// render: the displaced rows are written in the pointer's own tick, so the assertions
// do not race a frame loop. (The animated path is covered by the core primitive's test,
// which drives a manual loop; `@bevelo/runtime` is not a dependency of this package, so
// this test has no manual loop of its own.)

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { JSX } from "solid-js";
import {
  SortableEngine,
  createSortableEngineController,
} from "../src/sortable-engine";
import type { SortableEngineProps } from "../src/sortable-engine";

const ROW = 100;
const ITEMS = ["a", "b", "c"] as const;
const HANDLE_GLYPH = "\u28ff";

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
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

/** The translate the drag engine writes through its `--bevelo-drag-*` properties. */
const translateOf = (element: Element): { x: number; y: number } | undefined => {
  const style = (element as HTMLElement).style;
  const x = style.getPropertyValue("--bevelo-drag-x");
  const y = style.getPropertyValue("--bevelo-drag-y");
  return x === "" && y === "" ? undefined : { x: parseFloat(x) || 0, y: parseFloat(y) || 0 };
};

/** The drag engine reads moves and writes its paint in animation frames. */
const frames = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 40));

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

/** Declares the geometry jsdom lacks: the list box and rows painted with the engine's translate. */
function stubLayout(root: HTMLElement, orientation: "vertical" | "horizontal" = "vertical"): void {
  const ids = itemsOf(root);
  const length = ids.length * ROW;
  root.getBoundingClientRect = () =>
    ({ x: 0, y: 0, top: 0, left: 0, width: orientation === "vertical" ? 200 : length, height: orientation === "vertical" ? length : 200, right: 200, bottom: length, toJSON: () => ({}) }) as DOMRect;
  for (const [index, id] of ids.entries()) {
    const element = rowOf(root, id);
    const width = orientation === "vertical" ? 200 : ROW;
    const height = orientation === "vertical" ? ROW : 200;
    element.getBoundingClientRect = () => {
      const by = translateOf(element) ?? { x: 0, y: 0 };
      const x = (orientation === "vertical" ? 0 : index * ROW) + by.x;
      const y = (orientation === "vertical" ? index * ROW : 0) + by.y;
      return { x, y, top: y, left: x, width, height, right: x + width, bottom: y + height, toJSON: () => ({}) } as DOMRect;
    };
  }
}

function press(root: HTMLElement, id: string): void {
  rowOf(root, id).dispatchEvent(pointerEvent("pointerdown", { clientX: 20, clientY: 50 }));
}

function travel(toIndex: number, orientation: "vertical" | "horizontal" = "vertical"): void {
  if (orientation === "vertical") {
    document.dispatchEvent(pointerEvent("pointermove", { clientX: 20, clientY: 62, timeStamp: 1016 }));
    document.dispatchEvent(
      // The row lifts at the activation travel; this puts its centre 28px past the target's midpoint.
      pointerEvent("pointermove", { clientX: 20, clientY: 50 + toIndex * ROW + 40, timeStamp: 1032 }),
    );
    return;
  }
  document.dispatchEvent(pointerEvent("pointermove", { clientX: 62, clientY: 20, timeStamp: 1016 }));
  document.dispatchEvent(
    pointerEvent("pointermove", { clientX: 50 + toIndex * ROW + 40, clientY: 20, timeStamp: 1032 }),
  );
}

function release(): void {
  document.dispatchEvent(pointerEvent("pointerup", { clientX: 20, clientY: 170 }));
}

function key(target: Element, name: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
}

/** Lets the primitive's deferred element bookkeeping run. */
function microtask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe("Solid SortableEngine", () => {
  it("renders a labelled list, the instructions first and one roving row per item", () => {
    const view = renderView(() => (
      <SortableEngine items={ITEMS} label="Sections" animateGaps={false} />
    ));
    const root = rootOf(view);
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
    expect(view.childElementCount).toBe(1);
  });

  it("keeps host data attributes on the list and joins a class", () => {
    const view = renderView(() => (
      <SortableEngine items={ITEMS} class="board" data-tone="quiet" animateGaps={false} />
    ));
    const root = rootOf(view);
    expect(root.className).toBe("board");
    expect(root.getAttribute("data-tone")).toBe("quiet");
  });

  it("drags past the activation distance and reports the order once", async () => {
    const calls: string[][] = [];
    const view = renderView(() => (
      <SortableEngine items={ITEMS} animateGaps={false} onSortChange={(ids) => calls.push(ids)} />
    ));
    const root = rootOf(view);
    stubLayout(root);
    press(root, "a");
    travel(1);
    await frames();

    expect(root.getAttribute("data-state")).toBe("dragging");
    expect(rowOf(root, "a").getAttribute("data-dragging")).toBe("");
    expect(rowOf(root, "b").getAttribute("data-over")).toBe("");
    // The row lifts where the activation travel left it, then follows the pointer.
    expect(translateOf(rowOf(root, "a"))).toEqual({ x: 0, y: 128 });
    expect(translateOf(rowOf(root, "b"))).toEqual({ x: 0, y: -ROW });

    release();
    expect(calls).toEqual([["b", "a", "c"]]);
    expect(root.getAttribute("data-state")).not.toBe("dragging");
    // Controlled: the rendered order is still the one the props gave.
    expect(itemsOf(root)).toEqual(["a", "b", "c"]);
  });

  it("adopts a host reorder through a signal and measures it before the next drag", async () => {
    const calls: string[][] = [];
    const [items, setItems] = createSignal<readonly string[]>(ITEMS);
    const view = renderView(() => (
      <SortableEngine
        items={items()}
        animateGaps={false}
        onSortChange={(ids) => {
          calls.push(ids);
          // The host adopts synchronously, inside the callback: Solid's effects run
          // in the signal write, so the held offsets clear in that same flush.
          setItems(ids);
        }}
      />
    ));
    const root = rootOf(view);
    stubLayout(root);
    press(root, "a");
    travel(1);
    await frames();
    release();
    expect(calls).toEqual([["b", "a", "c"]]);
    expect(itemsOf(root)).toEqual(["b", "a", "c"]);
    // The engine lets go of the rows once the adoption lands.
    await frames();
    expect(translateOf(rowOf(root, "b"))).toBeUndefined();
    expect(translateOf(rowOf(root, "a"))).toBeUndefined();

    stubLayout(root);
    press(root, "b");
    travel(1);
    await frames();
    expect(rowOf(root, "a").getAttribute("data-over")).toBe("");
    release();
    expect(calls).toEqual([
      ["b", "a", "c"],
      ["a", "b", "c"],
    ]);
    expect(itemsOf(root)).toEqual(["a", "b", "c"]);
  });

  it("lifts, moves and drops with the keyboard, announcing each move", async () => {
    const messages: string[] = [];
    const calls: string[][] = [];
    const view = renderView(() => (
      <SortableEngine
        items={ITEMS}
        animateGaps={false}
        reducedMotion
        announce={(message) => messages.push(message)}
        onSortChange={(ids) => calls.push(ids)}
      />
    ));
    const root = rootOf(view);
    stubLayout(root);
    rowOf(root, "a").focus();

    key(rowOf(root, "a"), " ");
    expect(root.getAttribute("data-state")).toBe("dragging");
    key(rowOf(root, "a"), "ArrowDown");
    expect(rowOf(root, "b").getAttribute("data-over")).toBe("");
    expect(messages.some((message) => message.includes("moved position 2 of 3"))).toBe(true);
    await frames();
    expect(translateOf(rowOf(root, "a"))).toEqual({ x: 0, y: ROW });
    expect(translateOf(rowOf(root, "b"))).toEqual({ x: 0, y: -ROW });

    key(rowOf(root, "a"), " ");
    expect(calls).toEqual([["b", "a", "c"]]);
    expect(root.getAttribute("data-state")).not.toBe("dragging");
    expect(document.activeElement).toBe(rowOf(root, "a"));
  });

  it("moves the roving tab stop with the arrows and ignores the cross axis", () => {
    const view = renderView(() => <SortableEngine items={ITEMS} animateGaps={false} />);
    const root = rootOf(view);
    key(rowOf(root, "a"), "ArrowDown");
    expect(tabbable(root)[0]?.getAttribute("data-id")).toBe("b");
    expect(document.activeElement).toBe(rowOf(root, "b"));
    key(rowOf(root, "b"), "ArrowRight");
    expect(tabbable(root)[0]?.getAttribute("data-id")).toBe("b");
    key(rowOf(root, "b"), "ArrowUp");
    expect(tabbable(root)[0]?.getAttribute("data-id")).toBe("a");
  });

  it("renders the handle glyph and drags from it only", async () => {
    const calls: string[][] = [];
    const view = renderView(() => (
      <SortableEngine
        items={ITEMS}
        animateGaps={false}
        handle
        onSortChange={(ids) => calls.push(ids)}
      />
    ));
    const root = rootOf(view);
    stubLayout(root);
    const glyph = rowOf(root, "a").querySelector('[data-part="handle"]');
    expect(glyph?.textContent).toBe(HANDLE_GLYPH);
    expect(glyph?.getAttribute("aria-hidden")).toBe("true");

    // The row body is not a drag surface when a handle exists.
    press(root, "a");
    travel(1);
    release();
    expect(calls).toEqual([]);

    glyph?.dispatchEvent(pointerEvent("pointerdown", { clientX: 20, clientY: 50 }));
    travel(1);
    await frames();
    expect(rowOf(root, "b").getAttribute("data-over")).toBe("");
    release();
    expect(calls).toEqual([["b", "a", "c"]]);
  });

  it("hands ref the list element and detaches the controller on cleanup", () => {
    const list = createSortableEngineController();
    let element: HTMLElement | undefined;
    const view = renderView(() => (
      <SortableEngine
        items={ITEMS}
        animateGaps={false}
        controller={list}
        ref={(node: unknown) => {
          element = node instanceof HTMLElement ? node : undefined;
        }}
      />
    ));
    const root = rootOf(view);
    expect(element).toBe(root);
    expect(list.order()).toEqual(["a", "b", "c"]);
    dispose?.();
    dispose = undefined;
    expect(() => list.order()).toThrow(/not mounted/);
  });

  it("cancels a keyboard drag through the controller without committing", async () => {
    const calls: string[][] = [];
    const list = createSortableEngineController();
    const view = renderView(() => (
      <SortableEngine
        items={ITEMS}
        animateGaps={false}
        reducedMotion
        controller={list}
        onSortChange={(ids) => calls.push(ids)}
      />
    ));
    const root = rootOf(view);
    stubLayout(root);
    key(rowOf(root, "a"), " ");
    key(rowOf(root, "a"), "ArrowDown");
    list.cancel();
    await frames();
    expect(calls).toEqual([]);
    expect(root.getAttribute("data-state")).toBe("idle");
    expect(list.order()).toEqual(["a", "b", "c"]);
  });

  it("refuses to lift or drag while disabled", () => {
    const calls: string[][] = [];
    const view = renderView(() => (
      <SortableEngine
        items={ITEMS}
        animateGaps={false}
        disabled
        onSortChange={(ids) => calls.push(ids)}
      />
    ));
    const root = rootOf(view);
    stubLayout(root);
    expect(root.getAttribute("data-disabled")).toBe("");
    expect(tabbable(root)).toHaveLength(0);
    key(rowOf(root, "a"), " ");
    press(root, "a");
    travel(1);
    release();
    expect(calls).toEqual([]);
    expect(root.getAttribute("data-state")).toBe("idle");
  });

  it("removes a row through the keyed list and drags the remaining ones", async () => {
    const calls: string[][] = [];
    const [items, setItems] = createSignal<readonly string[]>(["a", "b", "c"]);
    const view = renderView(() => (
      <SortableEngine
        items={items()}
        animateGaps={false}
        onSortChange={(ids) => {
          calls.push(ids);
          setItems(ids);
        }}
      />
    ));
    const root = rootOf(view);
    setItems(["a", "b"]);
    await microtask();
    expect(itemsOf(root)).toEqual(["a", "b"]);

    stubLayout(root);
    press(root, "a");
    travel(1);
    await frames();
    expect(rowOf(root, "b").getAttribute("data-over")).toBe("");
    release();
    expect(calls).toEqual([["b", "a"]]);
    expect(itemsOf(root)).toEqual(["b", "a"]);
  });

  it("accepts a render function for the list element", () => {
    const seen: Record<string, unknown>[] = [];
    const view = renderView(() => (
      <SortableEngine
        items={ITEMS}
        animateGaps={false}
        render={(elementProps, state) => {
          seen.push(state as Record<string, unknown>);
          return (
            <section {...(elementProps as Record<string, unknown>)} data-rendered="true">
              {elementProps.children as JSX.Element}
            </section>
          );
        }}
      />
    ));
    const root = rootOf(view);
    expect(root.tagName).toBe("SECTION");
    expect(root.getAttribute("data-rendered")).toBe("true");
    expect(root.getAttribute("role")).toBe("list");
    expect(itemsOf(root)).toEqual(["a", "b", "c"]);
    expect(seen[0]?.phase).toBe("idle");
  });

  it("keeps a host's id prefix for the instructions element", () => {
    const view = renderView(() => (
      <SortableEngine items={ITEMS} id="sections" animateGaps={false} />
    ));
    const root = rootOf(view);
    expect(root.querySelector('[data-part="instructions"]')?.getAttribute("id")).toBe(
      "sections-instructions",
    );
    expect(root.getAttribute("aria-describedby")).toBe("sections-instructions");
  });

  it("uses a seeded instructions id so a server render and hydration agree", () => {
    const view = renderView(() => <SortableEngine items={ITEMS} animateGaps={false} />);
    const root = rootOf(view);
    const id = root.querySelector('[data-part="instructions"]')?.getAttribute("id") ?? "";
    expect(id).toMatch(/^bevelo-strict-sortable-instructions-[a-zA-Z0-9_-]+$/u);
  });

  it("unmounts mid-drag without touching a disposed owner", () => {
    const view = renderView(() => <SortableEngine items={ITEMS} animateGaps={false} />);
    const root = rootOf(view);
    stubLayout(root);
    press(root, "a");
    travel(1);
    expect(root.getAttribute("data-state")).toBe("dragging");
    expect(() => {
      dispose?.();
      dispose = undefined;
    }).not.toThrow();
  });

  it("switches the axis without recreating the rows", () => {
    const [orientation, setOrientation] = createSignal<"vertical" | "horizontal">("vertical");
    const view = renderView(() => (
      <SortableEngine items={ITEMS} orientation={orientation()} animateGaps={false} />
    ));
    const root = rootOf(view);
    const first = rowOf(root, "a");
    setOrientation("horizontal");
    expect(root.getAttribute("data-orientation")).toBe("horizontal");
    expect(rowOf(root, "a")).toBe(first);
  });
});

/** The props the wrapper takes, so a breaking change is a type error here. */
const _props = {
  items: ITEMS,
  orientation: "horizontal",
  handle: false,
} satisfies SortableEngineProps;
void _props;
