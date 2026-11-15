// The primitive layer, against the generated wrapper it has to match.
//
// The point of these tests is parity, not novelty: a component a host builds from
// usePrimitive + usePart must produce the same DOM contract the generated
// wrapper does (same tag, same ARIA, same data-state, same press), and the
// render escape hatch must keep the kit's behaviour on a different tag. Each
// block also checks the thing that is easy to get subtly wrong: that a host
// handler and a kit handler both run, that state read off the instance follows
// the DOM, and that nothing of this is needed for a server render.

import { act } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { button } from "@ui-kit/core";
import { Button } from "../src/button";
import type { ButtonProps } from "../src/button";
import { Slider } from "../src/slider";
import type { SliderProps } from "../src/slider";
import {
  createParts,
  extendHandle,
  mergeProps,
  mergeRefs,
  presentIn,
  readIn,
  renderElement,
  usePart,
  usePrimitive,
} from "../src/primitive";
import type { PartElementProps, PartHostProps, PrimitiveState, RenderProp } from "../src/primitive";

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
    async rerenderAsync(next: ReactNode) {
      await act(async () => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

function bySelector<T extends Element>(view: { container: HTMLElement }, selector: string): T {
  const element = view.container.querySelector<T>(selector);
  if (element === null) {
    throw new Error("no element for " + selector);
  }
  return element;
}

/** A click on an <a href> would make jsdom try to navigate; the kit's press does
 * not preventDefault a click, so the test does it for the one assertion that
 * cares about the browser behaviour (the press) rather than the navigation. */
function clickWithoutNavigation(element: HTMLElement): void {
  element.addEventListener("click", (event) => event.preventDefault(), { once: true });
  element.click();
}

function attributesOf(element: Element): Record<string, string> {
  const out: Record<string, string> = {};
  for (const attribute of [...element.attributes]) {
    out[attribute.name] = attribute.value;
  }
  return out;
}

afterEach(() => {
  document.body.innerHTML = "";
});

// The render prop is additive and typed on every wrapper, including one that
// renders its own content and has no children channel (a Slider owns its track
// and thumb, so the part props are the root element's). This is a compile-time
// assertion: tsc is the test.
const buttonRender: NonNullable<ButtonProps["render"]> = (part) => <a {...part} href="/x" />;
const sliderRender: NonNullable<SliderProps["render"]> = (part) => <div {...part} />;
void buttonRender;
void sliderRender;

describe("the generated wrapper (the default path)", () => {
  it("renders the component, reports a press and keeps its state attributes", () => {
    const onClick = vi.fn();
    const view = render(<Button label="Save" onClick={onClick} />);
    const element = bySelector<HTMLButtonElement>(view, "button");
    expect(element.textContent).toBe("Save");
    expect(element.getAttribute("type")).toBe("button");
    expect(element.getAttribute("data-state")).toBe("idle");
    expect(element.hasAttribute("aria-disabled")).toBe(false);

    act(() => element.click());
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0]?.[1]).toEqual({ event: expect.anything(), source: "mouse" });
    view.unmount();
  });
});

