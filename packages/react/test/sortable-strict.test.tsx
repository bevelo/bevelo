// The strict sortable boundary on React: the host composes the rows, React
// normalizes DOM input and owns capture/focus/measurement, and the primitive
// answers with state plus declarative part attributes.

import { axisLock } from "@ui-kit/dnd/modifiers";
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  SortableStrictAnnouncer,
  SortableStrictHandle,
  SortableStrictInstructions,
  SortableStrictItem,
  SortableStrictRoot,
} from "../src/sortable-strict";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;
    readonly isPrimary: boolean;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.pointerType = init.pointerType ?? "mouse";
      this.isPrimary = init.isPrimary ?? true;
    }
  }
  globalThis.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
}

const ROW = 40;
const ITEMS = ["a", "b", "c"] as const;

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

afterEach(() => {
  document.body.innerHTML = "";
});

function list(items: readonly string[] = ITEMS, onSortChange?: (ids: string[]) => void) {
  return (
    <SortableStrictRoot items={items} label="Sections" id="sections" onSortChange={onSortChange}>
      <SortableStrictInstructions />
      {items.map((id, index) => (
        <SortableStrictItem index={index} key={id}>
          Row {id}
        </SortableStrictItem>
      ))}
    </SortableStrictRoot>
  );
}

function rootOf(view: HTMLElement): HTMLElement {
  const found = view.querySelector<HTMLElement>('[role="list"]');
  if (found === null) throw new Error("no list");
  return found;
}

function row(view: HTMLElement, id: string): HTMLElement {
  const found = view.querySelector<HTMLElement>(`[data-id="${id}"]`);
  if (found === null) throw new Error(`no row ${id}`);
  return found;
}

function idsIn(view: HTMLElement): string[] {
  return [...view.querySelectorAll("[data-id]")].map((node) => node.getAttribute("data-id") ?? "");
}

function translateOf(element: HTMLElement): { x: number; y: number } | undefined {
  const match = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px, 0\)/.exec(element.style.transform);
  return match === null ? undefined : { x: Number(match[1]), y: Number(match[2]) };
}

function stubLayout(view: HTMLElement, offset = 0): void {
  for (const [index, id] of ITEMS.entries()) {
    const element = row(view, id);
    element.getBoundingClientRect = () =>
      ({
        x: 0,
        y: index * ROW - offset,
        top: index * ROW - offset,
        left: 0,
        width: 160,
        height: ROW,
        right: 160,
        bottom: index * ROW + ROW - offset,
        toJSON: () => ({}),
      }) as DOMRect;
  }
  act(() => {
    window.dispatchEvent(new Event("scroll"));
  });
}

function stubHorizontalLayout(view: HTMLElement): void {
  for (const [index, id] of ITEMS.entries()) {
    const element = row(view, id);
    element.getBoundingClientRect = () =>
      ({
        x: index * ROW,
        y: 0,
        top: 0,
        left: index * ROW,
        width: ROW,
        height: ROW,
        right: index * ROW + ROW,
        bottom: ROW,
        toJSON: () => ({}),
      }) as DOMRect;
  }
  act(() => {
    window.dispatchEvent(new Event("scroll"));
  });
}

function pointer(
  type: string,
  target: Element,
  at: { clientX: number; clientY: number; timeStamp?: number },
  init: PointerEventInit = {},
): void {
  act(() => {
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        button: 0,
        isPrimary: true,
        pointerType: "mouse",
        ...at,
        ...init,
      }),
    );
  });
}

function key(target: Element, name: string): void {
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
  });
}

function dragAToC(view: HTMLElement): HTMLElement {
  const element = row(view, "a");
  pointer("pointerdown", element, { clientX: 20, clientY: 20, timeStamp: 1000 });
  pointer("pointermove", element, { clientX: 20, clientY: 30, timeStamp: 1016 });
  pointer("pointermove", element, { clientX: 20, clientY: 100, timeStamp: 1032 });
  return element;
}

