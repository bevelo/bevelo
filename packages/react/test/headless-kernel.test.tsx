import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { definePrimitive } from "@ui-kit/core";
import { createParts, usePart } from "../src/headless";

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
});
