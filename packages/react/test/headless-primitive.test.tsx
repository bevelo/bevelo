// The React adapter for the headless primitive kernel, through its public
// surface: usePrimitive, usePart and createParts.
//
// The first block is smoke coverage. The rest pins the patterns the adapter is
// responsible for:
//
// - the whole 55-name native event table, plus a listener React cannot carry
//   (attached natively, re-registered when the handler changes, removed on
//   unmount)
// - refs merged: the adapter needs one for those listeners, the host keeps its
//   own
// - render delegation and function children, both with the part's real state
// - portals into core's layer root, including the server/hydration order
// - controlled options: value -> undefined -> value, and a default that an
//   option the host never supplied must not clobber
// - repeated parts addressed by index and scope
// - SSR: repeated parts, a generated id seed that survives hydration, and an
//   instance disposed on unmount even under StrictMode
// - attribute translation shared with the render-prop layer
import { StrictMode, act, createElement, createRef, type ReactNode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { buttonPrimitive, definePrimitive, switchPrimitive } from "@bevelo/core";
import { createParts, usePart, usePrimitive } from "../src/headless";
import { useEngine } from "../src/engine";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;

function render(node: ReactNode): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return container;
}

/** A mounted root that a test can rerender and unmount. */
function mount(node: ReactNode): {
  container: HTMLDivElement;
  rerender: (next: ReactNode) => void;
  unmount: () => void;
} {
  const host = document.createElement("div");
  container = host;
  document.body.append(host);
  const root = createRoot(host);
  act(() => {
    root.render(node);
  });
  return {
    container: host,
    rerender(next) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      host.remove();
    },
  };
}

