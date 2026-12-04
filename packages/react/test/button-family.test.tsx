// The button family on the headless path, asserted through the public wrappers.
//
// `button.test.tsx` covers the surface; this file covers the rest of the
// family: the icon button's channels and content, the input group's addons and
// trailing button, the inline surface's form type and pending state, and more of
// `Button` (render, focusable disabled, description children).

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Button, InlineButton } from "../src/button";
import { IconButton } from "../src/icon-button";
import { InputGroup } from "../src/input-group";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The render-prop test clicks a real anchor, whose href jsdom would try to
// navigate. Prevent the default in the capture phase: the kit's own press
// listener still runs, the page stays put.
document.addEventListener(
  "click",
  (event) => {
    if (event.target instanceof Element && event.target.closest("a[href]")) {
      event.preventDefault();
    }
  },
  true,
);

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

function element(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector);
  if (found === null) {
    throw new Error(`expected to find ${selector}`);
  }
  return found;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("Button: render, disabled focus and description children", () => {
  it("renders render's element with the machine's attributes", () => {
    const onClick = vi.fn();
    const view = render(
      <Button
        label="Save"
        onClick={onClick}
        render={(part) => <a {...part} href="/x" />}
      />,
    );
    expect(view.container.querySelector("button")).toBeNull();
    const anchor = element("a");
    expect(anchor.getAttribute("href")).toBe("/x");
    expect(anchor.getAttribute("data-state")).toBe("idle");
    // A link stays a link: no button type and no button role.
    expect(anchor.getAttribute("type")).toBeNull();
    expect(anchor.getAttribute("role")).toBeNull();
    act(() => anchor.click());
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0]?.[1]).toEqual({ event: expect.anything(), source: "mouse" });
    view.unmount();
  });

  it("keeps a disabled button focusable with aria-disabled only", () => {
    const view = render(<Button label="Go" disabled focusableWhenDisabled />);
    const button = element("button");
    expect(button.hasAttribute("disabled")).toBe(false);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.getAttribute("data-disabled")).toBe("");
    view.unmount();
  });

  it("renders description children after the slot, and they win over the label", () => {
    const view = render(
      <Button label="ignored" children={[{ tag: "b", children: ["Bold"] }]} />,
    );
    const button = element("button");
    expect(button.querySelector("[data-slot=content]")?.textContent).toBe("");
    expect(button.querySelector("b")?.textContent).toBe("Bold");
    expect(button.textContent).toBe("Bold");
    view.unmount();
  });

  it("renders the label beside host nodes, which live in the slot", () => {
    const view = render(
      <Button label="Save">
        <i data-icon="" />
      </Button>,
    );
    const button = element("button");
    expect(button.querySelector("[data-slot=content] [data-icon]")).not.toBeNull();
    expect(button.textContent).toBe("Save");
    view.unmount();
  });
});

describe("InlineButton", () => {
  it("forwards the form type instead of dropping it", () => {
    const view = render(<InlineButton label="Send" type="submit" />);
    expect(element("button").getAttribute("type")).toBe("submit");
    view.unmount();
  });

  it("shows the pending state the machine produces, with no slot element", async () => {
    let resolve!: () => void;
    const view = render(
      <InlineButton
        label="Save"
        onClick={() =>
          new Promise<void>((done) => {
            resolve = done;
          })
        }
      />,
    );
    const button = element("button");
    expect(button.querySelector("[data-slot=content]")).toBeNull();
    act(() => button.click());
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect(button.getAttribute("data-pending")).toBe("");
    expect(button.getAttribute("data-state")).toBe("pending");
    await act(async () => {
      resolve();
      await Promise.resolve();
    });
    expect(button.getAttribute("aria-busy")).toBeNull();
    expect(button.getAttribute("data-state")).toBe("idle");
    view.unmount();
  });
});

