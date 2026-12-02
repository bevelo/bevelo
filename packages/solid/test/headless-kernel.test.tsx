import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { definePrimitive } from "@bevelo/core";
import { createParts } from "../src/headless";

let dispose: (() => void) | undefined;
let host: HTMLDivElement | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  host?.remove();
  host = undefined;
});

describe("solid headless kernel contract", () => {
  it("runs slot.bind, writes live attrs, and vetoes via host preventDefault", () => {
    const lifecycle: string[] = [];
    const probePrimitive = definePrimitive<
      { label?: string },
      { highlighted: number; count: number },
      { highlight(index: number): void; inc(): void }
    >({
      name: "solid-kernel-probe",
      options: { label: "string" },
      live: ["highlighted"],
      state: () => ({ highlighted: 0, count: 0 }),
      api: ({ get, set, whenKept }) => {
        whenKept(() => {
          lifecycle.push("kept");
          return () => lifecycle.push("released");
        });
        return {
          highlight: (index) => set({ highlighted: index }),
          inc: () => set({ count: get().count + 1 }),
        };
      },
      slots: () => ({
        root: {
          tag: "button",
          role: "button",
          live: (s) => ({ "data-highlighted": String(s.highlighted) }),
          attrs: (s) => ({ "data-count": String(s.count) }),
          press: ({ api }) => api.inc(),
          bind: () => {
            lifecycle.push("bound");
            return () => lifecycle.push("unbound");
          },
        },
      }),
    });

    const Probe = createParts(probePrimitive, { root: "button" });
    let api!: { highlight(i: number): void; inc(): void };

    function App() {
      return (
        <Probe.Root
          onClick={(e: Event) => {
            if ((e.currentTarget as HTMLElement).getAttribute("data-veto") === "true") {
              e.preventDefault();
            }
          }}
          data-veto="true"
          ref={() => {
            api = Probe.useHandle().api;
          }}
        />
      );
    }

    host = document.createElement("div");
    document.body.append(host);
    dispose = render(() => <App />, host);

    const btn = host.querySelector("button")!;
    expect(lifecycle).toEqual(["kept", "bound"]);
    expect(btn.getAttribute("data-highlighted")).toBe("0");

    api.highlight(3);
    expect(btn.getAttribute("data-highlighted")).toBe("3");

    btn.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(btn.getAttribute("data-count")).toBe("0");

    btn.setAttribute("data-veto", "false");
    btn.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(btn.getAttribute("data-count")).toBe("1");

    dispose();
    dispose = undefined;
    expect(lifecycle).toEqual(["kept", "bound", "unbound", "released"]);
  });

  it("writes live attrs with zero slot attrs re-eval and isolates selects across siblings", () => {
    const attrCalls = [0, 0, 0];
    const listPrimitive = definePrimitive<
      { label?: string },
      { selected: number; highlighted: number },
      { highlight(index: number): void; select(index: number): void }
    >({
      name: "solid-selects-probe",
      options: { label: "string" },
      live: ["highlighted"],
      state: () => ({ selected: 0, highlighted: 0 }),
      api: ({ set }) => ({
        highlight: (index) => set({ highlighted: index }),
        select: (index) => set({ selected: index }),
      }),
      slots: () => ({
        root: { tag: "div", role: "listbox" },
        item: {
          tag: "button",
          role: "option",
          selects: (s, _opts, addr) => [s.selected === addr.index],
          live: (s, _opts, addr) => ({
            "data-highlighted": s.highlighted === addr.index ? "true" : undefined,
          }),
          attrs: (s, _opts, addr) => {
            attrCalls[addr.index ?? 0] = (attrCalls[addr.index ?? 0] ?? 0) + 1;
            return { "aria-selected": String(s.selected === addr.index) };
          },
        },
      }),
    });

    const List = createParts(listPrimitive, { root: "div", item: "button" });
    let api!: { highlight(i: number): void; select(i: number): void };

    function App() {
      return (
        <List.Root
          ref={() => {
            api = List.useHandle().api;
          }}
        >
          <List.Item index={0} data-testid="solid-item-0" />
          <List.Item index={1} data-testid="solid-item-1" />
          <List.Item index={2} data-testid="solid-item-2" />
        </List.Root>
      );
    }

    host = document.createElement("div");
    document.body.append(host);
    dispose = render(() => <App />, host);

    const beforeLive = [...attrCalls];
    api.highlight(2);
    expect(host.querySelector('[data-testid="solid-item-2"]')?.getAttribute("data-highlighted")).toBe("true");
    expect(attrCalls).toEqual(beforeLive);

    api.select(1);
    expect(host.querySelector('[data-testid="solid-item-0"]')?.getAttribute("aria-selected")).toBe("false");
    expect(host.querySelector('[data-testid="solid-item-1"]')?.getAttribute("aria-selected")).toBe("true");
    // Item 2 stayed false in `selects`: its attrs computation did not re-run.
    expect(attrCalls[2]).toBe(beforeLive[2]);
  });
});
