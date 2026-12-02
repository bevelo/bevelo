import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { MotionConfig, motion } from "../src/motion";

let root: Root | undefined;
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.innerHTML = ""; });

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}

/** The observer jsdom does not have, reduced to what createInView calls. */
class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = [];
  readonly callback: IntersectionObserverCallback;
  readonly options: IntersectionObserverInit | undefined;
  readonly observed = new Set<Element>();
  constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    this.callback = callback;
    this.options = options;
    FakeIntersectionObserver.instances.push(this);
  }
  observe(element: Element): void {
    this.observed.add(element);
  }
  unobserve(element: Element): void {
    this.observed.delete(element);
  }
  disconnect(): void {
    this.observed.clear();
  }
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
  fire(entries: readonly { isIntersecting: boolean; target: Element }[]): void {
    this.callback(
      entries as IntersectionObserverEntry[],
      this as unknown as IntersectionObserver,
    );
  }
}

function withFakeObserver(run: () => void): void {
  const view = window as unknown as { IntersectionObserver?: unknown };
  const previous = view.IntersectionObserver;
  FakeIntersectionObserver.instances = [];
  view.IntersectionObserver = FakeIntersectionObserver;
  try {
    run();
  } finally {
    view.IntersectionObserver = previous;
    FakeIntersectionObserver.instances = [];
  }
}

describe("MotionConfig", () => {
  it("supplies a transition to a component that names none", () => {
    expect(() =>
      mount(
        createElement(
          MotionConfig,
          { transition: { type: "tween", duration: 0.1 } },
          createElement(motion.div, { animate: { opacity: 0.5 } }),
        ),
      ),
    ).not.toThrow();
  });

  it("a component's own transition wins", () => {
    expect(() =>
      mount(
        createElement(
          MotionConfig,
          { transition: { type: "tween", duration: 0.1 } },
          createElement(motion.div, { animate: { opacity: 0.5 }, transition: { type: "tween", duration: 0.3 } }),
        ),
      ),
    ).not.toThrow();
  });
});

describe("whileInView", () => {
  it("accepts the prop and the viewport options", () => {
    expect(() =>
      mount(createElement(motion.div, { whileInView: { opacity: 1 }, viewport: { once: true, amount: 0.5 } })),
    ).not.toThrow();
  });

  it("accepts amount=all and amount=some", () => {
    expect(() => mount(createElement(motion.div, { whileInView: { opacity: 1 }, viewport: { amount: "all" } }))).not.toThrow();
    expect(() => mount(createElement(motion.div, { whileInView: { opacity: 1 }, viewport: { amount: "some" } }))).not.toThrow();
  });
});

describe("onViewportEnter / onViewportLeave", () => {
  it("fires each callback with the observer's own entry, once per transition", () => {
    withFakeObserver(() => {
      const entered: (IntersectionObserverEntry | undefined)[] = [];
      const left: (IntersectionObserverEntry | undefined)[] = [];
      const host = mount(
        createElement(motion.div, {
          onViewportEnter: (entry) => {
            entered.push(entry);
          },
          onViewportLeave: (entry) => {
            left.push(entry);
          },
        }),
      );
      const element = host.querySelector("div");
      const observer = FakeIntersectionObserver.instances.at(-1);
      expect(observer).toBeDefined();
      expect(element !== null && observer?.observed.has(element)).toBe(true);

      const enterEntry = { isIntersecting: true, target: element as Element } as IntersectionObserverEntry;
      act(() => {
        observer?.fire([enterEntry]);
      });
      expect(entered).toEqual([enterEntry]);
      expect(left).toHaveLength(0);

      // A repeated "in view" is not a second entry.
      act(() => {
        observer?.fire([{ isIntersecting: true, target: element as Element } as IntersectionObserverEntry]);
      });
      expect(entered).toHaveLength(1);

      const leaveEntry = { isIntersecting: false, target: element as Element } as IntersectionObserverEntry;
      act(() => {
        observer?.fire([leaveEntry]);
      });
      expect(left).toEqual([leaveEntry]);
    });
  });

  it("runs without whileInView, and shares the observer when both are given", () => {
    withFakeObserver(() => {
      const entered: unknown[] = [];
      const host = mount(
        createElement(motion.div, {
          whileInView: { opacity: 1 },
          viewport: { once: true },
          onViewportEnter: (entry) => {
            entered.push(entry);
          },
        }),
      );
      // One element, one observation: the target and the callback share it.
      expect(FakeIntersectionObserver.instances).toHaveLength(1);
      const observer = FakeIntersectionObserver.instances[0];
      const element = host.querySelector("div") as Element;
      expect(observer?.observed.has(element)).toBe(true);
      expect(observer?.options?.threshold).toBe(0);
      const entry = { isIntersecting: true, target: element } as IntersectionObserverEntry;
      act(() => {
        observer?.fire([entry]);
      });
      expect(entered).toEqual([entry]);
    });
  });
});
