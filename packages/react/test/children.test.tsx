// The React content channel: React nodes into the kit's description children.
//
// A description component owns its DOM, so its content is a Child[] tree, not
// React elements. These tests pin the conversion both in isolation (what a node
// becomes) and through the adapter (what the instance receives and renders).

import { Component, memo } from "react";
import type { ReactElement, ReactNode } from "react";
import { act } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createElement as buildDom, defineComponent, prop } from "@ui-kit/core";
import type { Child, Description } from "@ui-kit/core";
import { hasUnsupportedContent, toChildren } from "../src/children";
import { createReactComponent } from "../src/component";
import { Button } from "../src/button";
import { Dialog } from "../src/dialog";
import { Field } from "../src/field";
import { Slider } from "../src/slider";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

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

class Legacy extends Component {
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
    expect(() => toChildren(<Legacy />)).toThrow(/"Legacy" is a React component/);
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

// A definition whose children prop is opaque data, not a description list: the
// adapter must not convert it.
const probe = defineComponent({
  name: "probe",
  props: { children: prop.data<unknown>() },
  setup({ props }) {
    return {
      api: { content: () => props().children },
      view() {
        return { tag: "div", attrs: { "data-probe": "" }, children: [] };
      },
    };
  },
});

const Probe = createReactComponent(probe, {
  refValue: (instance) => instance.api.content(),
});

// Slider's schema has no children prop at all.
const LooseSlider = Slider as unknown as (props: {
  defaultValue?: number;
  children?: unknown;
}) => ReactElement;

describe("React adapter: the children channel", () => {
  it("renders JSX children through a component that declares a children list", () => {
    const view = render(
      <Button>
        <span data-part="icon">Save</span> file
      </Button>,
    );
    const button = view.container.querySelector("button");
    expect(button?.querySelector("[data-part='icon']")?.textContent).toBe("Save");
    expect(button?.textContent).toBe("Save file");
    view.unmount();
  });

  it("keeps updating when the host replaces the children", () => {
    const view = render(<Button>one</Button>);
    expect(view.container.querySelector("button")?.textContent).toBe("one");
    view.rerender(<Button>two</Button>);
    expect(view.container.querySelector("button")?.textContent).toBe("two");
    view.unmount();
  });

  it("passes converted children into a field as real controls", () => {
    const view = render(
      <Field id="email" label="Email" hint="We use it for sign-in only.">
        <input id="email" type="email" required />
      </Field>,
    );
    const input = view.container.querySelector("input");
    expect(input?.getAttribute("type")).toBe("email");
    expect(input?.hasAttribute("required")).toBe(true);
    const label = view.container.querySelector("label");
    expect(label?.getAttribute("for")).toBe("email");
    expect(label?.textContent).toBe("Email");
    view.unmount();
  });

  it("renders converted children inside a portalled dialog panel", () => {
    const view = render(
      <Dialog open label="Settings">
        <p>Body copy</p>
      </Dialog>,
    );
    const panel = document.querySelector('[role="dialog"]');
    expect(panel?.getAttribute("aria-label")).toBe("Settings");
    expect(panel?.querySelector("p")?.textContent).toBe("Body copy");
    view.unmount();
  });

  it("forwards a children value untouched when the schema declares it as data, not a list", () => {
    const sentinel = { raw: true };
    let seen: unknown;
    const view = render(
      <Probe
        ref={(value) => {
          seen = value;
        }}
        children={sentinel}
      />,
    );
    expect(seen).toBe(sentinel);
    view.unmount();
  });

  it("leaves a children attribute alone on a component with no children prop", () => {
    const view = render(<LooseSlider defaultValue={25} children={{ not: "a description" }} />);
    expect(view.container.querySelector("[role='slider']")?.getAttribute("aria-valuenow")).toBe("25");
    view.unmount();
  });
});
