// The tool registry: which ids and keys are taken, the fallback to select, and the order a switch
// runs the lifecycle in.
//
// The registry is internal, so these tests reach it through its own module rather than through the
// session. A tool here is a stub that writes its lifecycle calls into a log; the context is never
// read, because the registry only passes it along.

import { describe, expect, it } from "vite-plus/test";
import { createToolRegistry } from "../src/registry";
import type { CanvasTool, ToolContext } from "../src/tool";
import type { MemoryElement } from "../src/memory";

type Log = string[];

/** A stub tool that logs every lifecycle call, prefixed with its id. */
function stub(id: string, log: Log, extra: Partial<CanvasTool<MemoryElement>> = {}): () => CanvasTool<MemoryElement> {
  return () =>
    ({
      id,
      label: id,
      cursor: "default",
      activate: () => void log.push(`${id}.activate`),
      deactivate: () => void log.push(`${id}.deactivate`),
      cancel: () => {
        log.push(`${id}.cancel`);
        return false;
      },
      ...extra,
    }) as CanvasTool<MemoryElement>;
}

function registry(log: Log = []) {
  let changes = 0;
  const reg = createToolRegistry<MemoryElement>({
    context: () => ({}) as ToolContext<MemoryElement>,
    changed: () => {
      changes += 1;
    },
  });
  reg.register(stub("select", log), ["v"]);
  reg.start();
  return { reg, log, changes: () => changes };
}

describe("canvas: tool registry", () => {
  it("refuses a second tool with an id already registered", () => {
    const { reg } = registry();
    reg.register(stub("pen", []), ["p"]);
    expect(() => reg.register(stub("pen", []), ["q"])).toThrow(/already registered/);
  });

  it("refuses a key that another tool already binds, and registers nothing from the rejected call", () => {
    const { reg } = registry();
    reg.register(stub("pen", []), ["p"]);
    expect(() => reg.register(stub("rect", []), ["r", "p"])).toThrow(/already bound to "pen"/);
    // The rejected call bound none of its keys: "r" is still free.
    expect(reg.ids()).not.toContain("rect");
    reg.register(stub("rect", []), ["r"]);
    expect(reg.ids()).toContain("rect");
  });

  it("refuses a key listed twice for one tool", () => {
    const { reg } = registry();
    expect(() => reg.register(stub("rect", []), ["r", "r"])).toThrow(/listed twice/);
  });

  it("removing the active tool falls back to select and tells the session the overlay changed", () => {
    const { reg, log, changes } = registry();
    reg.register(stub("pen", log), ["p"]);
    reg.use("pen");
    const before = changes();
    reg.unregister("pen");
    expect(reg.current()).toBe("select");
    expect(changes()).toBeGreaterThan(before);
    expect(reg.ids()).not.toContain("pen");
  });

  it("frees a removed tool's keys so another tool can bind them", () => {
    const { reg } = registry();
    reg.register(stub("pen", []), ["p"]);
    reg.unregister("pen");
    expect(() => reg.register(stub("paint", []), ["p"])).not.toThrow();
  });

  it("refuses to remove select, the fallback", () => {
    const { reg } = registry();
    expect(() => reg.unregister("select")).toThrow(/cannot be removed/);
  });

  it("refuses to switch to an unknown id", () => {
    const { reg } = registry();
    expect(() => reg.use("nope")).toThrow(/no tool with id "nope"/);
    expect(reg.current()).toBe("select");
  });

  it("switching runs the old tool's cancel and deactivate, then the new tool's activate", () => {
    const log: Log = [];
    const { reg } = registry(log);
    reg.register(stub("pen", log), ["p"]);
    log.length = 0;
    reg.use("pen");
    expect(log).toEqual(["select.cancel", "select.deactivate", "pen.activate"]);
    expect(reg.current()).toBe("pen");
  });

  it("re-selecting the active tool is not a switch: nothing is cancelled or re-activated", () => {
    const log: Log = [];
    const { reg } = registry(log);
    log.length = 0;
    reg.use("select");
    expect(log).toEqual([]);
  });

  it("looks up a shortcut key, and reports nothing for an unbound one", () => {
    const { reg } = registry();
    reg.register(stub("pen", []), ["p"]);
    expect(reg.bound("p")).toBe("pen");
    expect(reg.bound("z")).toBeUndefined();
  });

  it("lists the tools in registration order", () => {
    const { reg } = registry();
    reg.register(stub("pen", []), ["p"]);
    reg.register(stub("rect", []), ["r"]);
    expect(reg.ids()).toEqual(["select", "pen", "rect"]);
  });
});