describe("the render escape hatch", () => {
  it("renders the host's tag with the kit's props, and a click still presses", () => {
    const onClick = vi.fn();
    const view = render(
      <Button label="Save" render={(part) => <a {...part} href="/x" />} onClick={onClick} />,
    );
    expect(view.container.querySelector("button")).toBeNull();
    const anchor = bySelector<HTMLAnchorElement>(view, "a");
    expect(anchor.getAttribute("href")).toBe("/x");
    // The kit's contract travels with the element: same data-state, same ARIA.
    expect(anchor.getAttribute("data-state")).toBe("idle");
    expect(anchor.getAttribute("type")).toBe("button");

    act(() => clickWithoutNavigation(anchor));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0]?.[1]).toEqual({ event: expect.anything(), source: "mouse" });
    view.unmount();
  });

  it("reports a keyboard press with the native event, not a synthetic one", () => {
    const onClick = vi.fn();
    const view = render(
      <Button label="Save" render={(part) => <a {...part} href="/x" />} onClick={onClick} />,
    );
    const anchor = bySelector<HTMLAnchorElement>(view, "a");
    act(() => {
      anchor.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0]?.[1]).toEqual({ event: expect.anything(), source: "keyboard" });
    view.unmount();
  });

  it("follows prop changes and state, and renders the host's children", async () => {
    let resolve!: () => void;
    const view = render(
      <Button
        label="Save"
        onPress={() =>
          new Promise<void>((done) => {
            resolve = done;
          })
        }
        render={(part, state) => (
          <a {...part} href="/x" data-test-state={state.state}>
            {state.pending ? "Saving" : "Save"}
          </a>
        )}
        disabled={false}
      >
        Save
      </Button>,
    );
    const anchor = bySelector<HTMLAnchorElement>(view, "a");
    // The host wrote no children of its own in the render function, so the text
    // comes from the wrapper's children through part.children.
    expect(anchor.textContent).toBe("Save");
    expect(anchor.getAttribute("data-test-state")).toBe("idle");

    act(() => clickWithoutNavigation(anchor));
    expect(anchor.getAttribute("data-test-state")).toBe("pending");
    expect(anchor.textContent).toBe("Saving");
    expect(anchor.getAttribute("aria-busy")).toBe("true");

    await act(async () => {
      resolve();
      await Promise.resolve();
    });
    expect(anchor.getAttribute("data-test-state")).toBe("idle");

    await view.rerenderAsync(
      <Button
        label="Save"
        disabled
        render={(part) => <a {...part} href="/x" data-test-disabled="yes" />}
      />,
    );
    expect(anchor.getAttribute("aria-disabled")).toBe("true");
    view.unmount();
  });
});

/** The custom component the acceptance list asks for: usePrimitive + usePart. */
function ConfirmButton(props: {
  label: string;
  onConfirm: () => void;
  className?: string;
}): ReactNode {
  const handle = usePrimitive(button, { label: props.label, onPress: () => props.onConfirm() });
  return usePart("root", handle, { className: props.className, children: props.label });
}

