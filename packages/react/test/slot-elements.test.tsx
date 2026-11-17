// Named slots: React elements as a kit component's own props.
//
// `children` is content and keeps ./children's refusal; a named slot is a node
// the description hands over, so the adapter portals React into it. These tests
// pin the three things that makes true: the element lands in the slot the core
// component rendered, it is interactive (React owns it), and it goes when the
// prop stops carrying React content. They also pin what has not changed - a
// description or string list still converts, and a function-type element in the
// content channel still throws.

import { StrictMode, useState } from "react";
import type { ReactNode } from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { card } from "@ui-kit/core";
import type { Child } from "@ui-kit/core";
import { Alert } from "../src/alert";
import { Button } from "../src/button";
import { Card } from "../src/card";
import { EmptyState } from "../src/empty-state";
import { ErrorState } from "../src/error-state";
import { Field } from "../src/field";
import { Icon } from "../src/icon";
import { Image } from "../src/image";
import { Item } from "../src/item";
import { Toggle } from "../src/toggle";
import { toChildren } from "../src/children";
import { createReactComponent } from "../src/component";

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
  const found = document.querySelector<HTMLElement>(selector);
  if (found === null) {
    throw new Error("expected to find " + selector);
  }
  return found;
}

afterEach(() => {
  for (const root of document.querySelectorAll<HTMLElement>("[data-ui-kit-layer-root]")) {
    root.replaceChildren();
    root.remove();
  }
  document.body.innerHTML = "";
});

