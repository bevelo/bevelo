// ButtonGroup is a layout primitive: the assertions are the attributes it
// renders, the order it renders them in, and what it must NOT do (take focus or
// the arrow keys). Those are exactly the things a stylesheet and a screen reader
// read, so they are the seam worth testing.

import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { ButtonGroup } from "../src/button-group";
import type { ButtonGroupProps } from "../src/button-group";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;

function render(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: React.ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

function groupOf(element: HTMLElement): Element {
  const group = element.querySelector("[role=group]");
  if (group === null) {
    throw new Error("ButtonGroup rendered no [role=group] element");
  }
  return group;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("ButtonGroup", () => {
  it("renders role=group with the label as its accessible name", () => {
    const view = render(
      <ButtonGroup label="Text style">
        <button type="button">Bold</button>
      </ButtonGroup>,
    );
    const group = groupOf(view.container);
    expect(group.tagName).toBe("DIV");
    expect(group.getAttribute("role")).toBe("group");
    expect(group.getAttribute("aria-label")).toBe("Text style");
    view.unmount();
  });

  it("defaults to horizontal and attached", () => {
    const view = render(
      <ButtonGroup label="Text style">
        <button type="button">Bold</button>
        <button type="button">Italic</button>
      </ButtonGroup>,
    );
    const group = groupOf(view.container);
    expect(group.getAttribute("aria-orientation")).toBe("horizontal");
    expect(group.hasAttribute("data-attached")).toBe(true);
    view.unmount();
  });

  it("sets aria-orientation=vertical when vertical", () => {
    const view = render(
      <ButtonGroup label="Text style" orientation="vertical">
        <button type="button">Bold</button>
      </ButtonGroup>,
    );
    expect(groupOf(view.container).getAttribute("aria-orientation")).toBe("vertical");
    view.unmount();
  });

  it("omits data-attached when attached is false, and restores it on rerender", () => {
    const view = render(
      <ButtonGroup label="Text style" attached={false}>
        <button type="button">Bold</button>
      </ButtonGroup>,
    );
    const group = groupOf(view.container);
    expect(group.hasAttribute("data-attached")).toBe(false);

    view.rerender(
      <ButtonGroup label="Text style">
        <button type="button">Bold</button>
      </ButtonGroup>,
    );
    expect(group.hasAttribute("data-attached")).toBe(true);
    view.unmount();
  });

  it("renders children in order", () => {
    const view = render(
      <ButtonGroup label="Text style">
        <button type="button">Bold</button>
        <button type="button">Italic</button>
        <button type="button">Underline</button>
      </ButtonGroup>,
    );
    const labels = Array.from(view.container.querySelectorAll("button"), (button) => button.textContent);
    expect(labels).toEqual(["Bold", "Italic", "Underline"]);
    view.unmount();
  });

  it("leaves every child focusable, in DOM order", () => {
    const view = render(
      <ButtonGroup label="Text style">
        <button type="button">Bold</button>
        <button type="button">Italic</button>
      </ButtonGroup>,
    );
    const group = groupOf(view.container) as HTMLElement;
    const buttons = Array.from(view.container.querySelectorAll("button"));

    // The group itself is not a tab stop ...
    expect(group.hasAttribute("tabindex")).toBe(false);
    // ... and no child was given a roving tabindex, so Tab visits each one.
    for (const button of buttons) {
      expect(button.getAttribute("tabindex")).toBeNull();
      button.focus();
      expect(document.activeElement).toBe(button);
    }
    view.unmount();
  });

  it("does not consume the arrow keys", () => {
    const view = render(
      <ButtonGroup label="Text style">
        <button type="button">Bold</button>
        <button type="button">Italic</button>
      </ButtonGroup>,
    );
    const [first] = Array.from(view.container.querySelectorAll("button"));
    first!.focus();

    const event = new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      cancelable: true,
    });
    const notPrevented = first!.dispatchEvent(event);
    expect(notPrevented).toBe(true);
    expect(event.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(first);
    view.unmount();
  });

  it("does not swallow the children's own clicks", () => {
    const onBold = vi.fn();
    const view = render(
      <ButtonGroup label="Text style">
        <button type="button" onClick={onBold}>
          Bold
        </button>
        <button type="button">Italic</button>
      </ButtonGroup>,
    );
    (view.container.querySelector("button") as HTMLButtonElement).click();
    expect(onBold).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("renders no aria-label when the required label is missing at runtime", () => {
    // The prop is required by type; this is the runtime's behaviour for a host
    // that bypassed the type (plain JS, or a spread of untyped data). The name is
    // then empty, and the attribute is left off rather than written as "".
    const props = { label: undefined } as unknown as ButtonGroupProps;
    const view = render(
      <ButtonGroup {...props}>
        <button type="button">Bold</button>
      </ButtonGroup>,
    );
    const group = groupOf(view.container);
    expect(group.hasAttribute("aria-label")).toBe(false);
    expect(group.getAttribute("aria-label")).toBeNull();
    view.unmount();
  });

  it("passes className and data-* attributes through", () => {
    const view = render(
      <ButtonGroup label="Text style" className="toolbar" data-density="compact" data-testid="group">
        <button type="button">Bold</button>
      </ButtonGroup>,
    );
    const group = groupOf(view.container);
    expect(group.getAttribute("class")).toBe("toolbar");
    expect(group.getAttribute("data-density")).toBe("compact");
    expect(group.getAttribute("data-testid")).toBe("group");
    view.unmount();
  });

  it("forwards ref to the group element", () => {
    const ref = createRef<HTMLDivElement>();
    const view = render(
      <ButtonGroup label="Text style" ref={ref}>
        <button type="button">Bold</button>
      </ButtonGroup>,
    );
    expect(ref.current).toBe(groupOf(view.container));
    expect(ref.current?.getAttribute("role")).toBe("group");
    view.unmount();
    expect(ref.current).toBeNull();
  });

  it("render replaces the container and receives the group's attributes and state", () => {
    const view = render(
      <ButtonGroup
        label="Text style"
        orientation="vertical"
        render={(part, state) => (
          <section {...part} data-seen={state.orientation} />
        )}
      >
        <button type="button">Bold</button>
      </ButtonGroup>,
    );
    const section = view.container.querySelector("section");
    expect(section).not.toBeNull();
    expect(view.container.querySelector("div[role=group]")).toBeNull();
    expect(section?.getAttribute("role")).toBe("group");
    expect(section?.getAttribute("aria-label")).toBe("Text style");
    expect(section?.getAttribute("aria-orientation")).toBe("vertical");
    expect(section?.hasAttribute("data-attached")).toBe(true);
    expect(section?.getAttribute("data-seen")).toBe("vertical");
    expect(section?.querySelector("button")?.textContent).toBe("Bold");
    view.unmount();
  });

  it("keeps the element and updates its attributes on rerender", () => {
    const view = render(
      <ButtonGroup label="Text style">
        <button type="button">Bold</button>
      </ButtonGroup>,
    );
    const group = groupOf(view.container);
    view.rerender(
      <ButtonGroup label="Number style" orientation="vertical" attached={false}>
        <button type="button">Bold</button>
      </ButtonGroup>,
    );
    expect(groupOf(view.container)).toBe(group);
    expect(group.getAttribute("aria-label")).toBe("Number style");
    expect(group.getAttribute("aria-orientation")).toBe("vertical");
    expect(group.hasAttribute("data-attached")).toBe(false);
    view.unmount();
  });
});
