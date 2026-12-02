// The React content channel: React nodes into the kit's description children.
//
// A description component owns its DOM, so its content is a Child[] tree, not
// React elements. These tests pin the conversion both in isolation (what a node
// becomes) and through the adapter (what the instance receives and renders).

import { Component, memo } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { Child, Description } from "@bevelo/core";
import { hasUnsupportedContent, toChildren } from "../src/children";
import { Button } from "../src/button";

function buildDom(description: Description): HTMLElement {
  const element = document.createElement(description.tag);
  for (const [type, listener] of Object.entries(description.on ?? {})) {
    element.addEventListener(type, listener);
  }
  return element;
}

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;


afterEach(() => {
  document.body.innerHTML = "";
});

/** The one element description in a converted list; the test fails loudly if it
 * is a text child instead. */
function first(children: Child[]): Description {
  const [child] = children;
  if (typeof child !== "object" || child === null || !("tag" in child)) {
    throw new Error("expected an element description");
  }
  return child;
}

function Item() {
  return <span>item</span>;
}

const Wrapped = memo(function WrappedThing() {
  return null;
});

class ClassThing extends Component {
  override render() {
    return null;
  }
}

describe("toChildren: text content", () => {
  it("keeps a string as a text child", () => {
    expect(toChildren("Hello")).toEqual(["Hello"]);
  });

  it("keeps a number as a number child", () => {
    expect(toChildren(42)).toEqual([42]);
  });

  it("skips null, undefined, false and true", () => {
    expect(toChildren([null, undefined, false, true, "kept"])).toEqual(["kept"]);
  });
});

describe("toChildren: elements", () => {
  it("keeps tag, attributes and structure for nested elements", () => {
    const children = toChildren(
      <ul data-list="">
        <li id="first">One</li>
      </ul>,
    );
    expect(children).toEqual([
      {
        tag: "ul",
        attrs: { "data-list": "" },
        children: [{ tag: "li", attrs: { id: "first" }, children: ["One"] }],
      },
    ]);
  });

  it("strips React's own props instead of writing them as attributes", () => {
    const listItem = first(toChildren(<li key="row-1">Row</li>));
    expect(listItem.attrs).toBeUndefined();
    expect(listItem.key).toBe("row-1");
  });

  it("maps className to class and htmlFor to for", () => {
    const label = first(
      toChildren(
        <label className="caption" htmlFor="email">
          Email
        </label>,
      ),
    );
    expect(label.attrs).toEqual({ class: "caption", for: "email" });
  });

  it("maps React event props to DOM event types", () => {
    const button = first(
      toChildren(
        <button type="button" onClick={vi.fn()} onKeyDown={vi.fn()} onDoubleClick={vi.fn()}>
          Press
        </button>,
      ),
    );
    expect(Object.keys(button.on ?? {}).sort()).toEqual(["click", "dblclick", "keydown"]);
  });

  it("fires a converted handler with the native event when the patched element is clicked", () => {
    const onClick = vi.fn();
    const description = first(
      toChildren(
        <button type="button" onClick={onClick}>
          Press
        </button>,
      ),
    );
    const element = buildDom(description);
    document.body.append(element);
    element.click();
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0]?.[0]).toBeInstanceOf(Event);
    element.remove();
  });

  it("fires a converted keyboard handler", () => {
    const onKeyDown = vi.fn();
    const element = buildDom(first(toChildren(<input onKeyDown={onKeyDown} />)));
    document.body.append(element);
    element.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onKeyDown).toHaveBeenCalledTimes(1);
    expect((onKeyDown.mock.calls[0]?.[0] as KeyboardEvent).key).toBe("Escape");
    element.remove();
  });

  it("refuses style with a message that names the prop and the element", () => {
    expect(() => toChildren(<div style={{ color: "red" }} />)).toThrow(/style/);
    expect(() => toChildren(<div style={{ color: "red" }} />)).toThrow(/<div>/);
  });

  it("refuses a prop whose value cannot become an attribute", () => {
    expect(() => toChildren(<div data-payload={{ id: 1 }} />)).toThrow(/data-payload/);
  });

  it("refuses a function prop that is not an event handler", () => {
    expect(() => toChildren(<div data-render={() => "x"} />)).toThrow(/data-render/);
  });

  it("refuses a capture-phase handler, whose phase the description cannot express", () => {
    expect(() => toChildren(<div onClickCapture={vi.fn()} />)).toThrow(/onClickCapture/);
  });
});

describe("toChildren: composition", () => {
  it("flattens fragments recursively", () => {
    const children = toChildren(
      <>
        <span>a</span>
        <>
          {"b"}
          <b>c</b>
        </>
      </>,
    );
    expect(children).toEqual([
      { tag: "span", children: ["a"] },
      "b",
      { tag: "b", children: ["c"] },
    ]);
  });

  it("flattens nested arrays", () => {
    const children = toChildren([<i key="a">a</i>, [<u key="b">b</u>, null]]);
    expect(children.map((child) => (typeof child === "object" && child !== null ? child.tag : child))).toEqual([
      "i",
      "u",
    ]);
  });

  it("passes an existing description through untouched, so conversion is idempotent", () => {
    const paragraph: Description = { tag: "p", children: ["Tail"] };
    const children = toChildren([paragraph, "and text"] as unknown as ReactNode);
    expect(children[0]).toBe(paragraph);
    expect(children[1]).toBe("and text");
  });

  it("refuses a function component with an actionable message", () => {
    expect(() => toChildren(<Item />)).toThrow(/"Item" is a React component/);
    expect(() => toChildren(<Item />)).toThrow(/description children/);
  });

  it("refuses a kit component inside children instead of rendering nothing", () => {
    expect(() => toChildren(<Button label="Save" />)).toThrow(/"button" is a React component/);
    expect(() => toChildren(<div><Button label="Save" /></div>)).toThrow(
      /"button" is a React component/,
    );
  });

  it("refuses class and memo components, naming them", () => {
    expect(() => toChildren(<ClassThing />)).toThrow(/"ClassThing" is a React component/);
    expect(() => toChildren(<Wrapped />)).toThrow(/"WrappedThing" is a React component/);
  });

  it("refuses a portal, which the renderer cannot place inside its own DOM", () => {
    const portal = createPortal(<span>overlay</span>, document.body);
    expect(() => toChildren(portal)).toThrow(/createPortal/);
  });
});

describe("hasUnsupportedContent", () => {
  it("returns undefined when the whole tree converts", () => {
    expect(hasUnsupportedContent(<div><span>ok</span>{" text"}</div>)).toBeUndefined();
    expect(hasUnsupportedContent("plain text")).toBeUndefined();
  });

  it("returns the short reason instead of throwing", () => {
    expect(hasUnsupportedContent(<div style={{ color: "red" }} />)).toMatch(/style/);
    expect(hasUnsupportedContent(<Item />)).toMatch(/"Item"/);
  });
});

