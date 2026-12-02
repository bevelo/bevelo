// The content slot in the React adapter: React children are portalled into the
// kit component's own slot element, so a React component can live inside a kit
// component — <Button><Icon /></Button> — and React keeps ownership (and state)
// of the nodes it renders. Description children keep working on the same
// components, and a component without a slot still converts them.

import { useState } from "react";
import type { ReactNode } from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Button } from "../src/button";
import { Dialog } from "../src/dialog-surface";
import { Field } from "../src/field";
import { Icon } from "../src/icon";
import { Popover } from "../src/popover-surface";
import { Tooltip } from "../src/tooltip-surface";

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

function find(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element) {
    throw new Error(`expected to find ${selector}`);
  }
  return element;
}

/** A host component whose state proves React still owns the portalled nodes. */
function Counter() {
  const [count, setCount] = useState(0);
  return (
    <button
      type="button"
      data-counter=""
      onClick={() => setCount((value) => value + 1)}
    >
      {count}
    </button>
  );
}

afterEach(() => {
  // The kit's layer root outlives body.innerHTML: empty it so each test sees
  // only its own portalled panel.
  for (const root of document.querySelectorAll<HTMLElement>("[data-ui-layer-root]")) {
    root.replaceChildren();
    root.remove();
  }
  document.body.innerHTML = "";
});

describe("content slot: React children", () => {
  it("renders a kit component inside a kit button, inside the button's slot", () => {
    const view = render(
      <Button>
        <Icon name="download" /> Download
      </Button>,
    );

    const button = view.container.querySelector("button");
    const slot = button?.querySelector("[data-slot=content]");
    expect(slot).not.toBeNull();
    expect(slot?.querySelector("[data-icon=download]")).not.toBeNull();
    expect(button?.textContent?.trim()).toBe("Download");
    // The icon is React's node and it is the only one: nothing was converted and
    // rendered twice.
    expect(view.container.querySelectorAll("[data-icon=download]")).toHaveLength(1);
    view.unmount();
  });

  it("keeps a plain element and its sibling text together", () => {
    const view = render(
      <Button>
        <span data-part="icon">Save</span> file
      </Button>,
    );

    const slot = find("button [data-slot=content]");
    expect(slot.querySelector("[data-part=icon]")?.textContent).toBe("Save");
    expect(slot.textContent).toBe("Save file");
    view.unmount();
  });

  it("keeps a host component's state across re-renders", () => {
    const view = render(
      <Button label="ignored">
        <Counter />
      </Button>,
    );
    const counter = find("[data-counter]");
    act(() => {
      counter.click();
      counter.click();
    });
    expect(counter.textContent).toBe("2");

    view.rerender(
      <Button label="changed">
        <Counter />
      </Button>,
    );
    // The same React element, still inside the same slot, still holding its state.
    expect(find("[data-counter]")).toBe(counter);
    expect(counter.textContent).toBe("2");
    view.unmount();
  });

  it("updates portalled text when the host replaces the children", () => {
    const view = render(<Button>one</Button>);
    expect(view.container.querySelector("button")?.textContent).toBe("one");
    view.rerender(<Button>two</Button>);
    expect(view.container.querySelector("button")?.textContent).toBe("two");
    view.unmount();
  });

  it("removes the portalled content on unmount", () => {
    const view = render(
      <Button>
        <span data-part="icon">Save</span>
      </Button>,
    );
    expect(document.querySelector("[data-part=icon]")).not.toBeNull();
    view.unmount();
    expect(document.querySelector("[data-part=icon]")).toBeNull();
    expect(document.querySelector("button [data-slot=content]")).toBeNull();
  });
});

describe("content slot: description children still work", () => {
  it("accepts a description list on a component that has a slot", () => {
    const view = render(
      <Button label="ignored" children={[{ tag: "b", children: ["Bold"] }]} />,
    );
    const button = view.container.querySelector("button");
    // The description channel renders after the slot, as the core component
    // documents, and no portal is involved.
    expect(button?.querySelector("[data-slot=content]")?.textContent).toBe("");
    expect(button?.querySelector("b")?.textContent).toBe("Bold");
    view.unmount();
  });

  it("still converts descriptions for a component without a slot", () => {
    const view = render(
      <Field id="email" label="Email">
        <span data-part="icon">@</span>
      </Field>,
    );
    // Field has no content slot: the span is converted to a description and
    // rendered by Field's own renderer.
    expect(view.container.querySelector("[data-part=icon]")?.textContent).toBe("@");
    expect(view.container.querySelector("[data-slot=content]")).toBeNull();
    view.unmount();
  });
});

describe("content slot: overlays", () => {
  it("renders a kit button inside a dialog panel and its handler fires", () => {
    const onClick = vi.fn();
    const view = render(
      <Dialog open label="Delete project">
        <Button onClick={onClick}>Delete</Button>
      </Dialog>,
    );

    const panel = find('[role="dialog"]');
    const slot = panel.querySelector("[data-slot=content]");
    expect(slot).not.toBeNull();

    const button = slot?.querySelector("button");
    expect(button).not.toBeNull();
    expect(button?.textContent).toBe("Delete");
    act(() => button?.click());
    expect(onClick).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("renders React content inside a popover panel, in its slot", () => {
    const view = render(
      <Popover open label="Menu">
        <Button>Item</Button>
      </Popover>,
    );

    const panel = find('[role="dialog"][data-state=open]');
    expect(panel.querySelector("[data-slot=content] button")?.textContent).toBe("Item");
    view.unmount();
  });

  it("renders React content inside a tooltip bubble, in its slot", () => {
    const view = render(
      <Tooltip open label="Help">
        <span data-part="hint">Copy to clipboard</span>
      </Tooltip>,
    );

    const bubble = find('[role="tooltip"]');
    expect(bubble.querySelector("[data-slot=content] [data-part=hint]")?.textContent).toBe(
      "Copy to clipboard",
    );
    view.unmount();
  });
});
