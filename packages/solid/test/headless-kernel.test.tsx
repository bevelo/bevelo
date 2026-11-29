import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { definePrimitive } from "@ui-kit/core";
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
});
