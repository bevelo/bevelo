import { afterEach, describe, expect, it } from "vite-plus/test";
import { attach } from "../src/attaching";
import type { AttachContext } from "../src/attaching";
import { setAnnouncer } from "../src/platform";

afterEach(() => {
  document.body.innerHTML = "";
  setAnnouncer(undefined);
});

/** A root the tests can hand to attach. */
function root(): HTMLElement {
  const element = document.createElement("div");
  document.body.append(element);
  return element;
}

describe("attach lifecycle", () => {
  it("runs attach once and then the initial update", () => {
    const element = root();
    const order: string[] = [];
    const handle = attach(
      {
        attach(target) {
          order.push(target === element ? "attach" : "attach:wrong-root");
        },
        update(target) {
          order.push(target === element ? "update" : "update:wrong-root");
        },
      },
      { root: element },
    );
    expect(order).toEqual(["attach", "update"]);
    handle.dispose();
  });

  it("exposes the props it was attached with", () => {
    const element = root();
    let seen: Record<string, unknown> | undefined;
    const handle = attach(
      {
        attach() {},
        update(_target, context) {
          seen = context.props.peek();
        },
      },
      { root: element, props: { value: "a" } },
    );
    expect(seen).toEqual({ value: "a" });
    handle.dispose();
  });

  it("runs update after attach and again for every handle.update", () => {
    const element = root();
    const seen: unknown[] = [];
    const handle = attach(
      {
        attach() {},
        update(_target, context) {
          seen.push(context.props.peek().value);
        },
      },
      { root: element, props: { value: "a" } },
    );
    handle.update({ value: "b" });
    expect(seen).toEqual(["a", "b"]);
    handle.dispose();
  });

  it("merges props on update and clears a key set to undefined", () => {
    const element = root();
    let seen: Record<string, unknown> = {};
    const handle = attach(
      {
        attach() {},
        update(_target, context) {
          seen = context.props.peek();
        },
      },
      { root: element, props: { a: 1, b: 2 } },
    );
    handle.update({ b: 3 });
    expect(seen.a).toBe(1);
    expect(seen.b).toBe(3);
    handle.update({ b: undefined });
    expect(seen.b).toBeUndefined();
    handle.dispose();
  });

  it("stops updating and disposing after dispose, and is idempotent", () => {
    const element = root();
    let cleanups = 0;
    let updates = 0;
    const handle = attach(
      {
        attach() {
          return () => {
            cleanups += 1;
          };
        },
        update() {
          updates += 1;
        },
      },
      { root: element },
    );
    expect(updates).toBe(1);
    handle.dispose();
    handle.dispose();
    handle.update({ value: "after" });
    expect(cleanups).toBe(1);
    expect(updates).toBe(1);
  });
});

describe("attach roles", () => {
  it("reads parts in document order and the root when it is marked", () => {
    const element = root();
    element.setAttribute("data-item", "root");
    element.innerHTML = '<i data-item="1"></i><i data-item="2"></i>';
    let ids: (string | null)[] = [];
    const handle = attach(
      {
        attach(_target, context) {
          const parts = context.parts("item");
          ids = parts.map((part) => part.getAttribute("data-item"));
          expect(parts[0]).toBe(element);
        },
      },
      { root: element },
    );
    expect(ids).toEqual(["root", "1", "2"]);
    handle.dispose();
  });

  it("re-reads parts after the host adds an element", () => {
    const element = root();
    element.innerHTML = '<span data-row="a"></span>';
    let count = 0;
    let latest: HTMLElement[] = [];
    const handle = attach(
      {
        attach(_target, context) {
          count = context.parts("row").length;
          const added = document.createElement("span");
          added.setAttribute("data-row", "b");
          element.append(added);
          latest = context.parts("row");
        },
      },
      { root: element },
    );
    expect(count).toBe(1);
    expect(latest).toHaveLength(2);
    expect(latest[1]?.getAttribute("data-row")).toBe("b");
    handle.dispose();
  });

  it("returns the first part, and undefined for a role the host did not render", () => {
    const element = root();
    element.innerHTML = '<b data-label="first"></b><b data-label="second"></b>';
    let first: HTMLElement | undefined;
    let missing: HTMLElement | undefined;
    const handle = attach(
      {
        attach(_target, context) {
          first = context.part("label");
          missing = context.part("button");
        },
      },
      { root: element },
    );
    expect(first?.getAttribute("data-label")).toBe("first");
    expect(missing).toBeUndefined();
    handle.dispose();
  });

  it("re-reads parts for update(), so markup added after mount is seen", () => {
    const element = root();
    element.innerHTML = '<span data-row="a"></span>';
    const counts: number[] = [];
    const handle = attach(
      {
        attach() {},
        update(_target, context) {
          counts.push(context.parts("row").length);
        },
      },
      { root: element },
    );
    const added = document.createElement("span");
    added.setAttribute("data-row", "b");
    element.append(added);
    handle.update();
    expect(counts).toEqual([1, 2]);
    handle.dispose();
  });
});

