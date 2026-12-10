// useVirtualizer in a real React tree over a stubbed scroller: it renders the window, a
// server render computes it from initialRect, a prepend keeps the row on screen at the same
// pixel, and a row being dragged stays rendered when it scrolls out of the window.

import { StrictMode, act, useCallback, useRef } from "react";
import type { JSX } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { createManualFrameLoop } from "@bevelo/runtime";
import type { ManualFrameLoop } from "@bevelo/runtime";
import { virtualZones } from "@bevelo/dnd/dom";
import { useDnd, useDragItem, useDropZone } from "../src/dnd";
import type { Dnd } from "../src/dnd";
import { useVirtualizer } from "../src/virtual";
import type { VirtualizerHandle, VirtualizerOptions } from "../src/virtual";

const ROW = 20;

class FakeObserver {
  static current: FakeObserver | null = null;
  constructor(readonly callback: (entries: ResizeObserverEntry[]) => void) {
    FakeObserver.current = this;
  }
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

async function resize(el: Element): Promise<void> {
  FakeObserver.current?.callback([
    { target: el, borderBoxSize: [{ inlineSize: 300, blockSize: ROW }], contentRect: { width: 300, height: ROW } } as unknown as ResizeObserverEntry,
  ]);
  await new Promise((done) => setTimeout(done, 50));
}

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", FakeObserver);
  Object.assign(window, { ResizeObserver: FakeObserver });
});

interface Scroller extends HTMLElement {
  backing: { y: number };
}

/** A 300 x 100 scroller at viewport (0, 0) whose scrollTop the test owns. */
function scrollerElement(): Scroller {
  const el = document.createElement("div") as unknown as Scroller;
  el.backing = { y: 0 };
  const values: Record<string, () => number> = {
    scrollLeft: () => 0,
    scrollTop: () => el.backing.y,
    clientWidth: () => 300,
    clientHeight: () => 100,
    clientLeft: () => 0,
    clientTop: () => 0,
  };
  for (const [name, get] of Object.entries(values)) Object.defineProperty(el, name, { configurable: true, get });
  el.getBoundingClientRect = () => new DOMRect(0, 0, 300, 100);
  el.scrollTo = ((options: ScrollToOptions) => {
    if (options.top !== undefined) el.backing.y = options.top;
  }) as Element["scrollTo"];
  document.body.append(el);
  return el;
}

let frame: ManualFrameLoop;
let root: Root | null = null;
let scroller: Scroller;
let handle: VirtualizerHandle | null = null;

const tick = (frames = 3): void => {
  for (let i = 0; i < frames; i += 1) {
    act(() => {
      frame.request();
      frame.advance(16);
    });
  }
};

const keysOf = (count: number, prefix = "k"): string[] => Array.from({ length: count }, (_, i) => prefix + i);

function List({ keys, extra }: { keys: readonly string[]; extra?: Partial<VirtualizerOptions> }): JSX.Element {
  const list = useVirtualizer({
    scroller: () => scroller,
    count: keys.length,
    key: (i) => keys[i]!,
    estimate: ROW,
    overscan: 0,
    frame,
    ...extra,
  });
  handle = list;
  return (
    <div data-total={list.total} style={{ height: list.total, position: "relative" }}>
      {list.items.map((item) => (
        <div key={item.key} data-key={item.key} ref={list.measure} data-start={item.start} data-retained={item.retained || undefined} />
      ))}
    </div>
  );
}

function render(element: JSX.Element): void {
  act(() => root!.render(<StrictMode>{element}</StrictMode>));
}

function mount(element: JSX.Element): void {
  frame = createManualFrameLoop();
  scroller = scrollerElement();
  root = createRoot(scroller);
  render(element);
  tick();
}

const rendered = (): string[] => [...scroller.querySelectorAll("[data-key]")].map((el) => el.getAttribute("data-key")!);

function scrollTo(y: number): void {
  scroller.backing.y = y;
  tick();
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  handle = null;
  document.body.replaceChildren();
});