describe("SortableStrict composition", () => {
  it("renders the root, instructions and host-positioned rows", () => {
    const view = render(list());
    const root = rootOf(view.container);
    expect(root.getAttribute("aria-label")).toBe("Sections");
    expect(root.getAttribute("aria-describedby")).toBe("sections-instructions");
    expect(root.getAttribute("data-state")).toBe("idle");
    expect(view.container.querySelector("#sections-instructions")?.textContent).toContain("Space");
    expect(idsIn(view.container)).toEqual(["a", "b", "c"]);
    expect(row(view.container, "a").textContent).toBe("Row a");
    expect(row(view.container, "a").getAttribute("tabindex")).toBe("0");
    expect(row(view.container, "b").getAttribute("tabindex")).toBe("-1");
    view.unmount();
  });

  it("lets the host choose the compositional markup", () => {
    const view = render(
      <SortableStrictRoot items={["a"]} tag="ul">
        <SortableStrictItem index={0} tag="li" className="row">
          Custom row
        </SortableStrictItem>
      </SortableStrictRoot>,
    );
    const root = rootOf(view.container);
    expect(root.tagName).toBe("UL");
    const item = row(view.container, "a");
    expect(item.tagName).toBe("LI");
    expect(item.className).toBe("row");
    expect(item.textContent).toBe("Custom row");
    view.unmount();
  });

  it("drags with pointer facts, captures and releases on the element, and reports once", () => {
    const onSortChange = vi.fn();
    const view = render(list(ITEMS, onSortChange));
    stubLayout(view.container);
    const element = dragAToC(view.container);
    const capture = vi.fn();
    const releaseCapture = vi.fn();
    element.setPointerCapture = capture as never;
    element.releasePointerCapture = releaseCapture as never;

    expect(element.getAttribute("data-dragging")).toBe("");
    expect(row(view.container, "c").getAttribute("data-over")).toBe("");
    expect(translateOf(element)).toEqual({ x: 0, y: 80 });
    expect(translateOf(row(view.container, "b"))).toEqual({ x: 0, y: -40 });
    expect(idsIn(view.container)).toEqual(["a", "b", "c"]);

    pointer("pointerup", element, { clientX: 20, clientY: 100, timeStamp: 1048 });
    expect(onSortChange).toHaveBeenCalledTimes(1);
    expect(onSortChange).toHaveBeenCalledWith(["b", "c", "a"]);
    expect(rootOf(view.container).getAttribute("data-state")).toBe("idle");
    expect(element.hasAttribute("data-dragging")).toBe(false);
    expect(idsIn(view.container)).toEqual(["a", "b", "c"]);

    view.rerender(list(["b", "c", "a"], onSortChange));
    expect(idsIn(view.container)).toEqual(["b", "c", "a"]);
    view.unmount();
  });

  it("performs capture and release effects when the platform supports them", () => {
    const view = render(list());
    stubLayout(view.container);
    const element = row(view.container, "a");
    const capture = vi.fn();
    const releaseCapture = vi.fn();
    element.setPointerCapture = capture as never;
    element.releasePointerCapture = releaseCapture as never;

    pointer("pointerdown", element, { clientX: 20, clientY: 20, timeStamp: 1000 });
    expect(capture).toHaveBeenCalledWith(1);
    pointer("pointerup", element, { clientX: 20, clientY: 20, timeStamp: 1016 });
    expect(releaseCapture).toHaveBeenCalledWith(1);
    view.unmount();
  });

  it("ignores a non-primary or non-left press before the gesture starts", () => {
    const onSortChange = vi.fn();
    const view = render(list(ITEMS, onSortChange));
    stubLayout(view.container);
    const element = row(view.container, "a");
    pointer("pointerdown", element, { clientX: 20, clientY: 20 }, { button: 2 });
    pointer("pointermove", element, { clientX: 20, clientY: 100, timeStamp: 1016 });
    expect(rootOf(view.container).getAttribute("data-state")).toBe("idle");

    pointer("pointerdown", element, { clientX: 20, clientY: 20 }, { isPrimary: false });
    pointer("pointermove", element, { clientX: 20, clientY: 100, timeStamp: 1032 });
    expect(rootOf(view.container).getAttribute("data-state")).toBe("idle");
    expect(onSortChange).not.toHaveBeenCalled();
    view.unmount();
  });

  it("cancels without reporting and clears the prospective transforms", () => {
    const onSortChange = vi.fn();
    const view = render(list(ITEMS, onSortChange));
    stubLayout(view.container);
    const element = dragAToC(view.container);
    expect(translateOf(element)).toBeDefined();
    pointer("pointercancel", element, { clientX: 20, clientY: 100, timeStamp: 1048 });
    expect(onSortChange).not.toHaveBeenCalled();
    expect(rootOf(view.container).getAttribute("data-state")).toBe("idle");
    expect(translateOf(element)).toBeUndefined();
    view.unmount();
  });

  it("lifts, moves by the measured row pitch and drops from the keyboard", () => {
    const onSortChange = vi.fn();
    const view = render(list(ITEMS, onSortChange));
    stubLayout(view.container);
    const element = row(view.container, "a");

    key(element, "ArrowDown");
    expect(document.activeElement).toBe(row(view.container, "b"));
    key(row(view.container, "b"), "ArrowUp");
    expect(document.activeElement).toBe(element);

    key(element, " ");
    expect(rootOf(view.container).getAttribute("data-state")).toBe("dragging");
    key(element, "ArrowDown");
    expect(row(view.container, "b").getAttribute("data-over")).toBe("");
    key(element, "Enter");
    expect(onSortChange).toHaveBeenCalledWith(["b", "a", "c"]);
    expect(rootOf(view.container).getAttribute("data-state")).toBe("idle");
    view.unmount();
  });

  it("feeds fresh adapter measurements into collision when the page scrolls mid-drag", () => {
    const view = render(list());
    stubLayout(view.container);
    const element = row(view.container, "a");
    pointer("pointerdown", element, { clientX: 20, clientY: 20, timeStamp: 1000 });
    pointer("pointermove", element, { clientX: 20, clientY: 30, timeStamp: 1016 });
    pointer("pointermove", element, { clientX: 20, clientY: 80, timeStamp: 1032 });
    expect(row(view.container, "b").getAttribute("data-over")).toBe("");

    stubLayout(view.container, 60);
    expect(row(view.container, "b").hasAttribute("data-over")).toBe(false);
    expect(row(view.container, "c").getAttribute("data-over")).toBe("");
    expect(translateOf(element)?.y).toBeCloseTo(120);
    view.unmount();
  });

  it("activates a long press through an adapter-owned held-point tick", async () => {
    const view = render(
      <SortableStrictRoot
        items={ITEMS}
        label="Sections"
        id="sections"
        activationDistance={1000}
        activationDelayMs={20}
      >
        <SortableStrictInstructions />
        {ITEMS.map((id, index) => (
          <SortableStrictItem index={index} key={id}>Row {id}</SortableStrictItem>
        ))}
      </SortableStrictRoot>,
    );
    stubLayout(view.container);
    const element = row(view.container, "a");
    pointer("pointerdown", element, { clientX: 20, clientY: 20, timeStamp: 1000 });
    expect(rootOf(view.container).getAttribute("data-state")).toBe("pending");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 35));
    });
    expect(rootOf(view.container).getAttribute("data-state")).toBe("dragging");
    expect(element.getAttribute("data-dragging")).toBe("");
    view.unmount();
  });

  it("settles through the adapter's timer rather than a core-owned timeout", async () => {
    const onSortChange = vi.fn();
    const view = render(
      <SortableStrictRoot
        items={ITEMS}
        label="Sections"
        id="sections"
        settleDurationMs={20}
        onSortChange={onSortChange}
      >
        <SortableStrictInstructions />
        {ITEMS.map((id, index) => (
          <SortableStrictItem index={index} key={id}>Row {id}</SortableStrictItem>
        ))}
      </SortableStrictRoot>,
    );
    stubLayout(view.container);
    const element = dragAToC(view.container);
    pointer("pointermove", element, { clientX: 20, clientY: 110, timeStamp: 1040 });
    expect(translateOf(element)).toEqual({ x: 0, y: 90 });
    pointer("pointerup", element, { clientX: 20, clientY: 110, timeStamp: 1048 });
    expect(rootOf(view.container).getAttribute("data-state")).toBe("settling");
    expect(translateOf(element)).toEqual({ x: 0, y: 80 });
    expect(element.style.transition).toContain("transform");
    // The commit is a fact of the drop: the host learns the order now, and the
    // settle only governs how the rows converge, never when the commit arrives.
    expect(onSortChange).toHaveBeenCalledTimes(1);
    expect(onSortChange).toHaveBeenCalledWith(["b", "c", "a"]);

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 35));
    });
    expect(rootOf(view.container).getAttribute("data-state")).toBe("idle");
    // The settle does not report twice.
    expect(onSortChange).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("drags a horizontal composition with horizontal arrows", () => {
    const onSortChange = vi.fn();
    const view = render(
      <SortableStrictRoot
        items={ITEMS}
        orientation="horizontal"
        label="Sections"
        id="sections"
        onSortChange={onSortChange}
      >
        <SortableStrictInstructions />
        {ITEMS.map((id, index) => (
          <SortableStrictItem index={index} key={id}>Row {id}</SortableStrictItem>
        ))}
      </SortableStrictRoot>,
    );
    stubHorizontalLayout(view.container);
    const element = row(view.container, "a");
    key(element, " ");
    key(element, "ArrowRight");
    expect(row(view.container, "b").getAttribute("data-over")).toBe("");
    expect(translateOf(element)).toEqual({ x: 40, y: 0 });
    key(element, "Enter");
    expect(onSortChange).toHaveBeenCalledWith(["b", "a", "c"]);
    view.unmount();
  });


  it("writes lift, move and drop announcements into the host-rendered live region", () => {
    const view = render(
      <SortableStrictRoot items={ITEMS} label="Sections" id="sections">
        <SortableStrictInstructions />
        <SortableStrictAnnouncer />
        {ITEMS.map((id, index) => (
          <SortableStrictItem index={index} key={id}>Row {id}</SortableStrictItem>
        ))}
      </SortableStrictRoot>,
    );
    stubLayout(view.container);
    const announcer = view.container.querySelector<HTMLElement>('[data-part="announcer"]');
    expect(announcer?.getAttribute("aria-live")).toBe("polite");
    const element = row(view.container, "a");
    pointer("pointerdown", element, { clientX: 20, clientY: 20, timeStamp: 1000 });
    pointer("pointermove", element, { clientX: 20, clientY: 30, timeStamp: 1016 });
    expect(announcer?.textContent).toBe("a lifted.");

    pointer("pointermove", element, { clientX: 20, clientY: 100, timeStamp: 1032 });
    expect(announcer?.textContent).toBe("a moved to position 3 of 3.");

    pointer("pointerup", element, { clientX: 20, clientY: 100, timeStamp: 1048 });
    expect(announcer?.textContent).toBe("a dropped at position 3 of 3.");
    view.unmount();
  });

  it("autoscrolls through adapter-owned timers and stops when the drop ends", async () => {
    const view = render(
      <SortableStrictRoot items={ITEMS} label="Sections" id="sections" autoScroll>
        <SortableStrictInstructions />
        {ITEMS.map((id, index) => (
          <SortableStrictItem index={index} key={id}>Row {id}</SortableStrictItem>
        ))}
      </SortableStrictRoot>,
    );
    const root = rootOf(view.container);
    Object.defineProperty(root, "clientHeight", { configurable: true, value: 100 });
    Object.defineProperty(root, "scrollHeight", { configurable: true, value: 400 });
    root.getBoundingClientRect = () =>
      ({
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        width: 160,
        height: 100,
        right: 160,
        bottom: 100,
        toJSON: () => ({}),
      }) as DOMRect;
    for (const [index, id] of ITEMS.entries()) {
      const element = row(view.container, id);
      element.getBoundingClientRect = () =>
        ({
          x: 0,
          y: index * ROW - root.scrollTop,
          top: index * ROW - root.scrollTop,
          left: 0,
          width: 160,
          height: ROW,
          right: 160,
          bottom: index * ROW + ROW - root.scrollTop,
          toJSON: () => ({}),
        }) as DOMRect;
    }
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });

    const element = row(view.container, "a");
    pointer("pointerdown", element, { clientX: 20, clientY: 20, timeStamp: 1000 });
    pointer("pointermove", element, { clientX: 20, clientY: 30, timeStamp: 1016 });
    pointer("pointermove", element, { clientX: 20, clientY: 95, timeStamp: 1032 });
    expect(rootOf(view.container).getAttribute("data-state")).toBe("dragging");

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
    expect(root.scrollTop).toBeGreaterThan(0);
    const stoppedAt = root.scrollTop;

    pointer("pointerup", element, { clientX: 20, clientY: 95, timeStamp: 1048 });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
    expect(root.scrollTop).toBe(stoppedAt);
    view.unmount();
  });

  it("starts a pointer drag only from the composed handle when handleOnly is set", () => {
    const view = render(
      <SortableStrictRoot items={ITEMS} label="Sections" id="sections" handleOnly>
        <SortableStrictInstructions />
        {ITEMS.map((id, index) => (
          <SortableStrictItem index={index} key={id}>
            <SortableStrictHandle index={index}>Grip {id}</SortableStrictHandle>
            Row {id}
          </SortableStrictItem>
        ))}
      </SortableStrictRoot>,
    );
    stubLayout(view.container);
    const root = rootOf(view.container);
    const element = row(view.container, "a");
    const handle = element.querySelector<HTMLElement>('[data-part="handle"]');
    expect(handle?.getAttribute("data-handle-for")).toBe("a");
    if (handle === null) throw new Error("missing handle");

    pointer("pointerdown", element, { clientX: 20, clientY: 20, timeStamp: 1000 });
    pointer("pointermove", element, { clientX: 20, clientY: 30, timeStamp: 1016 });
    expect(root.getAttribute("data-state")).toBe("idle");
    pointer("pointerup", element, { clientX: 20, clientY: 30, timeStamp: 1032 });

    pointer("pointerdown", handle, { clientX: 20, clientY: 20, timeStamp: 1048 });
    pointer("pointermove", element, { clientX: 20, clientY: 30, timeStamp: 1064 });
    expect(root.getAttribute("data-state")).toBe("dragging");
    expect(element.getAttribute("data-dragging")).toBe("");
    view.unmount();
  });

  it("runs pure modifiers before collision and declarative transforms", () => {
    const view = render(
      <SortableStrictRoot items={ITEMS} label="Sections" id="sections" modifiers={[axisLock("y")]}>
        <SortableStrictInstructions />
        {ITEMS.map((id, index) => (
          <SortableStrictItem index={index} key={id}>Row {id}</SortableStrictItem>
        ))}
      </SortableStrictRoot>,
    );
    stubLayout(view.container);
    const element = row(view.container, "a");
    pointer("pointerdown", element, { clientX: 20, clientY: 20, timeStamp: 1000 });
    pointer("pointermove", element, { clientX: 30, clientY: 30, timeStamp: 1016 });
    pointer("pointermove", element, { clientX: 100, clientY: 100, timeStamp: 1032 });

    expect(translateOf(element)).toEqual({ x: 80, y: 0 });
    expect(row(view.container, "b").getAttribute("data-over")).toBeNull();
    expect(row(view.container, "c").getAttribute("data-over")).toBeNull();
    expect(idsIn(view.container)).toEqual(["a", "b", "c"]);
    view.unmount();
  });

  it("supplies adapter-measured viewport facts to modifiers", () => {
    const useViewportWidth = (state: { readonly viewport: { readonly width: number }; readonly point: { readonly y: number }; readonly delta: { readonly y: number } }) => ({
      x: state.viewport.width,
      y: state.point.y - state.delta.y,
    });
    const view = render(
      <SortableStrictRoot items={ITEMS} label="Sections" id="sections" modifiers={[useViewportWidth]}>
        <SortableStrictInstructions />
        {ITEMS.map((id, index) => (
          <SortableStrictItem index={index} key={id}>Row {id}</SortableStrictItem>
        ))}
      </SortableStrictRoot>,
    );
    stubLayout(view.container);
    const element = row(view.container, "a");
    pointer("pointerdown", element, { clientX: 20, clientY: 20, timeStamp: 1000 });
    pointer("pointermove", element, { clientX: 30, clientY: 30, timeStamp: 1016 });
    pointer("pointermove", element, { clientX: 100, clientY: 100, timeStamp: 1032 });

    expect(translateOf(element)?.x).toBe(window.innerWidth);
    expect(translateOf(element)?.y).toBe(0);
    view.unmount();
  });
});

