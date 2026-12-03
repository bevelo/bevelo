// useVirtualizer on a mounted Vue list: the rendered window follows scroll, a measured row
// re-lays out, a prepend keeps the first visible row in place, and a keyboard drag in a
// virtual drop zone keeps the dragged row rendered after the window has left it. jsdom has
// no layout, so the scroller reports its metrics from a backing offset.

import { mount } from "@vue/test-utils";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h, nextTick, shallowRef, useTemplateRef } from "vue";
import type { PropType } from "vue";
import { applyListDrop } from "@bevelo/dnd/apply";
import { createManualFrameLoop } from "@bevelo/runtime";
import type { ManualFrameLoop } from "@bevelo/runtime";
import { virtualZones } from "@bevelo/dnd/dom";
import { useDnd, useDragItem, useDropZone } from "../src/dnd";
import type { Dnd } from "../src/dnd";
import { useVirtualizer } from "../src/virtual";

class FakeObserver {
  static current: FakeObserver | null = null;
  constructor(readonly callback: (entries: ResizeObserverEntry[]) => void) {
    FakeObserver.current = this;
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", FakeObserver);
  Object.assign(window, { ResizeObserver: FakeObserver });
});

afterEach(() => {
  document.body.replaceChildren();
});

/** Reports `el` at `height` px and waits for the document frame to deliver it. */
async function resize(el: Element, height: number): Promise<void> {
  FakeObserver.current!.callback([
    { target: el, borderBoxSize: [{ inlineSize: 300, blockSize: height }], contentRect: { width: 300, height } } as unknown as ResizeObserverEntry,
  ]);
  await new Promise((done) => setTimeout(done, 50));
}

function box(el: HTMLElement): void {
  el.getBoundingClientRect = () => new DOMRect(0, 0, 300, 100);
}

/** A 300 x 100 scroller at the viewport origin whose offset lives in `backing.y`. */
function stubScroller(el: HTMLElement, backing: { y: number }): void {
  const values: Record<string, () => number> = {
    scrollTop: () => backing.y,
    scrollLeft: () => 0,
    clientHeight: () => 100,
    clientWidth: () => 300,
    clientTop: () => 0,
    clientLeft: () => 0,
  };
  for (const [name, get] of Object.entries(values)) Object.defineProperty(el, name, { configurable: true, get });
  box(el);
  el.scrollTo = ((options: ScrollToOptions) => {
    if (options.top !== undefined) backing.y = options.top;
  }) as Element["scrollTo"];
}

const Row = defineComponent({
  props: {
    dnd: { type: Object as PropType<Dnd<"move">>, required: true },
    id: { type: String, required: true },
    measure: { type: Function as PropType<(el: Element | null) => void>, required: true },
  },
  setup(props) {
    const item = useDragItem(props.dnd, () => props.id);
    return () =>
      h("div", {
        ref: (el) => {
          item.ref(el as Element | null);
          props.measure(el as Element | null);
        },
        "data-key": props.id,
        ...item.attrs.value,
      }, props.id);
  },
});

