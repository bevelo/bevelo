// The generic utilities of the primitive layer: mergeProps/mergeRefs and
// renderElement. The runtime machinery they served retired with the legacy
// component layer; these stay because the strict runtime and its hosts use
// them unchanged.

import { act } from "react";
import { createRoot } from "react-dom/client";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  mergeProps,
  mergeRefs,
  renderElement,
} from "../src/primitive";
import type {
  PartElementProps,
  PartHostProps,
  PrimitiveState,
  RenderProp,
} from "../src/primitive";

let container: HTMLElement | undefined;

afterEach(() => {
  container?.remove();
  container = undefined;
  document.body.innerHTML = "";
});

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

function bySelector<T extends Element>(view: { container: HTMLElement }, selector: string): T {
  const element = view.container.querySelector<T>(selector);
  if (element === null) {
    throw new Error("no element for " + selector);
  }
  return element;
}

describe("mergeProps / mergeRefs", () => {
  it("joins className, merges style, wraps handlers kit-first and keeps defaults", () => {
    const calls: string[] = [];
    const kit = {
      className: "kit",
      style: { color: "red", marginTop: 2 },
      onClick: (value: string) => {
        calls.push("kit:" + value);
      },
      "data-state": "idle",
      disabled: true,
      title: "kit",
    };
    const host = {
      className: "host",
      style: { color: "blue" },
      onClick: (value: string) => {
        calls.push("host:" + value);
      },
      title: undefined,
      "aria-label": "merged",
    };
    const merged = mergeProps(kit, host);

    expect(merged.className).toBe("kit host");
    expect(merged.style).toEqual({ color: "blue", marginTop: 2 });
    expect(merged.disabled).toBe(true);
    expect(merged["data-state"]).toBe("idle");
    expect(merged["aria-label"]).toBe("merged");
    // undefined in a later source does not clobber an earlier value.
    expect(merged.title).toBe("kit");

    merged.onClick("x");
    expect(calls).toEqual(["kit:x", "host:x"]);
  });

  it("chains refs", () => {
    const first = { current: null as Element | null };
    const seen: (Element | null)[] = [];
    const merged = mergeRefs<Element>(first, (value) => {
      seen.push(value);
    });
    const node = document.createElement("div");
    merged(node);
    expect(first.current).toBe(node);
    expect(seen).toEqual([node]);
    merged(null);
    expect(first.current).toBeNull();
    expect(seen).toEqual([node, null]);
  });
});

describe("renderElement", () => {
  it("renders the tag, calls a function child with state, and lets render win", () => {
    function Probe(): ReactNode {
      const state = { pending: true } as PrimitiveState;
      const base: PartHostProps<PrimitiveState> = {
        className: "base",
        children: (value: PrimitiveState) => (value.pending ? "busy" : "quiet"),
      };
      const plain = renderElement("span", base, undefined, state);
      const replaced = renderElement(
        "span",
        base,
        ((props, value) => <em {...props}>{value.pending ? "replaced" : "quiet"}</em>) as RenderProp<
          PartElementProps<PrimitiveState>,
          PrimitiveState
        >,
        state,
      );
      return (
        <div>
          <b data-testid="plain">{plain}</b>
          <b data-testid="replaced">{replaced}</b>
        </div>
      );
    }
    const view = render(<Probe />);
    const plain = bySelector<HTMLElement>(view, "[data-testid=plain] span");
    expect(plain.className).toBe("base");
    expect(plain.textContent).toBe("busy");
    expect(bySelector<HTMLElement>(view, "[data-testid=replaced] em").textContent).toBe("replaced");
    view.unmount();
  });
});
