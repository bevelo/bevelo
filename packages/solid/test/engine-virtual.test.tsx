// The ./virtual primitive in a real Solid tree, against a stubbed 100 px scroller: rows come
// from a keys signal, a manual frame loop decides when the engine reads the scroll offset,
// and the rendered DOM is what the assertions read. The last test hands the virtualizer's
// source to a ./dnd zone and drags a row far out of the window.

import { createManualFrameLoop } from "@bevelo/runtime";
import type { ManualFrameLoop } from "@bevelo/runtime";
import { For, createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { virtualZones } from "@bevelo/dnd/dom";
import { createDragDrop, createDragItem, createDropZone } from "../src/dnd";
import { createVirtualItems } from "../src/virtual";

const ROW = 20;

let frame: ManualFrameLoop;
let dispose: (() => void) | undefined;

/** A 300 x 100 scroller whose offset lives in `backing`, and which records its scrolls. */
function scroller(backing: { y: number }): HTMLDivElement {
  const el = document.createElement("div");
  const metrics: Record<string, () => number> = {
    scrollTop: () => backing.y,
    scrollLeft: () => 0,
    clientWidth: () => 300,
    clientHeight: () => 100,
    clientLeft: () => 0,
    clientTop: () => 0,
  };
  for (const [name, get] of Object.entries(metrics)) Object.defineProperty(el, name, { configurable: true, get });
  el.getBoundingClientRect = () => new DOMRect(0, 0, 300, 100);
  el.scrollTo = ((options: ScrollToOptions) => {
    if (options.top !== undefined) backing.y = options.top;
  }) as HTMLElement["scrollTo"];
  document.body.append(el);
  return el;
}

const keys = (prefix: string, count: number): string[] => Array.from({ length: count }, (_, i) => prefix + i);

function mount(initial: readonly string[], withDnd = false) {
  frame = createManualFrameLoop();
  const backing = { y: 0 };
  const el = scroller(backing);
  const [rows, setRows] = createSignal(initial);
  const drops: unknown[] = [];
  dispose = render(() => {
    const list = createVirtualItems(() => ({ scroller: el, count: rows().length, key: (i) => rows()[i]!, estimate: ROW, overscan: 1, frame }));
    const dnd = withDnd ? createDragDrop(() => ({ plugins: [virtualZones()], frame, onDrop: (result) => drops.push(result) })) : null;
    const zone = dnd === null ? null : createDropZone(dnd, () => ({ id: "rows", source: list.virtualizer.source }));
    return (
      <div ref={zone?.ref} style={{ height: `${list.total()}px` }}>
        <For each={list.rows()}>
          {(row) => {
            const drag = dnd === null ? null : createDragItem(dnd, () => row.key);
            return (
              <div ref={drag?.ref} data-key={row.key} data-retained={row.retained() ? "" : undefined} {...drag?.attrs()}>
                {row.key}
              </div>
            );
          }}
        </For>
      </div>
    );
  }, el);
  const tick = (frames = 3): void => {
    for (let i = 0; i < frames; i += 1) {
      frame.request();
      frame.advance(16);
    }
  };
  tick();
  const rendered = (): string[] => [...el.querySelectorAll<HTMLElement>("[data-key]")].map((row) => row.dataset.key!);
  const scrollTo = (y: number): void => {
    backing.y = y;
    tick();
  };
  return { el, backing, setRows, rendered, scrollTo, tick, drops };
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("Solid createVirtualItems", () => {
  it("renders the window plus overscan and follows the scroll", () => {
    const { el, rendered, scrollTo } = mount(keys("k", 1000));
    expect(rendered()).toEqual(keys("k", 6));
    expect((el.firstElementChild as HTMLElement).style.height).toBe("20000px");
    scrollTo(500);
    expect(rendered()).toEqual(["k24", "k25", "k26", "k27", "k28", "k29", "k30"]);
    const k26 = el.querySelector('[data-key="k26"]');
    scrollTo(520);
    expect(rendered()[0]).toBe("k25");
    expect(el.querySelector('[data-key="k26"]')).toBe(k26);
  });

  it("keeps the first visible key at the same pixel when keys are prepended", () => {
    const { backing, setRows, rendered, scrollTo, tick } = mount(keys("k", 100));
    scrollTo(1000);
    expect(rendered()[1]).toBe("k50");
    setRows([...keys("new", 50), ...keys("k", 100)]);
    tick();
    expect(backing.y).toBe(1000 + 50 * ROW);
    expect(rendered()[1]).toBe("k50");
  });

  it("keeps a dragged row rendered through commit, then reveals it naturally", () => {
    vi.useFakeTimers();
    const { el, drops, rendered, tick } = mount(keys("k", 100), true);
    const first = el.querySelector<HTMLElement>('[data-key="k0"]')!;
    first.focus();
    first.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }));
    for (let i = 0; i < 30; i += 1) {
      first.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    }
    tick();
    expect(rendered()).toContain("k30");
    expect(rendered()).toContain("k0");
    expect(el.querySelector('[data-key="k0"]')!.hasAttribute("data-retained")).toBe(true);
    first.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }));
    expect(drops[0]).toMatchObject({ to: { parentId: "rows", before: "k31" } });
    vi.advanceTimersByTime(250);
    tick();
    expect(rendered()).toContain("k0");
    expect(el.querySelector('[data-key="k0"]')!.hasAttribute("data-retained")).toBe(false);
  });
});