describe("a named slot mounts React elements", () => {
  it("renders a kit button inside the card's action row and fires its handler", () => {
    const onClick = vi.fn();
    const view = render(
      <Card title="Summary" action={<Button onClick={onClick}>Open</Button>}>
        <p>Body</p>
      </Card>,
    );
    const action = view.container.querySelector('[data-slot="card-action"]');
    expect(action).not.toBeNull();
    const button = action?.querySelector("button");
    expect(button).not.toBeNull();
    expect(button?.textContent).toBe("Open");
    act(() => button?.click());
    expect(onClick).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("keeps React's state across a patch of the component's own props", () => {
    function Counter() {
      const [count, setCount] = useState(0);
      return (
        <button type="button" data-counter="" onClick={() => setCount((value) => value + 1)}>
          {count}
        </button>
      );
    }
    const view = render(<Card action={<Counter />} />);
    const counter = find("[data-counter]");
    act(() => {
      counter.click();
      counter.click();
    });
    expect(counter.textContent).toBe("2");
    view.rerender(<Card title="Renamed" description="A new title." action={<Counter />} />);
    expect(find("[data-counter]")).toBe(counter);
    expect(counter.textContent).toBe("2");
    view.unmount();
  });

  it("fills a plain element with a DOM element written as JSX", () => {
    const view = render(<Card action={<span data-action-child="">Save</span>} />);
    const action = find('[data-slot="card-action"]');
    expect(action.querySelector("[data-action-child]")?.textContent).toBe("Save");
    view.unmount();
  });

  it("fills leading, trailing, icon and fallback slots on the components that have them", () => {
    const view = render(
      <div>
        <Alert title="Heads up" leading={<Icon name="info" />} />
        <Item title="Row" leading={<Icon name="user" />} trailing={<Button>Open</Button>} />
        <EmptyState title="Nothing" icon={<Icon name="folder" />} action={<Button>Create</Button>} />
        <ErrorState title="Failed" icon={<Icon name="warning" />} action={<Button>Retry</Button>} />
        <Image src="" alt="Ada" fallback={<Icon name="file" />} />
        <Toggle label="Bold" icon={<Icon name="check" />} />
      </div>,
    );
    expect(find('[data-slot="alert-icon"] [data-icon]')).not.toBeNull();
    expect(find('[data-slot="item-leading"] [data-icon]')).not.toBeNull();
    expect(find('[data-slot="item-trailing"] button')?.textContent).toBe("Open");
    expect(find('[data-slot="empty-state-icon"] [data-icon]')).not.toBeNull();
    expect(find('[data-slot="empty-state-action"] button')?.textContent).toBe("Create");
    expect(find('[data-slot="error-state-icon"] [data-icon]')).not.toBeNull();
    expect(find('[data-slot="error-state-action"] button')?.textContent).toBe("Retry");
    expect(find('[data-slot="image-fallback"] [data-icon]')).not.toBeNull();
    expect(find('[data-slot="toggle-icon"] [data-icon]')).not.toBeNull();
    view.unmount();
  });
});

describe("a slot that stops carrying React content", () => {
  it("unmounts the portal and removes the part, leaving no orphan", () => {
    const view = render(<Card action={<Button>Open</Button>} />);
    expect(find('[data-slot="card-action"] button')).not.toBeNull();
    view.rerender(<Card />);
    expect(document.querySelector('[data-slot="card-action"]')).toBeNull();
    expect(document.querySelector('[data-slot="card-action"] button')).toBeNull();
    expect(document.querySelector("button")).toBeNull();
    view.unmount();
    expect(document.querySelector("button")).toBeNull();
  });

  it("fills a slot that only starts being passed after the mount", () => {
    const show = (open: boolean): ReactNode => (
      <Card action={open ? <Button>Open</Button> : undefined} />
    );
    const view = render(show(false));
    expect(document.querySelector('[data-slot="card-action"]')).toBeNull();
    view.rerender(show(true));
    expect(find('[data-slot="card-action"] button')?.textContent).toBe("Open");
    view.unmount();
  });
});

describe("the description channel still works", () => {
  it("converts a string list for a slot", () => {
    const view = render(<Card action={["Save"]} footer="Cancel" />);
    expect(find('[data-slot="card-action"]').textContent).toBe("Save");
    expect(find('[data-slot="card-footer"]').textContent).toBe("Cancel");
    view.unmount();
  });

  it("converts a description list for a slot", () => {
    const view = render(
      <Item trailing={[{ tag: "kbd", children: ["Enter"] }] as readonly Child[]} />,
    );
    expect(find('[data-slot="item-trailing"] kbd')?.textContent).toBe("Enter");
    view.unmount();
  });

  it("switches between a React element and a description list on one slot", () => {
    const view = render(<Card action={<Button>Open</Button>} />);
    expect(find('[data-slot="card-action"] button')?.textContent).toBe("Open");
    view.rerender(<Card action="Save" />);
    expect(document.querySelector('[data-slot="card-action"] button')).toBeNull();
    expect(find('[data-slot="card-action"]').textContent).toBe("Save");
    view.rerender(<Card action={<Button>Close</Button>} />);
    expect(find('[data-slot="card-action"] button')?.textContent).toBe("Close");
    view.unmount();
  });

  it("refuses a slot that mixes a description with a React element", () => {
    const mixed = [<Button key="save">Save</Button>, { tag: "span" }] as unknown as readonly Child[];
    expect(() => render(<Card action={mixed} />)).toThrow(/\"action\" slot cannot hold both/);
  });
});

describe("the content channel is unchanged", () => {
  it("still refuses a function-type element as content", () => {
    expect(() => toChildren(<Item title="Row" />)).toThrow(/is a React component/);
    // A component with no content slot converts its children, so the refusal is
    // reachable through the adapter too - a slot is a node we hand over, content
    // is a tree we patch, and only the first can hold a React component.
    expect(() => render(<Field label="Email"><Item title="Row" /></Field>)).toThrow(
      /is a React component/,
    );
  });

  it("still accepts a slot element that content would refuse", () => {
    const view = render(<Card action={<Item title="Row" />} />);
    expect(find('[data-slot="card-action"] [data-slot="item"]')).not.toBeNull();
    view.unmount();
  });
});

describe("the slot declaration", () => {
  it("refuses a slot name that could never reach a node", () => {
    expect(() => createReactComponent(card, { slots: ["missing"] })).toThrow(/is not a prop/);
    expect(() => createReactComponent(card, { slots: ["children"] })).toThrow(/content channel/);
    expect(() => createReactComponent(card, { slots: ["title"] })).toThrow(/not a description list/);
  });

  it("refuses a slot value that mixes a React element with a function", () => {
    const mixed = [<Button key="save">Save</Button>, () => null] as unknown as readonly Child[];
    expect(() => render(<Card action={mixed} />)).toThrow(/\"action\" slot cannot hold both/);
  });

  it("portals a nested list of text beside an element", () => {
    const view = render(<Card action={[<Button key="save">Save</Button>, [" more"]]} />);
    expect(find('[data-slot="card-action"]').textContent).toBe("Save more");
    view.unmount();
  });

  it("leaves a slot the component is not rendering alone, without spinning", () => {
    // The fallback element only exists while the picture failed, so this slot is
    // declared and filled but has no node: one extra render is allowed to pick a
    // late node up, and no more.
    const view = render(<Image src="/ada.png" alt="Ada" fallback={<Icon name="file" />} />);
    expect(document.querySelector('[data-slot="image-fallback"]')).toBeNull();
    expect(document.querySelector("[data-icon]")).toBeNull();
    view.unmount();
  });
});

describe("under StrictMode", () => {
  it("fills a slot that appears after the mount without spinning", () => {
    const show = (open: boolean): ReactNode => (
      <StrictMode>
        <Card action={open ? <Button>Open</Button> : undefined} />
      </StrictMode>
    );
    const view = render(show(false));
    expect(document.querySelector('[data-slot="card-action"]')).toBeNull();
    view.rerender(show(true));
    expect(find('[data-slot="card-action"] button')?.textContent).toBe("Open");
    view.unmount();
  });
});

describe("the render escape hatch", () => {
  it("refuses a React element in a slot, which has no node when the host owns the element", () => {
    expect(() =>
      render(<Card render={({ children }) => <div>{children}</div>} action={<Button>Open</Button>} />),
    ).toThrow(/has no node to fill/);
  });
});
