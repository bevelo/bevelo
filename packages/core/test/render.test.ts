import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { create, update } from "../src/render";
import type { Description } from "../src/render";

afterEach(() => {
  document.body.innerHTML = "";
});

function make(description: Description) {
  const element = create(description);
  document.body.append(element);
  return element;
}

describe("create", () => {
  it("builds tag, attributes and text", () => {
    const element = make({
      tag: "button",
      attrs: { type: "button", "data-state": "idle", "aria-pressed": "false" },
      children: ["Save"],
    });
    expect(element.tagName).toBe("BUTTON");
    expect(element.getAttribute("type")).toBe("button");
    expect(element.getAttribute("aria-pressed")).toBe("false");
    expect(element.textContent).toBe("Save");
  });

  it("treats true, false and null as presence", () => {
    const element = make({
      tag: "div",
      attrs: { hidden: true, inert: false, title: null, "data-x": 0 },
    });
    expect(element.hasAttribute("hidden")).toBe(true);
    expect(element.hasAttribute("inert")).toBe(false);
    expect(element.hasAttribute("title")).toBe(false);
    expect(element.getAttribute("data-x")).toBe("0");
  });

  it("renders text, never HTML", () => {
    const element = make({ tag: "p", children: ["<b>not bold</b>"] });
    expect(element.querySelector("b")).toBeNull();
    expect(element.textContent).toBe("<b>not bold</b>");
  });

  it("nests children and calls refs", () => {
    const ref = vi.fn();
    const element = make({
      tag: "ul",
      children: [
        { tag: "li", children: ["one"] },
        { tag: "li", children: ["two"], ref },
      ],
    });
    expect(element.children).toHaveLength(2);
    expect(ref).toHaveBeenCalledWith(element.children[1]);
  });

  it("attaches listeners", () => {
    const onClick = vi.fn();
    const element = make({ tag: "button", on: { click: onClick } });
    element.click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("update", () => {
  const first: Description = {
    tag: "div",
    attrs: { "data-state": "closed" },
    children: [{ tag: "span", children: ["label"] }],
  };

  it("keeps the same node and patches in place", () => {
    const element = make(first);
    const next: Description = {
      tag: "div",
      attrs: { "data-state": "open" },
      children: [{ tag: "span", children: ["label"] }],
    };
    update(element, first, next);
    expect(document.body.firstElementChild).toBe(element);
    expect(element.getAttribute("data-state")).toBe("open");
    expect(element.firstElementChild).toBe(element.querySelector("span"));
  });

  it("removes attributes that disappear", () => {
    const element = make({ tag: "div", attrs: { "aria-expanded": "true" } });
    update(element, { tag: "div", attrs: { "aria-expanded": "true" } }, { tag: "div" });
    expect(element.hasAttribute("aria-expanded")).toBe(false);
  });

  it("replaces listeners only when the function changes", () => {
    const first = vi.fn();
    const element = make({ tag: "button", on: { click: first } });
    element.click();
    expect(first).toHaveBeenCalledTimes(1);

    update(element, { tag: "button", on: { click: first } }, { tag: "button", on: { click: first } });
    element.click();
    expect(first).toHaveBeenCalledTimes(2);

    const second = vi.fn();
    update(element, { tag: "button", on: { click: first } }, { tag: "button", on: { click: second } });
    element.click();
    expect(first).toHaveBeenCalledTimes(2);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("keeps keyed children across a reorder", () => {
    const before: Description = {
      tag: "ul",
      children: [
        { tag: "li", key: "a", children: ["A"] },
        { tag: "li", key: "b", children: ["B"] },
      ],
    };
    const element = make(before);
    const nodeA = element.children[0];

    const after: Description = {
      tag: "ul",
      children: [
        { tag: "li", key: "b", children: ["B"] },
        { tag: "li", key: "a", children: ["A"] },
        { tag: "li", key: "c", children: ["C"] },
      ],
    };
    update(element, before, after);
    expect([...element.children].map((child) => child.textContent)).toEqual(["B", "A", "C"]);
    expect(element.children[1]).toBe(nodeA);
  });

  it("removes keyed children that disappear", () => {
    const before: Description = {
      tag: "ul",
      children: [
        { tag: "li", key: "a", children: ["A"] },
        { tag: "li", key: "b", children: ["B"] },
      ],
    };
    const element = make(before);
    update(element, before, {
      tag: "ul",
      children: [{ tag: "li", key: "a", children: ["A"] }],
    });
    expect(element.children).toHaveLength(1);
    expect(element.textContent).toBe("A");
  });

  it("patches text content in place", () => {
    const before: Description = { tag: "p", children: ["one"] };
    const element = make(before);
    const text = element.firstChild;
    update(element, before, { tag: "p", children: ["two"] });
    expect(element.firstChild).toBe(text);
    expect(element.textContent).toBe("two");
  });

  it("replaces an element whose tag changed", () => {
    const before: Description = { tag: "span", children: ["x"] };
    const element = make(before);
    const parent = element.parentElement!;
    update(element, before, { tag: "div", children: ["x"] });
    expect(parent.firstElementChild?.tagName).toBe("DIV");
  });

  it("builds an SVG subtree in the SVG namespace", () => {
    const icon: Description = {
      tag: "svg",
      attrs: { viewBox: "0 0 16 16", "aria-hidden": "true" },
      children: [{ tag: "path", attrs: { d: "M0 0L8 8" } }],
    };
    const element = make(icon);
    const path = element.querySelector("path");
    expect(element.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(path?.namespaceURI).toBe("http://www.w3.org/2000/svg");
    // `viewBox` is camel-case in the SVG namespace and has to survive as written.
    expect(element.getAttribute("viewBox")).toBe("0 0 16 16");
  });

  it("patches an SVG subtree without leaving the namespace", () => {
    const before: Description = {
      tag: "svg",
      children: [{ tag: "circle", attrs: { r: "1" } }],
    };
    const element = make(before);
    update(element, before, {
      tag: "svg",
      children: [
        { tag: "circle", attrs: { r: "1" } },
        { tag: "rect", attrs: { width: "2", height: "2" } },
      ],
    });
    const rect = element.querySelector("rect");
    expect(rect?.namespaceURI).toBe("http://www.w3.org/2000/svg");

    update(element, before, { tag: "svg", children: [{ tag: "g", children: [] }] });
    expect(element.querySelector("g")?.namespaceURI).toBe("http://www.w3.org/2000/svg");
  });

  it("calls ref with null when a node goes away", () => {
    const ref = vi.fn();
    const before: Description = {
      tag: "div",
      children: [{ tag: "span", ref, children: ["x"] }],
    };
    const element = make(before);
    update(element, before, { tag: "div" });
    expect(ref).toHaveBeenLastCalledWith(null);
  });
});