describe("SortableStrict multi-select composition", () => {
  const GROUP_ITEMS = ["a", "b", "c", "d", "e"] as const;

  function groupList(onSortChange?: (ids: string[]) => void, onSelectionChange?: (ids: string[]) => void) {
    return (
      <SortableStrictRoot
        items={GROUP_ITEMS}
        multiSelect
        selectedIds={["b", "d"]}
        label="Sections"
        id="sections"
        onSortChange={onSortChange}
        onSelectionChange={onSelectionChange}
      >
        <SortableStrictInstructions />
        {GROUP_ITEMS.map((id, index) => (
          <SortableStrictItem index={index} key={id}>Row {id}</SortableStrictItem>
        ))}
      </SortableStrictRoot>
    );
  }

  function stubGroupLayout(view: HTMLElement): void {
    for (const [index, id] of GROUP_ITEMS.entries()) {
      const element = row(view, id);
      element.getBoundingClientRect = () =>
        ({
          x: 0,
          y: index * ROW,
          top: index * ROW,
          left: 0,
          width: 160,
          height: ROW,
          right: 160,
          bottom: index * ROW + ROW,
          toJSON: () => ({}),
        }) as DOMRect;
    }
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
  }

  it("drags the selected cargo through the same composed rows", () => {
    const onSortChange = vi.fn();
    const view = render(groupList(onSortChange));
    stubGroupLayout(view.container);
    const primary = row(view.container, "b");
    pointer("pointerdown", primary, { clientX: 20, clientY: 60, timeStamp: 1000 });
    pointer("pointermove", primary, { clientX: 20, clientY: 70, timeStamp: 1016 });
    pointer("pointermove", primary, { clientX: 20, clientY: 140, timeStamp: 1032 });

    expect(primary.getAttribute("data-active")).toBe("");
    expect(primary.getAttribute("data-dragging")).toBe("");
    expect(row(view.container, "d").getAttribute("data-dragging")).toBe("");
    expect(row(view.container, "d").getAttribute("data-active")).toBeNull();
    expect(translateOf(primary)).toEqual({ x: 0, y: 80 });
    expect(translateOf(row(view.container, "d"))).toEqual({ x: 0, y: 80 });
    expect(translateOf(row(view.container, "c"))).toEqual({ x: 0, y: -40 });
    expect(row(view.container, "c").getAttribute("data-over")).toBe("");

    pointer("pointerup", primary, { clientX: 20, clientY: 140, timeStamp: 1048 });
    expect(onSortChange).toHaveBeenCalledTimes(1);
    expect(onSortChange).toHaveBeenCalledWith(["a", "c", "b", "d", "e"]);
    view.unmount();
  });

  it("routes selection collapse through the adapter as a plain fact", () => {
    const onSelectionChange = vi.fn();
    const view = render(groupList(undefined, onSelectionChange));
    stubGroupLayout(view.container);
    pointer("pointerdown", row(view.container, "c"), { clientX: 20, clientY: 100, timeStamp: 1000 });
    expect(onSelectionChange).toHaveBeenCalledTimes(1);
    expect(onSelectionChange).toHaveBeenCalledWith(["c"]);
    expect(row(view.container, "c").getAttribute("data-dragging")).toBe("");
    expect(row(view.container, "d").getAttribute("data-dragging")).toBeNull();
    view.unmount();
  });
});