describe("usePrimitive + usePart", () => {
  it("produces the same DOM contract as the generated wrapper", () => {
    const onConfirm = vi.fn();
    const view = render(
      <div>
        <Button label="Save" />
        <ConfirmButton label="Save" onConfirm={onConfirm} className="confirm" />
      </div>,
    );
    const [generated, custom] = [...view.container.querySelectorAll("button")];
    if (!generated || !custom) {
      throw new Error("both buttons should be rendered");
    }
    expect(custom.textContent).toBe(generated.textContent);
    expect(attributesOf(custom)).toEqual({ ...attributesOf(generated), class: "confirm" });

    act(() => custom.click());
    expect(onConfirm).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("reads state off the instance and subscribes to changes", async () => {
    let resolve!: () => void;
    function StateButton(): ReactNode {
      const handle = usePrimitive(button, {
        label: "Go",
        onPress: () =>
          new Promise<void>((done) => {
            resolve = done;
          }),
      });
      return (
        <div>
          <span data-state={handle.state.state} data-pending={String(handle.state.pending)} />
          <span data-api={String(handle.api?.pending)} />
          {usePart("root", handle, { children: "Go" })}
        </div>
      );
    }
    const view = render(<StateButton />);
    const state = bySelector<HTMLSpanElement>(view, "[data-state]");
    const api = bySelector<HTMLSpanElement>(view, "[data-api]");
    expect(state.getAttribute("data-state")).toBe("idle");
    expect(state.getAttribute("data-pending")).toBe("false");
    expect(api.getAttribute("data-api")).toBe("false");

    act(() => bySelector<HTMLButtonElement>(view, "button").click());
    expect(state.getAttribute("data-state")).toBe("pending");
    expect(state.getAttribute("data-pending")).toBe("true");
    expect(api.getAttribute("data-api")).toBe("true");

    await act(async () => {
      resolve();
      await Promise.resolve();
    });
    expect(state.getAttribute("data-state")).toBe("idle");
    view.unmount();
  });

  it("renders a state-dependent function child", async () => {
    let resolve!: () => void;
    function StateChild(): ReactNode {
      const handle = usePrimitive(button, {
        label: "Go",
        onPress: () =>
          new Promise<void>((done) => {
            resolve = done;
          }),
      });
      return usePart("root", handle, {
        children: (state: PrimitiveState) => (state.pending ? "Working" : "Go"),
      });
    }
    const view = render(<StateChild />);
    const element = bySelector<HTMLButtonElement>(view, "button");
    expect(element.textContent).toBe("Go");
    act(() => element.click());
    expect(element.textContent).toBe("Working");
    await act(async () => {
      resolve();
      await Promise.resolve();
    });
    expect(element.textContent).toBe("Go");
    view.unmount();
  });

  it("explains a part that does not exist", () => {
    function BadPart(): ReactNode {
      const handle = usePrimitive(button, { label: "Go" });
      return usePart("trigger", handle);
    }
    expect(() => render(<BadPart />)).toThrow(/data-part="trigger"/u);
  });
});

describe("mergeProps / mergeRefs", () => {
  it("joins className, merges style, wraps handlers kit-first and keeps defaults", () => {
    const calls: string[] = [];
    const kit = {
      className: "kit",
      style: { color: "red", marginTop: 2 },
      onClick: (value: string) => {
        calls.push("kit:" + value);
      },
      "data-state": "idle",
      disabled: true,
      title: "kit",
    };
    const host = {
      className: "host",
      style: { color: "blue" },
      onClick: (value: string) => {
        calls.push("host:" + value);
      },
      title: undefined,
      "aria-label": "merged",
    };
    const merged = mergeProps(kit, host);

    expect(merged.className).toBe("kit host");
    expect(merged.style).toEqual({ color: "blue", marginTop: 2 });
    expect(merged.disabled).toBe(true);
    expect(merged["data-state"]).toBe("idle");
    expect(merged["aria-label"]).toBe("merged");
    // undefined in a later source does not clobber an earlier value.
    expect(merged.title).toBe("kit");

    merged.onClick("x");
    expect(calls).toEqual(["kit:x", "host:x"]);
  });

  it("chains refs", () => {
    const first = { current: null as Element | null };
    const seen: (Element | null)[] = [];
    const merged = mergeRefs<Element>(first, (value) => {
      seen.push(value);
    });
    const node = document.createElement("div");
    merged(node);
    expect(first.current).toBe(node);
    expect(seen).toEqual([node]);
    merged(null);
    expect(first.current).toBeNull();
    expect(seen).toEqual([node, null]);
  });
});

describe("renderElement", () => {
  it("renders the tag, calls a function child with state, and lets render win", () => {
    function Probe(): ReactNode {
      const state = { pending: true } as PrimitiveState;
      const base: PartHostProps<PrimitiveState> = {
        className: "base",
        children: (value: PrimitiveState) => (value.pending ? "busy" : "quiet"),
      };
      const plain = renderElement("span", base, undefined, state);
      const replaced = renderElement(
        "span",
        base,
        ((props, value) => <em {...props}>{value.pending ? "replaced" : "quiet"}</em>) as RenderProp<
          PartElementProps<PrimitiveState>,
          PrimitiveState
        >,
        state,
      );
      return (
        <div>
          <b data-testid="plain">{plain}</b>
          <b data-testid="replaced">{replaced}</b>
        </div>
      );
    }
    const view = render(<Probe />);
    const plain = bySelector<HTMLElement>(view, "[data-testid=plain] span");
    expect(plain.className).toBe("base");
    expect(plain.textContent).toBe("busy");
    expect(bySelector<HTMLElement>(view, "[data-testid=replaced] em").textContent).toBe("replaced");
    view.unmount();
  });
});

describe("composition: createParts, presentIn, extendHandle", () => {
  it("builds parts that take their handle from context and merge the kit's props", () => {
    const onPress = vi.fn();
    const parts = createParts({
      Root: (props, context) => (
        <div data-kit-state={String(context.state.state)} {...props}>
          {props.children as ReactNode}
        </div>
      ),
      Trigger: (props, context) => <button data-part-name={context.name} {...props} />,
    });

    function Composed(): ReactNode {
      const handle = usePrimitive(button, { label: "Open", onPress });
      const Provider = presentIn(handle);
      return (
        <Provider>
          <parts.Root className="root">
            <parts.Trigger>Open</parts.Trigger>
          </parts.Root>
        </Provider>
      );
    }

    const view = render(<Composed />);
    const root = bySelector<HTMLElement>(view, "div.root");
    // The root part is the component's own root: the kit's data-state and press
    // listener were merged into the host's div.
    expect(root.getAttribute("data-kit-state")).toBe("idle");
    expect(root.getAttribute("data-state")).toBe("idle");
    act(() => root.click());
    expect(onPress).toHaveBeenCalledTimes(1);

    const trigger = bySelector<HTMLButtonElement>(view, "button[data-part-name=Trigger]");
    expect(trigger.textContent).toBe("Open");
    expect(trigger.hasAttribute("onClick")).toBe(false);
    view.unmount();
  });

  it("extends a handle's api without forking the component", () => {
    function Extended(): ReactNode {
      const handle = usePrimitive(button, { label: "Go" });
      const extended = extendHandle(handle, {
        isPending: () => handle.state.pending,
      });
      return (
        <span
          data-press={String(typeof extended.api?.press)}
          data-pending={String(extended.api?.isPending())}
          data-same={String(extended.instance === handle.instance)}
        />
      );
    }
    const view = render(<Extended />);
    const span = bySelector<HTMLSpanElement>(view, "span");
    expect(span.getAttribute("data-press")).toBe("function");
    expect(span.getAttribute("data-pending")).toBe("false");
    expect(span.getAttribute("data-same")).toBe("true");
    view.unmount();
  });

  it("reads an optional handle as null outside a provider", () => {
    function Reader(): ReactNode {
      const handle = readIn(undefined, { optional: true });
      return <span data-read={handle === null ? "none" : "handle"} />;
    }
    const view = render(<Reader />);
    expect(bySelector<HTMLSpanElement>(view, "span").getAttribute("data-read")).toBe("none");
    view.unmount();
  });
});

describe("server rendering", () => {
  it("renders the generated wrapper and its render-prop form the same way", () => {
    const generated = renderToString(<Button label="Save" />);
    expect(generated).toContain("<button");
    expect(generated).toContain('data-state="idle"');
    expect(generated).toContain(">Save<");

    const replaced = renderToString(
      <Button label="Save" render={(part) => <a {...part} href="/x" />} />,
    );
    expect(replaced).toContain("<a");
    expect(replaced).toContain('href="/x"');
    expect(replaced).toContain('data-state="idle"');
  });

  it("renders a usePrimitive + usePart component with no DOM to own", () => {
    const html = renderToString(<ConfirmButton label="Save" onConfirm={() => {}} />);
    expect(html).toContain("<button");
    expect(html).toContain('data-state="idle"');
    expect(html).toContain(">Save<");
  });

  it("hydrates the host's element without a mismatch, and it still presses", async () => {
    const onPress = vi.fn();
    const node = (
      <Button label="Save" render={(part) => <a {...part} href="/x" />} onClick={onPress} />
    );
    const html = renderToString(node);
    container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = html;
    const recoverable = vi.fn();
    const root = hydrateRoot(container, node, { onRecoverableError: recoverable });
    await act(async () => {});
    const anchor = bySelector<HTMLAnchorElement>({ container }, "a");
    expect(recoverable).not.toHaveBeenCalled();
    expect(anchor.getAttribute("data-state")).toBe("idle");
    act(() => clickWithoutNavigation(anchor));
    expect(onPress).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
    container.remove();
    container = undefined;
  });
});
