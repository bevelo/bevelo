import { act, createContext, memo, StrictMode, useContext, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { definePrimitive } from "@bevelo/core";
import { createParts, usePart, usePrimitive } from "../src/headless";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement | undefined;
let root: ReturnType<typeof createRoot> | undefined;

afterEach(() => {
  if (root !== undefined) {
    act(() => root!.unmount());
    root = undefined;
  }
  host?.remove();
  host = undefined;
});

function renderNode(node: React.ReactNode): HTMLDivElement {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(node));
  return host;
}

describe("react headless kernel contract", () => {
  it("runs slot.bind, writes live attrs with zero re-renders, isolates selects, and vetoes via host preventDefault", () => {
    const lifecycle: string[] = [];
    const itemRenders = [0, 0];

    const listPrimitive = definePrimitive<
      { title?: string },
      { title: string; highlighted: number; selected: number },
      { highlight(index: number): void; select(index: number): void }
    >({
      name: "react-kernel-probe",
      options: { title: "string" },
      defaults: { title: "Items" },
      live: ["highlighted"],
      state: (opts) => ({ title: opts.title ?? "Items", highlighted: 0, selected: 0 }),
      api: ({ set, whenKept }) => {
        whenKept(() => {
          lifecycle.push("kept");
          return () => lifecycle.push("released");
        });
        return {
          highlight: (index) => set({ highlighted: index }),
          select: (index) => set({ selected: index }),
        };
      },
      slots: () => ({
        root: {
          tag: "div",
          role: "listbox",
          attrs: (s) => ({ "aria-label": s.title }),
          bind: () => {
            lifecycle.push("bound");
            return () => lifecycle.push("unbound");
          },
        },
        item: {
          tag: "div",
          role: "option",
          selects: (s, _opts, addr) => [s.selected === addr.index],
          live: (s, _opts, addr) => ({
            "data-highlighted": s.highlighted === addr.index ? "" : undefined,
          }),
          attrs: (s, _opts, addr) => ({
            "aria-selected": String(s.selected === addr.index),
          }),
          press: ({ api }, _event, addr) => api.select(addr.index ?? 0),
        },
      }),
    });

    const List = createParts(listPrimitive, { root: "div", item: "div" });
    let capturedApi!: { highlight(i: number): void; select(i: number): void };

    function ItemRow({ index }: { index: number }) {
      itemRenders[index] = (itemRenders[index] ?? 0) + 1;
      const handle = List.useHandle();
      capturedApi = handle.api;
      return usePart(
        handle as never,
        "item",
        {
          "data-testid": `item-${index}`,
          onClick: index === 1 ? (e: MouseEvent) => e.preventDefault() : undefined,
        },
        undefined,
        { index },
      );
    }

    renderNode(
      <StrictMode>
        <List.Root>
          <ItemRow index={0} />
          <ItemRow index={1} />
        </List.Root>
      </StrictMode>,
    );

    const el0 = host!.querySelector('[data-testid="item-0"]')!;
    const el1 = host!.querySelector('[data-testid="item-1"]')!;
    expect(lifecycle).toContain("kept");
    expect(lifecycle).toContain("bound");
    expect(el0.getAttribute("data-highlighted")).toBe("");
    expect(el1.hasAttribute("data-highlighted")).toBe(false);

    const rendersBeforeLive = [...itemRenders];
    act(() => {
      capturedApi.highlight(1);
    });
    expect(itemRenders).toEqual(rendersBeforeLive);
    expect(el0.hasAttribute("data-highlighted")).toBe(false);
    expect(el1.getAttribute("data-highlighted")).toBe("");

    // Host preventDefault on item-1 vetoes kit press handler.
    act(() => {
      el1.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });
    expect(el1.getAttribute("aria-selected")).toBe("false");

    // Clicking item-0 selects item-0; item-1's selects slice wasn't affected? (it stayed false)
    act(() => {
      capturedApi.select(1);
    });
    expect(el1.getAttribute("aria-selected")).toBe("true");
  });

  it("createParts Context stays referentially stable and isolates item renders on selection changes", () => {
    const renders = new Array<number>(50).fill(0);
    let rootRenders = 0;

    const listPrimitive = definePrimitive<
      { title?: string },
      { title: string; selected: number },
      { select(index: number): void }
    >({
      name: "react-render-isolation",
      options: { title: "string" },
      defaults: { title: "Items" },
      state: (o) => ({ title: o.title ?? "Items", selected: 0 }),
      api: ({ set }) => ({
        select: (index: number) => set({ selected: index }),
      }),
      slots: (s, o) => ({
        root: {
          tag: "div",
          selects: () => [o.title],
          attrs: () => ({ "aria-label": o.title ?? "Items" }),
        },
        item: {
          tag: "div",
          role: "option",
          selects: (_s, _o, addr) => [s.selected === addr.index],
          attrs: (_s, _o, addr) => ({ "aria-selected": String(s.selected === addr.index) }),
        },
      }),
    });

    const List = createParts(listPrimitive, { root: "div", item: "div" });
    let api!: { select(index: number): void };

    function Capture() {
      api = List.useHandle().api;
      return null;
    }

    const Row = memo(function Row({ index }: { readonly index: number }) {
      return (
        <List.Item
          index={index}
          render={(props) => {
            renders[index] = (renders[index] ?? 0) + 1;
            return <div {...props} />;
          }}
        />
      );
    });

    const rows = Array.from({ length: 50 }, (_, index) => <Row key={index} index={index} />);

    renderNode(
      <List.Root
        render={(props) => {
          rootRenders += 1;
          return <div {...props} />;
        }}
      >
        <Capture />
        {rows}
      </List.Root>,
    );

    expect(rootRenders).toBe(1);
    expect(renders.every((n) => n === 1)).toBe(true);

    renders.fill(0);
    act(() => {
      api.select(10);
    });
    expect(rootRenders).toBe(1);
    expect(renders.reduce((sum, n) => sum + n, 0)).toBe(2);
    expect(renders[0]).toBe(1);
    expect(renders[10]).toBe(1);

    renders.fill(0);
    act(() => {
      api.select(11);
    });
    expect(rootRenders).toBe(1);
    expect(renders.reduce((sum, n) => sum + n, 0)).toBe(2);
    expect(renders[10]).toBe(1);
    expect(renders[11]).toBe(1);
  });

  it("re-renders a context reader of a usePrimitive handle when the state changes", () => {
    const flagPrimitive = definePrimitive<{ on?: boolean }, { on: boolean }, { turnOn(): void }>({
      name: "react-context-handle",
      options: { on: "boolean" },
      state: () => ({ on: false }),
      api: ({ set }) => ({ turnOn: () => set({ on: true }) }),
      slots: () => ({ root: { tag: "div" } }),
    });
    const HandleContext = createContext<{ readonly state: Record<string, unknown> } | null>(null);
    const seen = new Set<unknown>();
    let api!: { turnOn(): void };
    let rerender!: () => void;

    const Reader = memo(function Reader() {
      return <output>{String(useContext(HandleContext)?.state["on"])}</output>;
    });
    function Host() {
      const [, setTick] = useState(0);
      rerender = () => setTick((tick) => tick + 1);
      const handle = usePrimitive(flagPrimitive);
      api = handle.api;
      seen.add(handle);
      return (
        <HandleContext.Provider value={handle}>
          <Reader />
        </HandleContext.Provider>
      );
    }

    renderNode(<Host />);
    expect(document.querySelector("output")?.textContent).toBe("false");
    const before = seen.size;
    act(() => rerender());
    expect(seen.size).toBe(before);
    act(() => api.turnOn());
    expect(document.querySelector("output")?.textContent).toBe("true");
  });
});