describe("useVirtualizer", () => {
  it("renders the window and follows the scroll", () => {
    mount(<List keys={keysOf(1000)} />);
    expect(rendered()).toEqual(["k0", "k1", "k2", "k3", "k4"]);
    expect(scroller.querySelector("[data-total]")!.getAttribute("data-total")).toBe("20000");
    scrollTo(500);
    expect(rendered()).toEqual(["k25", "k26", "k27", "k28", "k29"]);
  });

  it("scrolls to a key through the handle's stable methods", () => {
    mount(<List keys={keysOf(1000)} />);
    const before = handle!;
    act(() => handle!.scrollToKey("k300", { align: "start" }));
    tick();
    expect(scroller.backing.y).toBe(6000);
    expect(rendered()[0]).toBe("k300");
    expect(handle!.scrollToKey).toBe(before.scrollToKey);
    expect(handle!.measure).toBe(before.measure);
  });

  it("keeps the row on screen at the same pixel when items are prepended", () => {
    mount(<List keys={keysOf(100)} />);
    scrollTo(400);
    expect(rendered()[0]).toBe("k20");
    render(<List keys={[...keysOf(10, "p"), ...keysOf(100)]} />);
    tick();
    expect(scroller.backing.y).toBe(600);
    expect(rendered()[0]).toBe("k20");
    expect(scroller.querySelector('[data-key="k20"]')!.getAttribute("data-start")).toBe("600");
  });

  it("opens at the end with anchor end and follows an append while there", () => {
    mount(<List keys={keysOf(100)} extra={{ anchor: "end" }} />);
    expect(scroller.backing.y).toBe(1900);
    expect(rendered().at(-1)).toBe("k99");
    render(<List keys={keysOf(101)} extra={{ anchor: "end" }} />);
    tick();
    expect(scroller.backing.y).toBe(1920);
    expect(rendered().at(-1)).toBe("k100");
  });

  it("binds a lazy scroller owned by an ancestor after the commit", async () => {
    frame = createManualFrameLoop();
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    function Child({ scroller }: { scroller: () => HTMLDivElement | null }): JSX.Element {
      const element = useRef<HTMLUListElement | null>(null);
      const list = useVirtualizer({
        scroller,
        element: () => element.current,
        count: 100,
        key: (i) => "k" + i,
        estimate: ROW,
        overscan: 0,
        frame,
        initialRect: { width: 300, height: 100 },
      });
      return (
        <ul
          ref={(el) => {
            element.current = el;
            if (el !== null) el.getBoundingClientRect = () => new DOMRect(0, 300, 300, 2000);
          }}
          data-list=""
        >
          {list.items.map((item) => <li key={item.key} data-key={item.key} ref={list.measure} />)}
        </ul>
      );
    }

    function Ancestor(): JSX.Element {
      const host = useRef<HTMLDivElement | null>(null);
      return (
        <div
          ref={(el) => {
            host.current = el;
            if (el !== null) {
              const values: Record<string, () => number> = {
                scrollLeft: () => 0,
                scrollTop: () => 0,
                clientWidth: () => 300,
                clientHeight: () => 100,
                clientLeft: () => 0,
                clientTop: () => 0,
              };
              for (const [name, get] of Object.entries(values)) Object.defineProperty(el, name, { configurable: true, get });
              el.getBoundingClientRect = () => new DOMRect(0, 0, 300, 100);
            }
          }}
        >
          <Child scroller={() => host.current} />
        </div>
      );
    }

    render(<Ancestor />);
    await act(async () => {
      await resize(container.querySelector("[data-key]")!);
    });
    tick();
    expect(container.querySelectorAll("[data-key]")).toHaveLength(0);
  });

  it("renders the window from initialRect on the server", () => {
    function Server(): JSX.Element {
      const list = useVirtualizer({
        scroller: null,
        count: 1000,
        key: (i) => "k" + i,
        estimate: ROW,
        overscan: 0,
        initialRect: { width: 300, height: 60 },
      });
      return <ul>{list.items.map((item) => <li key={item.key}>{item.key}</li>)}</ul>;
    }
    expect(renderToString(<Server />)).toBe("<ul><li>k0</li><li>k1</li><li>k2</li></ul>");
  });
});

describe("useVirtualizer with a dnd zone", () => {
  function Row({ dnd, id, start, measure }: { dnd: Dnd<"move">; id: string; start: number; measure: (el: Element | null) => void }): JSX.Element {
    const item = useDragItem(dnd, id);
    const itemRef = item.ref;
    const ref = useCallback(
      (el: HTMLDivElement) => {
        measure(el);
        return itemRef(el) ?? undefined;
      },
      [measure, itemRef],
    );
    return (
      <div
        ref={ref}
        {...item.attrs}
        data-key={id}
        data-start={start}
      />
    );
  }

  function Rows({ keys }: { keys: readonly string[] }): JSX.Element {
    const list = useVirtualizer({ scroller: () => scroller, count: keys.length, key: (i) => keys[i]!, estimate: ROW, overscan: 0, frame });
    const dnd = useDnd({ plugins: [virtualZones()], frame, onDrop: () => {} });
    const zone = useDropZone(dnd, { id: "rows", source: list.source });
    handle = list;
    return (
      <div ref={zone.ref} style={{ height: list.total }}>
        {list.items.map((item) => (
          <Row key={item.key} dnd={dnd} id={item.key} start={item.start} measure={list.measure} />
        ))}
      </div>
    );
  }

  it("keeps the dragged row rendered when it scrolls out of the window, until the drag ends", () => {
    mount(<Rows keys={keysOf(1000)} />);
    const first = scroller.querySelector<HTMLElement>('[data-key="k0"]')!;
    act(() => {
      first.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }));
    });
    tick();
    scrollTo(2000);
    expect(rendered()).toContain("k0");
    expect(rendered()).toContain("k100");
    expect(handle!.items.find((item) => item.key === "k0")?.retained).toBe(true);
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
    tick(4);
    expect(rendered()).not.toContain("k0");
  });
});