function click(element: Element): void {
  act(() => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

const Button = createParts(buttonPrimitive, { root: "button" });
const Switch = createParts(switchPrimitive, { root: "button", thumb: "span" });

// ---------------------------------------------------------------------------
// Fixtures for the patterns
// ---------------------------------------------------------------------------

/**
 * The 55 native event types the render-prop layer maps, and the React prop it
 * maps them to. Kept as a literal so the test asserts the adapter against the
 * table rather than against its own implementation; the table itself is copied
 * from primitive.tsx:310-369 because that module does not export it.
 */
const EVENT_PROPS: Record<string, string> = {
  abort: "onAbort",
  animationend: "onAnimationEnd",
  animationiteration: "onAnimationIteration",
  animationstart: "onAnimationStart",
  beforeinput: "onBeforeInput",
  blur: "onBlur",
  click: "onClick",
  compositionend: "onCompositionEnd",
  compositionstart: "onCompositionStart",
  compositionupdate: "onCompositionUpdate",
  contextmenu: "onContextMenu",
  copy: "onCopy",
  cut: "onCut",
  dblclick: "onDoubleClick",
  drag: "onDrag",
  dragend: "onDragEnd",
  dragenter: "onDragEnter",
  dragleave: "onDragLeave",
  dragover: "onDragOver",
  dragstart: "onDragStart",
  drop: "onDrop",
  error: "onError",
  focus: "onFocus",
  focusin: "onFocus",
  focusout: "onBlur",
  gotpointercapture: "onGotPointerCapture",
  input: "onInput",
  keydown: "onKeyDown",
  keypress: "onKeyPress",
  keyup: "onKeyUp",
  load: "onLoad",
  lostpointercapture: "onLostPointerCapture",
  mousedown: "onMouseDown",
  mouseenter: "onMouseEnter",
  mouseleave: "onMouseLeave",
  mousemove: "onMouseMove",
  mouseout: "onMouseOut",
  mouseover: "onMouseOver",
  mouseup: "onMouseUp",
  paste: "onPaste",
  pointercancel: "onPointerCancel",
  pointerdown: "onPointerDown",
  pointerenter: "onPointerEnter",
  pointerleave: "onPointerLeave",
  pointermove: "onPointerMove",
  pointerout: "onPointerOut",
  pointerover: "onPointerOver",
  pointerup: "onPointerUp",
  reset: "onReset",
  scroll: "onScroll",
  select: "onSelect",
  submit: "onSubmit",
  toggle: "onToggle",
  transitionend: "onTransitionEnd",
  wheel: "onWheel",
};

const eventPrimitive = definePrimitive<
  { onAny?: (type: string) => void; label?: string },
  { hits: readonly string[] },
  { hit(type: string): void }
>({
  name: "event-fixture",
  optionNames: ["onAny", "label"],
  state: () => ({ hits: [] }),
  api: ({ get, set }) => ({
    hit(type) {
      set({ hits: [...get().hits, type] });
    },
  }),
  slots: (_state) => ({
    root: {
      tag: "div",
      attrs: (current, options) => ({
        "data-hits": current.hits.join(","),
        ...(options.label === undefined ? {} : { "data-label": options.label }),
      }),
      on: (_current, options, ctx) => {
        const listeners: Record<string, (event: Event) => void> = {};
        for (const type of Object.keys(EVENT_PROPS)) {
          listeners[type] = () => {
            options.onAny?.(type);
            ctx.api.hit(type);
          };
        }
        // A type React has no event prop for. Before the native fallback this
        // became an `onUi-ping` prop React dropped with a warning.
        listeners["ui-ping"] = () => {
          options.onAny?.("ui-ping");
          ctx.api.hit("ui-ping");
        };
        return listeners;
      },
    },
  }),
});

const EventParts = createParts(eventPrimitive, { root: "div" });

const listPrimitive = definePrimitive<
  { onPick?: (index: number) => void },
  { total: number },
  { pick(index: number): void }
>({
  name: "list-fixture",
  optionNames: ["onPick"],
  state: () => ({ total: 3 }),
  api: ({ emit }) => ({
    pick(index) {
      emit("onPick", index);
    },
  }),
  slots: () => ({
    root: { tag: "ul" },
    option: {
      tag: "li",
      attrs: (_state, _options, address) => ({
        "data-index": address.index ?? 0,
        "data-scope": address.scope ?? "",
      }),
      state: (_state, _options, address) => ({
        index: address.index ?? 0,
        scope: address.scope ?? "",
      }),
      on: (_state, _options, ctx, address) => ({
        click: () => ctx.api.pick(address.index ?? 0),
      }),
    },
  }),
});

const ListParts = createParts(listPrimitive, { root: "ul", option: "li" });

const fieldPrimitive = definePrimitive<
  {
    value?: string;
    size?: string;
    disabled?: boolean;
    onChange?: (value: string) => void;
  },
  { value: string; size: string | undefined; disabled: boolean },
  { setValue(value: string): void }
>({
  name: "field-fixture",
  defaults: { size: "md" },
  optionNames: ["value", "size", "disabled", "onChange"],
  controlled: ["value"],
  state: (options) => ({
    value: options.value ?? "",
    size: options.size,
    disabled: options.disabled === true,
  }),
  sync: (options) => ({
    size: options.size,
    disabled: options.disabled === true,
  }),
  api: ({ set, options }) => ({
    setValue(value) {
      set({ value });
      options().onChange?.(value);
    },
  }),
  slots: () => ({
    root: {
      tag: "div",
      attrs: (current) => ({
        "data-value": current.value,
        ...(current.size === undefined ? {} : { "data-size": current.size }),
        ...(current.disabled ? { "data-disabled": "" } : {}),
      }),
      state: (current) => ({
        value: current.value,
        size: current.size,
        disabled: current.disabled,
      }),
    },
  }),
});

type FieldApi = { setValue(value: string): void };

function FieldHarness(props: {
  value?: string;
  size?: string;
  disabled?: boolean;
  onChange?: (value: string) => void;
  onApi?: (api: FieldApi) => void;
}): ReactNode {
  const handle = usePrimitive(fieldPrimitive, {
    ...(props.value === undefined ? {} : { value: props.value }),
    ...(props.size === undefined ? {} : { size: props.size }),
    ...(props.disabled === undefined ? {} : { disabled: props.disabled }),
    ...(props.onChange === undefined ? {} : { onChange: props.onChange }),
  });
  props.onApi?.(handle.api);
  return usePart(handle as never, "root", { children: String(handle.state.value) });
}

const idPrimitive = definePrimitive<
  { idSeed?: string },
  { seed: string },
  Record<string, never>
>({
  name: "id-fixture",
  optionNames: ["idSeed"],
  state: (options) => ({ seed: options.idSeed ?? "" }),
  slots: (_state) => ({
    root: {
      tag: "div",
      attrs: (current) => ({ "data-seed": current.seed }),
    },
  }),
});

const IdParts = createParts(idPrimitive, { root: "div" });

const attrsPrimitive = definePrimitive<
  Record<string, unknown>,
  Record<string, never>,
  Record<string, never>
>({
  name: "attrs-fixture",
  optionNames: [],
  state: () => ({}),
  slots: () => ({
    root: {
      tag: "div",
      attrs: () => ({
        class: "outer",
        tabindex: 0,
        hidden: "",
        "aria-hidden": true,
        "data-flag": "yes",
        style: "color: red; --brand: #fff",
      }),
    },
    field: {
      tag: "input",
      attrs: () => ({ value: "live" }),
    },
    icon: {
      tag: "svg",
      attrs: () => ({ "stroke-width": 2 }),
    },
  }),
});

const AttrsParts = createParts(attrsPrimitive, {
  root: "div",
  field: "input",
  icon: "svg",
});

const Overlay = createParts(switchPrimitive, {
  root: "button",
  thumb: { tag: "span", portal: true },
});

afterEach(() => {
  container = undefined;
  document.body.innerHTML = "";
});

describe("headless primitive core", () => {
  it("creates no DOM of its own and runs a button press", () => {
    let pressed = 0;
    const view = render(
      <Button.Root onClick={() => { pressed += 1; }}>Save</Button.Root>,
    );
    const button = view.querySelector<HTMLButtonElement>("button");
    expect(button).not.toBeNull();
    expect(view.querySelectorAll("button")).toHaveLength(1);
    expect(button?.getAttribute("data-state")).toBe("idle");
    if (!button) throw new Error("no button");
    click(button);
    expect(pressed).toBe(1);
    // A synchronous press settles in the same gesture, so the machine is idle
    // again — `pending` is only visible while an async handler is in flight.
    expect(button.getAttribute("data-state")).toBe("idle");
  });

  it("composes a switch from host-owned root and thumb", () => {
    const changes: boolean[] = [];
    const view = render(
      <Switch.Root defaultChecked onChange={(checked) => changes.push(checked)}>
        <Switch.Thumb />
      </Switch.Root>,
    );
    const root = view.querySelector<HTMLButtonElement>('button[role="switch"]');
    const thumb = view.querySelector<HTMLElement>('span[data-part="thumb"]');
    expect(root).not.toBeNull();
    expect(thumb).not.toBeNull();
    expect(root?.getAttribute("aria-checked")).toBe("true");
    expect(thumb?.getAttribute("data-state")).toBe("on");
    if (!root) throw new Error("no switch");
    click(root);
    expect(root.getAttribute("aria-checked")).toBe("false");
    expect(thumb?.getAttribute("data-state")).toBe("off");
    expect(changes).toEqual([false]);
  });

  it("lets the host replace a part's tag and read its real state", () => {
    const view = render(
      <Switch.Root defaultChecked>
        <Switch.Thumb
          render={(props, state) => (
            <i {...props} data-host-state={String(state.state)} />
          )}
        />
      </Switch.Root>,
    );
    const thumb = view.querySelector<HTMLElement>('i[data-part="thumb"]');
    expect(thumb).not.toBeNull();
    expect(thumb?.getAttribute("data-host-state")).toBe("on");
    expect(view.querySelector('span[data-part="thumb"]')).toBeNull();
  });

  it("server-renders without a DOM", () => {
    const html = renderToString(
      <Switch.Root defaultChecked>
        <Switch.Thumb />
      </Switch.Root>,
    );
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('data-part="thumb"');
    expect(html).toContain('data-state="on"');
  });

  it("supports direct usePrimitive + usePart composition", () => {
    function Direct(): ReactNode {
      const handle = usePrimitive(switchPrimitive, { defaultChecked: true });
      return usePart(handle, "root", { children: usePart(handle, "thumb") });
    }
    const view = render(<Direct />);
    const root = view.querySelector<HTMLButtonElement>('button[role="switch"]');
    expect(root?.getAttribute("aria-checked")).toBe("true");
    expect(view.querySelector('span[data-part="thumb"]')?.getAttribute("data-state")).toBe("on");
  });
});

describe("native listeners", () => {
  it("maps every native type the render-prop layer maps to a React event prop", () => {
    let captured: Record<string, unknown> = {};
    function Capture(): ReactNode {
      const handle = usePrimitive(eventPrimitive);
      return usePart(handle as never, "root", {}, (props) => {
        captured = props;
        return null;
      });
    }
    render(<Capture />);
    const expected = Object.entries(EVENT_PROPS);
    expect(expected).toHaveLength(55);
    for (const [_type, prop] of expected) {
      expect(typeof captured[prop]).toBe("function");
    }
    // A type outside the table is not turned into an invented prop; it goes to
    // the native path instead.
    expect(captured["onUiPing"]).toBeUndefined();
    expect(captured["onUi-ping"]).toBeUndefined();
  });

  it("carries a mapped event end to end", () => {
    const onAny = vi.fn();
    const view = render(<EventParts.Root onAny={onAny} />);
    const root = view.querySelector<HTMLElement>("div");
    if (!root) throw new Error("no root");
    act(() => {
      root.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
    });
    expect(onAny).toHaveBeenCalledWith("dblclick");
    expect(root.getAttribute("data-hits")).toContain("dblclick");
  });

  it("attaches a listener React cannot carry natively and re-registers it on change", () => {
    const first = vi.fn();
    const second = vi.fn();
    const view = mount(<EventParts.Root onAny={first} />);
    const root = view.container.querySelector<HTMLElement>("div");
    if (!root) throw new Error("no root");

    act(() => {
      root.dispatchEvent(new CustomEvent("ui-ping"));
    });
    expect(first).toHaveBeenCalledTimes(1);
    expect(root.getAttribute("data-hits")).toBe("ui-ping");

    view.rerender(<EventParts.Root onAny={second} label="two" />);
    expect(root.getAttribute("data-label")).toBe("two");
    act(() => {
      root.dispatchEvent(new CustomEvent("ui-ping"));
    });
    // The old closure is gone: the same node now reports to the new handler.
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("removes a native listener on unmount", () => {
    const onAny = vi.fn();
    const view = mount(<EventParts.Root onAny={onAny} />);
    const root = view.container.querySelector<HTMLElement>("div");
    if (!root) throw new Error("no root");
    act(() => {
      root.dispatchEvent(new CustomEvent("ui-ping"));
    });
    expect(onAny).toHaveBeenCalledTimes(1);

    view.unmount();
    root.dispatchEvent(new CustomEvent("ui-ping"));
    expect(onAny).toHaveBeenCalledTimes(1);
  });
});

describe("refs", () => {
  it("merges the host's ref with the adapter's listener ref", () => {
    const objectRef = createRef<HTMLDivElement>();
    const callbackRef = vi.fn();
    const onAny = vi.fn();
    const view = mount(
      <EventParts.Root ref={objectRef} onAny={onAny}>
        <span />
      </EventParts.Root>,
    );
    const root = view.container.querySelector<HTMLElement>("div");
    if (!root) throw new Error("no root");
    expect(objectRef.current).toBe(root);

    act(() => {
      root.dispatchEvent(new CustomEvent("ui-ping"));
    });
    // The internal ref still attached the native listener, so the host ref did
    // not replace it (and vice versa).
    expect(onAny).toHaveBeenCalledWith("ui-ping");

    view.rerender(
      <EventParts.Root ref={callbackRef} onAny={onAny}>
        <span />
      </EventParts.Root>,
    );
    expect(callbackRef).toHaveBeenCalledWith(root);
    view.unmount();
  });
});

describe("render delegation and function children", () => {
  it("delegates the root and a child part to render, with the part's state", () => {
    const rootStates: string[] = [];
    const view = render(
      <Switch.Root
        defaultChecked
        render={(props, state) => {
          rootStates.push(String(state.state));
          return <div {...props} data-render="root" />;
        }}
      >
        <Switch.Thumb
          render={(props, state) => (
            <i {...props} data-render="thumb" data-flag={String(state.state)} />
          )}
        />
      </Switch.Root>,
    );
    const root = view.querySelector<HTMLElement>('div[data-render="root"]');
    expect(root).not.toBeNull();
    expect(root?.getAttribute("role")).toBe("switch");
    expect(view.querySelector('button[role="switch"]')).toBeNull();
    const thumb = view.querySelector<HTMLElement>('i[data-render="thumb"]');
    expect(thumb?.getAttribute("data-part")).toBe("thumb");
    expect(thumb?.getAttribute("data-flag")).toBe("on");
    expect(rootStates).toContain("on");
  });

  it("passes the part's state to a function child", () => {
    const view = render(
      <Switch.Root defaultChecked>
        <Switch.Thumb>
          {(state) => (
            <b data-thumb-state={String(state.state)}>{String(state.checked)}</b>
          )}
        </Switch.Thumb>
      </Switch.Root>,
    );
    const child = view.querySelector<HTMLElement>("span[data-part='thumb'] > b");
    expect(child).not.toBeNull();
    expect(child?.getAttribute("data-thumb-state")).toBe("on");
    expect(child?.textContent).toBe("true");
  });

  it("calls a function child of the root with the root state", () => {
    const view = render(
      <Switch.Root defaultChecked>
        {(state) => <em data-root-state={String(state.state)} />}
      </Switch.Root>,
    );
    expect(
      view.querySelector<HTMLElement>("button[role='switch'] > em")?.getAttribute("data-root-state"),
    ).toBe("on");
  });

  it("renders a part as the tag the host asks for", () => {
    const view = render(
      <Switch.Root defaultChecked>
        <Switch.Thumb tag="i" />
      </Switch.Root>,
    );
    expect(view.querySelector("i[data-part='thumb']")).not.toBeNull();
    expect(view.querySelector("span[data-part='thumb']")).toBeNull();
  });
});

describe("portals", () => {
  it("renders a portalled part under the layer root and removes it on unmount", () => {
    const view = mount(
      <Overlay.Root defaultChecked>
        <Overlay.Thumb />
      </Overlay.Root>,
    );
    const thumb = document.querySelector<HTMLElement>('[data-part="thumb"]');
    expect(thumb).not.toBeNull();
    const layer = document.querySelector("[data-ui-layer-root]");
    expect(layer).not.toBeNull();
    expect(layer?.contains(thumb as Node)).toBe(true);
    // It is not also inside the host's tree.
    expect(view.container.querySelector('[data-part="thumb"]')).toBeNull();

    view.unmount();
    expect(document.querySelector('[data-ui-layer-root] [data-part="thumb"]')).toBeNull();
  });

  it("portals through usePart options and through a part prop", () => {
    function Direct(): ReactNode {
      const handle = usePrimitive(switchPrimitive, { defaultChecked: true });
      return usePart(handle as never, "root", {
        children: usePart(handle as never, "thumb", {}, undefined, { portal: true }),
      });
    }
    const view = mount(<Direct />);
    expect(document.querySelector('[data-ui-layer-root] [data-part="thumb"]')).not.toBeNull();
    view.unmount();

    const propView = mount(
      <Switch.Root defaultChecked>
        <Switch.Thumb portal />
      </Switch.Root>,
    );
    expect(document.querySelector('[data-ui-layer-root] [data-part="thumb"]')).not.toBeNull();
    propView.unmount();
  });

  it("renders a portalled part in place on the server", () => {
    const html = renderToString(
      <Overlay.Root defaultChecked>
        <Overlay.Thumb />
      </Overlay.Root>,
    );
    expect(html).toContain('data-part="thumb"');
    expect(html).toContain("<button");
    expect(html).not.toContain("data-ui-layer-root");
  });

  it("hydrates the server markup and then moves the part to the layer root", async () => {
    const tree = (
      <Overlay.Root defaultChecked>
        <Overlay.Thumb />
      </Overlay.Root>
    );
    const html = renderToString(tree);
    const host = document.createElement("div");
    host.innerHTML = html;
    document.body.append(host);

    const errors: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      errors.push(args.map((arg) => String(arg)).join(" "));
    });
    let root: ReturnType<typeof hydrateRoot> | undefined;
    try {
      await act(async () => {
        root = hydrateRoot(host, tree);
      });
    } finally {
      spy.mockRestore();
    }
    expect(errors).toEqual([]);
    expect(document.querySelector('[data-ui-layer-root] [data-part="thumb"]')).not.toBeNull();

    await act(async () => root?.unmount());
    host.remove();
  });
});

describe("controlled options", () => {
  it("keeps a controlled field controlled when its prop goes away", () => {
    const changes: string[] = [];
    let fieldApi: FieldApi | undefined;
    const view = mount(
      <FieldHarness
        value="a"
        onChange={(value) => changes.push(value)}
        onApi={(api) => {
          fieldApi = api;
        }}
      />,
    );
    const root = () => view.container.querySelector<HTMLElement>("div");
    expect(root()?.getAttribute("data-value")).toBe("a");
    if (!fieldApi) throw new Error("no api");

    act(() => fieldApi?.setValue("b"));
    // The host still owns the value: the local write was reported, not applied.
    expect(root()?.getAttribute("data-value")).toBe("a");

    view.rerender(
      <FieldHarness
        onChange={(value) => changes.push(value)}
        onApi={(api) => {
          fieldApi = api;
        }}
      />,
    );
    expect(root()?.getAttribute("data-value")).toBe("a");
    act(() => fieldApi?.setValue("c"));
    expect(root()?.getAttribute("data-value")).toBe("a");

    view.rerender(
      <FieldHarness
        value="d"
        onChange={(value) => changes.push(value)}
        onApi={(api) => {
          fieldApi = api;
        }}
      />,
    );
    expect(root()?.getAttribute("data-value")).toBe("d");
    expect(changes).toEqual(["b", "c"]);
    view.unmount();
  });

  it("does not clobber a default with an option the host never supplied", () => {
    const view = mount(<FieldHarness />);
    const root = () => view.container.querySelector<HTMLElement>("div");
    expect(root()?.getAttribute("data-size")).toBe("md");

    // Never supplied, so it is never resent: the default survives the update.
    view.rerender(<FieldHarness />);
    expect(root()?.getAttribute("data-size")).toBe("md");

    view.rerender(<FieldHarness size="lg" />);
    expect(root()?.getAttribute("data-size")).toBe("lg");

    // Supplied once and then removed: resent as undefined, so the primitive
    // restores its declared default ("md") instead of leaving "lg" behind.
    view.rerender(<FieldHarness />);
    expect(root()?.getAttribute("data-size")).toBe("md");
    view.unmount();
  });

  it("lets an uncontrolled field keep a local write", () => {
    let fieldApi: FieldApi | undefined;
    const view = mount(
      <FieldHarness
        onApi={(api) => {
          fieldApi = api;
        }}
      />,
    );
    const root = () => view.container.querySelector<HTMLElement>("div");
    expect(root()?.getAttribute("data-value")).toBe("");
    if (!fieldApi) throw new Error("no api");
    act(() => fieldApi?.setValue("local"));
    expect(root()?.getAttribute("data-value")).toBe("local");
    view.rerender(
      <FieldHarness
        onApi={(api) => {
          fieldApi = api;
        }}
      />,
    );
    expect(root()?.getAttribute("data-value")).toBe("local");
    view.unmount();
  });

  it("updates a non-controlled option when its prop is removed", () => {
    const view = mount(<FieldHarness disabled />);
    const root = () => view.container.querySelector<HTMLElement>("div");
    expect(root()?.hasAttribute("data-disabled")).toBe(true);
    view.rerender(<FieldHarness />);
    expect(root()?.hasAttribute("data-disabled")).toBe(false);
    view.unmount();
  });
});

describe("index and scope", () => {
  it("addresses repeated parts without writing the address on the element", () => {
    const picked: number[] = [];
    const view = render(
      <ListParts.Root onPick={(index) => picked.push(index)}>
        <ListParts.Option index={0}>first</ListParts.Option>
        <ListParts.Option index={1} scope="middle">second</ListParts.Option>
        <ListParts.Option index={2}>third</ListParts.Option>
      </ListParts.Root>,
    );
    const items = [...view.querySelectorAll<HTMLLIElement>("li")];
    expect(items.map((item) => item.getAttribute("data-index"))).toEqual(["0", "1", "2"]);
    expect(items[1]?.getAttribute("data-scope")).toBe("middle");
    // The selection props are composition channels, not element attributes.
    expect(items[0]?.hasAttribute("index")).toBe(false);
    expect(items[0]?.hasAttribute("scope")).toBe(false);
    click(items[2] as HTMLLIElement);
    expect(picked).toEqual([2]);
  });

  it("gives a repeated part's function child its addressed state", () => {
    const view = render(
      <ListParts.Root>
        {[0, 1, 2].map((index) => (
          <ListParts.Option key={index} index={index}>
            {(state) => String(state.index)}
          </ListParts.Option>
        ))}
      </ListParts.Root>,
    );
    expect(
      [...view.querySelectorAll<HTMLLIElement>("li")].map((item) => item.textContent),
    ).toEqual(["0", "1", "2"]);
  });

  it("addresses a repeated part in a direct usePart call", () => {
    function Direct(): ReactNode {
      const handle = usePrimitive(listPrimitive, {});
      return usePart(handle as never, "root", {
        children: [
          usePart(handle as never, "option", { key: "a", children: "a" }, undefined, { index: 0 }),
          usePart(handle as never, "option", { key: "b", children: "b" }, undefined, {
            index: 1,
            scope: "second",
          }),
        ],
      });
    }
    const view = render(<Direct />);
    const items = [...view.querySelectorAll<HTMLLIElement>("li")];
    expect(items.map((item) => item.getAttribute("data-index"))).toEqual(["0", "1"]);
    expect(items[1]?.getAttribute("data-scope")).toBe("second");
  });
});

describe("server render and lifetime", () => {
  it("server-renders repeated parts and function children", () => {
    const html = renderToString(
      <ListParts.Root>
        <ListParts.Option index={2}>{(state) => String(state.index)}</ListParts.Option>
      </ListParts.Root>,
    );
    expect(html).toContain('data-index="2"');
    expect(html).toContain(">2<");
  });

  it("gives a server render and hydration the same generated id seed", async () => {
    const tree = createElement(
      "div",
      null,
      createElement(IdParts.Root),
      createElement(IdParts.Root),
    );
    const html = renderToString(tree);
    const seeds = [...html.matchAll(/data-seed="([^"]*)"/gu)].map((match) => match[1]);
    expect(seeds).toHaveLength(2);
    expect(seeds[0]).not.toBe("");
    expect(seeds[1]).not.toBe("");
    // useId is per instance, so two instances do not share a seed.
    expect(seeds[0]).not.toBe(seeds[1]);

    const host = document.createElement("div");
    host.innerHTML = html;
    document.body.append(host);

    const errors: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      errors.push(args.map((arg) => String(arg)).join(" "));
    });
    let root: ReturnType<typeof hydrateRoot> | undefined;
    try {
      await act(async () => {
        root = hydrateRoot(host, tree);
      });
    } finally {
      spy.mockRestore();
    }
    expect(errors).toEqual([]);
    expect(
      [...host.querySelectorAll("[data-seed]")].map((element) => element.getAttribute("data-seed")),
    ).toEqual(seeds);

    await act(async () => root?.unmount());
    host.remove();
  });

  it("releases browser hooks on unmount and preserves primitive state across release/keep cycles without disposing", async () => {
    let kept = 0;
    let released = 0;
    let disposed = 0;
    const spied = ((options?: Record<string, unknown>) => {
      const instance = switchPrimitive(options as never);
      const keep = instance.keep.bind(instance);
      const release = instance.release.bind(instance);
      const dispose = instance.dispose.bind(instance);
      instance.keep = () => {
        kept += 1;
        keep();
      };
      instance.release = () => {
        released += 1;
        release();
      };
      instance.dispose = () => {
        disposed += 1;
        dispose();
      };
      return instance;
    }) as unknown as typeof switchPrimitive;
    Object.defineProperty(spied, "name", { value: switchPrimitive.name });
    Object.assign(spied, {
      defaults: switchPrimitive.defaults,
      optionNames: switchPrimitive.optionNames,
    });

    let latestApi: { toggle(): void } | undefined;
    function SpiedHarness(): ReactNode {
      const handle = usePrimitive(spied, { defaultChecked: false });
      latestApi = handle.api as { toggle(): void };
      return usePart(handle as never, "root", { children: String(handle.state.checked) });
    }

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() => {
      root.render(createElement(StrictMode, null, createElement(SpiedHarness)));
    });
    expect(host.querySelector("button")?.textContent).toBe("false");
    expect(kept).toBeGreaterThanOrEqual(2);
    expect(released).toBeGreaterThanOrEqual(1);
    expect(disposed).toBe(0);

    act(() => {
      latestApi?.toggle();
    });
    expect(host.querySelector("button")?.textContent).toBe("true");

    await act(async () => {
      root.unmount();
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    // Release runs without destroying state (required for React <Activity mode="hidden">).
    expect(released).toBeGreaterThanOrEqual(2);
    expect(disposed).toBe(0);
    host.remove();
  });

  it("preserves uncontrolled primitive state across release() and keep() (<Activity> simulation)", () => {
    const instance = switchPrimitive({ defaultChecked: false });
    instance.keep();
    instance.api.toggle();
    expect(instance.get().checked).toBe(true);
    instance.release();
    expect(instance.get().checked).toBe(true);
    instance.keep();
    expect(instance.get().checked).toBe(true);
    instance.dispose();
  });

  it("keeps the instance and its native listener alive across StrictMode's remount", () => {
    const onAny = vi.fn();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() => {
      root.render(createElement(StrictMode, null, createElement(EventParts.Root, { onAny })));
    });
    const element = host.querySelector<HTMLElement>("div");
    if (!element) throw new Error("no root");
    act(() => {
      element.dispatchEvent(new CustomEvent("ui-ping"));
    });
    expect(onAny).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
    host.remove();
  });

  it("useEngine keeps the same instance across StrictMode and recreates one if re-rendered after disposal", async () => {
    const instances: { id: number; disposed: number; dispose(): void }[] = [];
    let seenEngine: { id: number; disposed: number } | undefined;

    function EngineHarness({ label }: { label: string }): ReactNode {
      const engine = useEngine(() => {
        const entry = {
          id: instances.length + 1,
          disposed: 0,
          dispose() {
            this.disposed += 1;
          },
        };
        instances.push(entry);
        return entry;
      });
      seenEngine = engine;
      return createElement("span", null, `${label}:${engine.id}`);
    }

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() => {
      root.render(createElement(StrictMode, null, createElement(EngineHarness, { label: "a" })));
    });
    expect(seenEngine?.id).toBe(1);
    expect(seenEngine?.disposed).toBe(0);

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(seenEngine?.disposed).toBe(0);

    await act(async () => {
      root.unmount();
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(instances[0]?.disposed).toBe(1);

    const root2 = createRoot(host);
    act(() => {
      root2.render(createElement(EngineHarness, { label: "b" }));
    });
    expect(seenEngine?.id).toBeGreaterThanOrEqual(2);
    expect(seenEngine?.disposed).toBe(0);

    await act(async () => {
      root2.unmount();
    });
    host.remove();
  });
});

describe("attribute translation", () => {
  it("uses the render-prop layer's mapping, not a second table", () => {
    const view = render(
      <AttrsParts.Root>
        <AttrsParts.Field />
        <AttrsParts.Icon />
      </AttrsParts.Root>,
    );
    const root = view.querySelector<HTMLElement>("div");
    if (!root) throw new Error("no root");
    expect(root.className).toBe("outer");
    expect(root.getAttribute("tabindex")).toBe("0");
    expect(root.hasAttribute("hidden")).toBe(true);
    expect(root.getAttribute("aria-hidden")).toBe("");
    expect(root.getAttribute("data-flag")).toBe("yes");
    expect(root.style.color).toBe("red");
    expect(root.style.getPropertyValue("--brand")).toBe("#fff");

    const field = view.querySelector<HTMLInputElement>("input");
    expect(field?.value).toBe("live");

    const icon = view.querySelector("svg");
    expect(icon?.getAttribute("stroke-width")).toBe("2");
  });
});
