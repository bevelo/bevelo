// The runtime's own units: the coercion table, the change queue, the report
// helpers and the registry guard.
//
// These are the decisions every generated element depends on, so they are tested
// against the awkward values rather than against a component: an unparseable
// number, an attribute that means "false", a list with holes, a write that
// arrives during a delivery.

import { describe, expect, it, vi } from "vite-plus/test";
import {
  attributeNameFor,
  codecFor,
  coercionForKind,
  createChangeQueue,
  createReporter,
  detailOf,
  eventNameFor,
  hasElementRegistry,
  registerElement,
} from "../src/runtime";

describe("attribute names", () => {
  it("kebab-cases a prop name, digits included", () => {
    expect(attributeNameFor("focusableWhenDisabled")).toBe("focusable-when-disabled");
    expect(attributeNameFor("showValue")).toBe("show-value");
    expect(attributeNameFor("label")).toBe("label");
    expect(attributeNameFor("value2Text")).toBe("value2-text");
  });
});

describe("coercion", () => {
  it("maps a schema kind, and refuses the kinds an attribute cannot carry", () => {
    expect(coercionForKind("boolean")).toBe("boolean");
    expect(coercionForKind("number")).toBe("number");
    expect(coercionForKind("text")).toBe("text");
    expect(coercionForKind("choice")).toBe("text");
    expect(coercionForKind("data")).toBe("text");
    expect(coercionForKind("list")).toBeUndefined();
    expect(coercionForKind("fn")).toBeUndefined();
  });

  it("reads a boolean by presence, never by its text", () => {
    const codec = codecFor("boolean");
    expect(codec.read("")).toBe(true);
    expect(codec.read("false")).toBe(true);
    expect(codec.read("true")).toBe(true);
    expect(codec.write(true)).toBe("");
    expect(codec.write(false)).toBeNull();
    // A value that is not a boolean has no attribute form, rather than becoming
    // a truthy string the reader cannot parse back.
    expect(codec.write(1)).toBeNull();
    expect(codec.accepts(1)).toBe(false);
  });

  it("reads a number with parseFloat, so a CSS-shaped value still reads", () => {
    const codec = codecFor("number");
    expect(codec.read("42")).toBe(42);
    expect(codec.read("-4.5")).toBe(-4.5);
    expect(codec.read(" 7 ")).toBe(7);
    expect(codec.read("1e3")).toBe(1000);
    expect(codec.read("12px")).toBe(12);
    // The three awkward ones: an empty string, junk, and a hex literal that
    // Number() would have accepted and no attribute on a component means.
    expect(codec.read("")).toBeUndefined();
    expect(codec.read("abc")).toBeUndefined();
    expect(codec.read("0x10")).toBe(0);
    expect(codec.write(0)).toBe("0");
    expect(codec.write(Number.NaN)).toBeNull();
    expect(codec.write(Number.POSITIVE_INFINITY)).toBeNull();
    expect(codec.accepts(Number.NaN)).toBe(false);
  });

  it("keeps an empty text value, because an attribute the author wrote is a value", () => {
    const codec = codecFor("text");
    expect(codec.read("")).toBe("");
    expect(codec.read("hello")).toBe("hello");
    expect(codec.write("")).toBe("");
    expect(codec.write(42)).toBeNull();
    expect(codec.accepts(42)).toBe(false);
  });

  it("reads a list by removing holes, and writes nothing for an empty one", () => {
    const codec = codecFor("list");
    expect(codec.read("a,b")).toEqual(["a", "b"]);
    expect(codec.read(" a , ,b ")).toEqual(["a", "b"]);
    expect(codec.read("")).toEqual([]);
    expect(codec.read(",")).toEqual([]);
    expect(codec.write(["a", "b"])).toBe("a,b");
    expect(codec.write([])).toBeNull();
    expect(codec.write(["a", 1])).toBeNull();
    expect(codec.accepts(["a"])).toBe(true);
    expect(codec.accepts([1])).toBe(false);
  });

  it("refuses a coercion it does not know, by name", () => {
    expect(() => codecFor("int" as unknown as "number")).toThrow(/not a coercion/u);
  });
});

describe("the change queue", () => {
  it("delivers once for one ask", () => {
    const deliver = vi.fn();
    const queue = createChangeQueue(deliver);
    queue.request();
    expect(deliver).toHaveBeenCalledTimes(1);
    expect(queue.delivering).toBe(false);
  });

  it("folds an ask that arrives during a delivery instead of re-entering", () => {
    const rounds: number[] = [];
    const queue: { request(): void; delivering: boolean } = createChangeQueue(() => {
      rounds.push(1);
      expect(queue.delivering).toBe(true);
      if (rounds.length === 1) {
        queue.request();
      }
    }) as unknown as { request(): void; delivering: boolean };
    queue.request();
    expect(rounds).toHaveLength(2);
  });

  it("names the component bug when a delivery writes forever", () => {
    let queue: { request(): void };
    queue = createChangeQueue(() => {
      queue.request();
    }, 5);
    expect(() => queue.request()).toThrow(/kept writing props/u);
  });
});

describe("reports", () => {
  it("names an event after the prop, with the ui- namespace", () => {
    expect(eventNameFor("onClick")).toBe("ui-click");
    expect(eventNameFor("onOpenChange")).toBe("ui-open-change");
    expect(eventNameFor("onSelect")).toBe("ui-select");
    expect(eventNameFor("onStatusChange")).toBe("ui-status-change");
  });

  it("carries the call's arguments as the detail, and null for none", () => {
    expect(detailOf([])).toBeNull();
    expect(detailOf([true])).toBe(true);
    expect(detailOf(["a", "b"])).toEqual(["a", "b"]);
  });

  it("reports even when the host's own callback throws", () => {
    const host = document.createElement("div");
    const seen: unknown[] = [];
    host.addEventListener("ui-change", (event) => {
      seen.push((event as CustomEvent).detail);
    });
    const reporter = createReporter(host, "ui-change", () => () => {
      throw new Error("host failure");
    });
    expect(() => reporter(7)).toThrow(/host failure/u);
    expect(seen).toEqual([7]);
  });

  it("calls the host's callback and still reports, non-bubbling and composed", () => {
    const outer = document.createElement("div");
    const host = document.createElement("span");
    outer.append(host);
    document.body.append(outer);
    const heard: string[] = [];
    const detail: unknown[] = [];
    host.addEventListener("ui-change", (event) => {
      heard.push("host");
      detail.push((event as CustomEvent).detail);
      expect(event.bubbles).toBe(false);
      expect(event.composed).toBe(true);
      expect(event.cancelable).toBe(false);
    });
    outer.addEventListener("ui-change", () => heard.push("outer"));
    const callback = vi.fn();
    createReporter(host, "ui-change", () => callback)(1, 2);
    expect(callback).toHaveBeenCalledWith(1, 2);
    expect(heard).toEqual(["host"]);
    expect(detail).toEqual([[1, 2]]);
  });
});

describe("the registry guard", () => {
  it("reports whether the host can register elements", () => {
    expect(hasElementRegistry()).toBe(true);
  });

  it("leaves an existing registration alone", () => {
    class Probe extends HTMLElement {}
    expect(registerElement("ui-registry-probe", Probe)).toBe(true);
    expect(customElements.get("ui-registry-probe")).toBe(Probe);
    class Conflicting extends HTMLElement {}
    expect(registerElement("ui-registry-probe", Conflicting)).toBe(false);
    expect(customElements.get("ui-registry-probe")).toBe(Probe);
  });
});