describe("attach set", () => {
  it("writes attributes to every element of the role and restores host values", () => {
    const element = root();
    element.innerHTML = '<span data-label aria-label="host"></span><span data-label></span>';
    const labels = [...element.querySelectorAll<HTMLElement>("[data-label]")];
    const handle = attach(
      {
        attach(_target, context) {
          context.set("label", { "aria-label": "layer", "data-state": "on" });
        },
      },
      { root: element },
    );
    expect(labels.map((label) => label.getAttribute("aria-label"))).toEqual([
      "layer",
      "layer",
    ]);
    expect(labels[1]?.getAttribute("data-state")).toBe("on");
    handle.dispose();
    expect(labels[0]?.getAttribute("aria-label")).toBe("host");
    expect(labels[1]?.hasAttribute("aria-label")).toBe(false);
    expect(labels[0]?.hasAttribute("data-state")).toBe(false);
  });

  it("keeps the first previous value across repeated writes", () => {
    const element = root();
    element.innerHTML = '<span data-label aria-label="host"></span>';
    const label = element.querySelector<HTMLElement>("[data-label]")!;
    const handle = attach(
      {
        attach(_target, context) {
          context.set("label", { "aria-label": "one" });
          context.set("label", { "aria-label": "two" });
        },
      },
      { root: element },
    );
    expect(label.getAttribute("aria-label")).toBe("two");
    handle.dispose();
    expect(label.getAttribute("aria-label")).toBe("host");
  });

  it("removes an attribute when the next value is undefined, and restores it", () => {
    const element = root();
    element.innerHTML = '<span data-label aria-expanded="true"></span>';
    const label = element.querySelector<HTMLElement>("[data-label]")!;
    const handle = attach(
      {
        attach(_target, context) {
          context.set("label", { "aria-expanded": undefined });
        },
      },
      { root: element },
    );
    expect(label.hasAttribute("aria-expanded")).toBe(false);
    handle.dispose();
    expect(label.getAttribute("aria-expanded")).toBe("true");
  });

  it("ignores a role the host did not render", () => {
    const element = root();
    const handle = attach(
      {
        attach(_target, context) {
          context.set("missing", { role: "tab" });
        },
      },
      { root: element },
    );
    expect(element.children).toHaveLength(0);
    handle.dispose();
  });
});

describe("attach listeners and announce", () => {
  it("removes the definition's listener on dispose", () => {
    const element = root();
    element.innerHTML = '<button data-action>Press</button>';
    const action = element.querySelector<HTMLElement>("[data-action]")!;
    let presses = 0;
    const handle = attach(
      {
        attach(target) {
          const handler = (): void => {
            presses += 1;
          };
          target.addEventListener("click", handler);
          return () => target.removeEventListener("click", handler);
        },
      },
      { root: element },
    );
    action.click();
    expect(presses).toBe(1);
    handle.dispose();
    action.click();
    expect(presses).toBe(1);
  });

  it("announces through the platform announcer with the requested priority", () => {
    const element = root();
    const messages: { text: string; priority: string }[] = [];
    setAnnouncer((text, options) => {
      messages.push({ text, priority: options.priority });
    });
    const handle = attach(
      {
        attach(_target, context) {
          context.announce("saved");
          context.announce("failed", { priority: "assertive" });
        },
      },
      { root: element },
    );
    expect(messages).toEqual([
      { text: "saved", priority: "polite" },
      { text: "failed", priority: "assertive" },
    ]);
    handle.dispose();
  });
});

describe("attach api", () => {
  it("creates the api once after attach and exposes it on the handle", () => {
    const element = root();
    let created = 0;
    const handle = attach(
      {
        attach() {},
        api() {
          created += 1;
          return { hello: (name: string): string => "hello " + name };
        },
      },
      { root: element },
    );
    expect(created).toBe(1);
    expect(handle.api.hello("world")).toBe("hello world");
    handle.dispose();
  });

  it("gives an empty api to a definition that declares none", () => {
    const element = root();
    const handle = attach({ attach() {} }, { root: element });
    expect(handle.root).toBe(element);
    expect(handle.api).toEqual({});
    handle.dispose();
  });

  it("passes the same context shape to every hook", () => {
    const element = root();
    const seen: AttachContext[] = [];
    const handle = attach(
      {
        attach(_target, context) {
          seen.push(context);
        },
        update(_target, context) {
          seen.push(context);
        },
      },
      { root: element },
    );
    handle.update();
    expect(seen).toHaveLength(3);
    expect(seen[0]).toBe(seen[1]);
    expect(seen[1]).toBe(seen[2]);
    handle.dispose();
  });
});