describe("IconButton", () => {
  it("hosts the real button and portals the host's glyph into its slot", () => {
    const onClick = vi.fn();
    const view = render(
      <IconButton label="Copy" onClick={onClick}>
        <svg data-icon="glyph" />
      </IconButton>,
    );
    const button = element("[data-slot=icon-button-wrapper] button");
    expect(button.getAttribute("data-slot")).toBe("button");
    expect(button.getAttribute("aria-label")).toBe("Copy");
    expect(button.querySelector("[data-slot=content] [data-icon=glyph]")).not.toBeNull();
    act(() => button.click());
    expect(onClick).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("takes onClick as one gesture, and writes the name, size and material", () => {
    const onClick = vi.fn();
    const view = render(
      <IconButton label="Close" onClick={onClick} size="lg" variant="outline" />,
    );
    const button = element("button");
    expect(button.getAttribute("aria-label")).toBe("Close");
    expect(button.getAttribute("data-size")).toBe("lg");
    expect(button.getAttribute("data-variant")).toBe("outline");
    act(() => button.click());
    expect(onClick).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("carries the pressed state of a toolbar toggle", () => {
    const view = render(<IconButton label="Bold" active />);
    const button = element("button");
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.hasAttribute("data-active")).toBe(true);
    view.rerender(<IconButton label="Bold" />);
    expect(element("button").hasAttribute("aria-pressed")).toBe(false);
    view.unmount();
  });

  it("relays disabled and the form type to the native button", () => {
    const view = render(<IconButton label="Send" type="submit" disabled />);
    const button = element("button");
    expect(button.getAttribute("type")).toBe("submit");
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(element("[data-slot=icon-button-wrapper]").getAttribute("data-disabled")).toBe("");
    view.unmount();
  });

  it("keeps the host channels on the icon-button wrapper", () => {
    const view = render(
      <IconButton
        label="Copy"
        className="host-name"
        data-testid="icon"
        data-kind="toggle"
      />,
    );
    const root = element('[data-slot="icon-button-wrapper"]');
    expect(root.classList.contains("host-name")).toBe(true);
    expect(root.getAttribute("data-testid")).toBe("icon");
    expect(root.getAttribute("data-kind")).toBe("toggle");
    view.unmount();
  });
});

describe("InputGroup", () => {
  it("is a named group that lays out the host's control in place", () => {
    const view = render(
      <InputGroup label="Search">
        <input data-control="" />
      </InputGroup>,
    );
    const root = element('[data-slot="input-group"]');
    expect(root.getAttribute("role")).toBe("group");
    expect(root.getAttribute("aria-label")).toBe("Search");
    const control = element('[data-slot="input-group-control"]');
    expect(control.getAttribute("style")).toContain("display: contents");
    expect(control.querySelector("[data-control]")).not.toBeNull();
    expect(root.querySelector("button")).toBeNull();
    view.unmount();
  });

  it("renders an addon only where the host asked for one", () => {
    const view = render(<InputGroup addonStart="$" addonEnd="USD" />);
    const addons = document.querySelectorAll('[data-slot="input-group-addon"]');
    expect(addons).toHaveLength(2);
    expect(addons[0]?.getAttribute("data-align")).toBe("inline-start");
    expect(addons[1]?.getAttribute("data-align")).toBe("inline-end");
    view.unmount();
  });

  it("mounts the real button and reports one press", () => {
    const onButtonClick = vi.fn();
    const view = render(<InputGroup buttonLabel="Go" onButtonClick={onButtonClick} />);
    const button = element("[data-slot=input-group-button] button");
    expect(button.textContent).toBe("Go");
    expect(button.getAttribute("data-slot")).toBe("button");
    act(() => button.click());
    expect(onButtonClick).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("adds and removes the button as the label changes", () => {
    const view = render(<InputGroup buttonLabel="Go" />);
    expect(document.querySelector("button")).not.toBeNull();
    view.rerender(<InputGroup />);
    expect(document.querySelector("button")).toBeNull();
    view.rerender(<InputGroup buttonLabel="Run" />);
    expect(element("button").textContent).toBe("Run");
    view.unmount();
  });

  it("disables the button with the group and marks the group's state", () => {
    const onButtonClick = vi.fn();
    const view = render(
      <InputGroup buttonLabel="Go" disabled invalid onButtonClick={onButtonClick} />,
    );
    const root = element('[data-slot="input-group"]');
    expect(root.hasAttribute("data-disabled")).toBe(true);
    expect(root.hasAttribute("data-invalid")).toBe(true);
    const button = element("button");
    expect(button.hasAttribute("disabled")).toBe(true);
    act(() => button.click());
    expect(onButtonClick).not.toHaveBeenCalled();
    view.unmount();
  });

  it("keeps the host channels on the group root", () => {
    const view = render(
      <InputGroup label="Amount" className="host-name" data-testid="amount" data-kind="money" />,
    );
    const root = element('[data-slot="input-group"]');
    expect(root.classList.contains("host-name")).toBe(true);
    expect(root.getAttribute("data-testid")).toBe("amount");
    expect(root.getAttribute("data-kind")).toBe("money");
    view.unmount();
  });
});