/** A draggable virtual list of keys; a drop reorders the host's keys. */
function mountList(initial: string[]) {
  const frame: ManualFrameLoop = createManualFrameLoop();
  const keys = shallowRef(initial);
  const backing = { y: 0 };
  const List = defineComponent({
    setup() {
      const scroller = useTemplateRef<HTMLElement>("scroller");
      const list = useVirtualizer(() => ({
        scroller: scroller.value,
        count: keys.value.length,
        key: (i: number) => keys.value[i]!,
        estimate: 20,
        overscan: 0,
        frame,
      }));
      const dnd = useDnd({
        plugins: [virtualZones()],
        frame,
        onDrop: (result) => (keys.value = applyListDrop(keys.value, result, { key: (k) => k })),
      });
      const zone = useDropZone(dnd, () => ({ id: "rows", source: list.source }));
      return { list, dnd, zone };
    },
    render() {
      const { list, dnd, zone } = this;
      return h("div", { ref: "scroller", style: "overflow: auto" }, [
        h(
          "div",
          { ref: zone.ref, style: { height: `${list.total.value}px`, position: "relative" } },
          list.items.value.map((item) =>
            h(Row, { key: item.key, dnd, id: item.key, measure: list.measure, "data-retained": item.retained ? "" : undefined }),
          ),
        ),
      ]);
    },
  });
  const wrapper = mount(List, { attachTo: document.body });
  const root = wrapper.element as HTMLElement;
  stubScroller(root, backing);
  box(root.firstElementChild as HTMLElement);
  const tick = async (frames = 3): Promise<void> => {
    await nextTick();
    for (let i = 0; i < frames; i += 1) {
      frame.request();
      frame.advance(16);
    }
    await nextTick();
  };
  const rendered = (): string[] => [...root.querySelectorAll<HTMLElement>("[data-key]")].map((el) => el.dataset.key!);
  const scrollTo = async (y: number): Promise<void> => {
    backing.y = y;
    await tick();
  };
  return { wrapper, root, keys, backing, tick, rendered, scrollTo, list: () => (wrapper.vm as unknown as { list: ReturnType<typeof useVirtualizer> }).list };
}

const range = (prefix: string, n: number): string[] => Array.from({ length: n }, (_, i) => prefix + i);

describe("useVirtualizer on Vue", () => {
  it("renders the window, follows scroll and re-lays out a measured row", async () => {
    const view = mountList(range("k", 1000));
    await view.tick();
    expect(view.rendered()).toEqual(["k0", "k1", "k2", "k3", "k4"]);
    expect(view.list().total.value).toBe(20_000);
    await view.scrollTo(500);
    expect(view.rendered()).toEqual(["k25", "k26", "k27", "k28", "k29"]);
    const k26 = view.root.querySelector<HTMLElement>('[data-key="k26"]')!;
    await resize(k26, 50);
    await view.tick();
    expect(view.list().total.value).toBe(999 * 20 + 50);
    expect(view.list().items.value.find((item) => item.key === "k27")?.start).toBe(26 * 20 + 50);
    view.wrapper.unmount();
  });

  it("keeps the first visible row at the same pixel when rows are prepended", async () => {
    const view = mountList(range("k", 100));
    await view.tick();
    await view.scrollTo(1005);
    const firstVisible = (): string => view.list().items.value.find((item) => item.end > view.backing.y)!.key;
    expect(firstVisible()).toBe("k50");
    const pixel = view.list().items.value.find((item) => item.key === "k50")!.start - view.backing.y;
    view.keys.value = [...range("new", 50), ...range("k", 100)];
    await nextTick();
    await view.tick();
    expect(view.backing.y).toBe(1005 + 50 * 20);
    expect(firstVisible()).toBe("k50");
    expect(view.list().items.value.find((item) => item.key === "k50")!.start - view.backing.y).toBe(pixel);
    expect(view.rendered()[0]).toBe("k50");
  });

  it("keeps the dragged row rendered while a keyboard drag scrolls the window past it", async () => {
    const view = mountList(range("k", 100));
    await view.tick();
    const k0 = view.root.querySelector<HTMLElement>('[data-key="k0"]')!;
    k0.focus();
    k0.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }));
    for (let i = 0; i < 30; i += 1) k0.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    await view.tick(6);
    expect(view.backing.y).toBeGreaterThan(400);
    expect(view.rendered()).toContain("k0");
    expect(view.list().items.value.find((item) => item.key === "k0")?.retained).toBe(true);
    expect(view.rendered()).toContain("k31");
    k0.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }));
    await nextTick();
    await view.tick(4);
    expect(view.keys.value.indexOf("k0")).toBe(30);
    expect(view.list().items.value.some((item) => item.retained)).toBe(false);
    expect(view.rendered()).toContain("k0");
  });
});
