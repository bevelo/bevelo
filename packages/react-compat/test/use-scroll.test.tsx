import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { useScroll } from "../src/motion";
import type { ScrollFacade } from "../src/motion";

let root: Root | undefined;
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.innerHTML = ""; });

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}

describe("useScroll", () => {
  it("returns three facades and a resample function", () => {
    let facade: ScrollFacade | undefined;
    function Harness(): React.ReactElement {
      facade = useScroll();
      return createElement("div");
    }
    mount(createElement(Harness));
    expect(facade).toBeDefined();
    expect(typeof facade?.scrollY.get()).toBe("number");
    expect(typeof facade?.scrollX.get()).toBe("number");
    expect(typeof facade?.scrollYProgress.get()).toBe("number");
    expect(typeof facade?.resample).toBe("function");
  });

  it("a facade reports changes to a subscriber", () => {
    let facade: ScrollFacade | undefined;
    function Harness(): React.ReactElement {
      facade = useScroll();
      return createElement("div");
    }
    mount(createElement(Harness));
    const seen: number[] = [];
    const stop = facade?.scrollYProgress.on((v) => seen.push(v));
    facade?.scrollYProgress.set(0.5);
    stop?.();
    expect(seen).toContain(0.5);
  });
});
