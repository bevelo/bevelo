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
import {
  button,
  command,
  defineComponent,
  dialog,
  progress,
  prop,
  rating,
  slider,
  switchControl,
  timeline,
} from "@ui-kit/core";
import { Button } from "../src/button";
import type { ButtonProps } from "../src/button";
import { Meter } from "../src/meter";
import { Progress } from "../src/progress";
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
import type {
  PartElementProps,
  PartHostProps,
  PartOptions,
  PrimitiveState,
  RenderProp,
} from "../src/primitive";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no PointerEvent, and the kit's drag path ignores a plain MouseEvent
// (`event instanceof PointerEvent` is how a slider decides a press is a pointer
// press). The core suite installs this polyfill in its setup file; this package
// has no setup file, so the one test that drags a part brings its own.
if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;
    readonly isPrimary: boolean;

    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 0;
      this.pointerType = init.pointerType ?? "mouse";
      this.isPrimary = init.isPrimary ?? true;
    }
  }
  globalThis.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
}
if (typeof Element !== "undefined" && !Element.prototype.setPointerCapture) {
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
}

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

// ---------------------------------------------------------------------------
// usePart: a named part, and the component's own content
// ---------------------------------------------------------------------------

/** A host that owns the rated star, not the rating's own markup around it. */
function HostStar(): ReactNode {
  const handle = usePrimitive(rating, { value: 0, max: 5, label: "Score" });
  return (
    <div>
      <span data-testid="api" data-value={String(handle.api?.value)} />
      {usePart("star", handle, { className: "own" })}
    </div>
  );
}

describe("usePart: a named part", () => {
  it("takes over a part element with its own attributes, listeners and content", async () => {
    const view = render(<HostStar />);
    const star = bySelector<HTMLButtonElement>(view, "[data-part=star]");
    expect(star.className).toBe("own");
    expect(star.getAttribute("data-index")).toBe("0");
    expect(star.getAttribute("data-state")).toBe("empty");
    expect(star.getAttribute("aria-label")).toBe("1 of 5");
    expect(star.getAttribute("tabindex")).toBe("-1");
    // The component's own content for the part, not the component's whole tree.
    expect(star.textContent).toBe("\u2605");

    // The part's own listeners came with it: the click goes through the kit.
    await act(async () => star.click());
    expect(star.getAttribute("data-state")).toBe("filled");
    expect(bySelector<HTMLElement>(view, "[data-testid=api]").getAttribute("data-value")).toBe("1");
    view.unmount();
  });

  it("lets the host replace the part's element and keeps it current", () => {
    function HostThumb(): ReactNode {
      // No `label`: the reference shape, where the control itself is the root.
      const handle = usePrimitive(switchControl, { defaultChecked: true, ariaLabel: "Wifi" });
      return usePart("root", handle, { "data-testid": "host" }, (props) => (
        <span {...props} />
      ));
    }
    const view = render(<HostThumb />);
    const host = bySelector<HTMLElement>(view, "[data-testid=host]");
    expect(host.tagName).toBe("SPAN");
    expect(host.getAttribute("role")).toBe("switch");
    expect(host.getAttribute("aria-checked")).toBe("true");
    expect(host.getAttribute("data-state")).toBe("on");
    // The host's span took the track over, so the component's own moving mark is
    // its content and there is no label text inside the control.
    expect(host.querySelector("[data-thumb]")).not.toBeNull();
    expect(host.textContent).toBe("");
    view.unmount();
  });

  it("prefers the host's children, then the component's content, then nothing", () => {
    function HostProgress(): ReactNode {
      const handle = usePrimitive(progress, { value: 40, showValue: true });
      return (
        <div>
          {usePart("value", handle, { "data-testid": "own" })}
          {usePart("value", handle, { "data-testid": "host", children: "custom" })}
          {usePart("value", handle, { "data-testid": "cleared", children: null })}
        </div>
      );
    }
    const view = render(<HostProgress />);
    expect(bySelector<HTMLElement>(view, "[data-testid=own]").textContent).toBe("40%");
    expect(bySelector<HTMLElement>(view, "[data-testid=host]").textContent).toBe("custom");
    // null is a decision, not an absence: the host asked for an empty part.
    expect(bySelector<HTMLElement>(view, "[data-testid=cleared]").textContent).toBe("");
    view.unmount();
  });

  it("gives the root part the component's label when the host writes no children", () => {
    function BareButton(): ReactNode {
      const handle = usePrimitive(button, { label: "Save" });
      return usePart("root", handle);
    }
    function BareSwitch(): ReactNode {
      const handle = usePrimitive(switchControl, { label: "Wifi" });
      return usePart("root", handle);
    }
    const view = render(
      <div>
        <BareButton />
        <BareSwitch />
      </div>,
    );
    const [generated] = [...view.container.querySelectorAll("button")];
    if (generated === undefined) {
      throw new Error("the button should be rendered");
    }
    expect(generated.textContent).toBe("Save");
    // The switch's label is the row, not the control: the component's own
    // content for the root is the label text plus the track, and the host wrote
    // neither. The track itself holds only its moving mark.
    const row = bySelector<HTMLElement>(view, "label[data-slot=label]");
    expect(row.textContent).toBe("Wifi");
    const control = bySelector<HTMLButtonElement>(view, "[role=switch]");
    expect(control.textContent).toBe("");
    expect(control.querySelector("[data-thumb]")).not.toBeNull();
    view.unmount();
  });

  it("keeps an element that carries a data-slot alias and drops an empty content slot", () => {
    // data-slot is two things at once now: the marker of the element a host's own
    // content is portalled into (a slot placeholder), and the compatibility alias
    // every component emits for the reference stylesheets. The root part's
    // fallback content has to keep the second and drop the first.
    function BareButton(): ReactNode {
      const handle = usePrimitive(button, { label: "Save" });
      return usePart("root", handle);
    }
    const view = render(<BareButton />);
    const element = bySelector<HTMLButtonElement>(view, "button");
    // The button's content slot is empty and the host's, so it is not content...
    expect(element.querySelector("[data-slot=content]")).toBeNull();
    // ...while the label the component rendered is.
    expect(element.textContent).toBe("Save");
    view.unmount();
  });

  it("takes over a thumb part, which is the element the component already draws", async () => {
    function HostThumb(props: { checked: boolean }): ReactNode {
      const handle = usePrimitive(switchControl, { checked: props.checked, label: "Wifi" });
      return usePart("thumb", handle, { className: "own" });
    }
    const view = render(<HostThumb checked={false} />);
    const thumb = bySelector<HTMLElement>(view, "[data-part=thumb]");
    expect(thumb.tagName).toBe("SPAN");
    expect(thumb.className).toBe("own");
    expect(thumb.getAttribute("aria-hidden")).toBe("true");
    expect(thumb.getAttribute("data-state")).toBe("off");
    // The switch patch reaches the part element, so the host's thumb follows.
    await view.rerenderAsync(<HostThumb checked />);
    expect(thumb.getAttribute("data-state")).toBe("on");
    view.unmount();
  });

  it("keeps the slider's role, its drag and its value when the host owns the element", async () => {
    // The root part is the element role="slider" names, and the root is what the
    // host owns here - the contract is role, drag and value. The thumb, track and
    // fill are elements of their own now, so taking one of those over is the
    // other half of this, tested below.
    let instanceElement: HTMLElement | undefined;
    function HostSlider(): ReactNode {
      const handle = usePrimitive(slider, {
        defaultValue: 50,
        min: 0,
        max: 100,
        label: "Volume",
      });
      instanceElement = handle.instance?.element;
      return usePart("root", handle, { "data-testid": "slider" });
    }
    const view = render(<HostSlider />);
    const element = bySelector<HTMLElement>(view, "[data-testid=slider]");
    expect(element.getAttribute("role")).toBe("slider");
    expect(element.getAttribute("aria-valuenow")).toBe("50");
    expect(element.getAttribute("data-state")).toBe("idle");
    if (instanceElement === undefined) {
      throw new Error("the slider instance should exist");
    }
    // The kit measures its own element; jsdom has no layout, so give it one.
    instanceElement.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 100,
      height: 20,
      right: 100,
      bottom: 20,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    await act(async () => {
      element.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          clientX: 75,
          clientY: 5,
          pointerId: 1,
        }),
      );
    });
    expect(element.getAttribute("data-state")).toBe("dragging");
    expect(element.getAttribute("aria-valuenow")).toBe("75");

    await act(async () => {
      element.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          cancelable: true,
          clientX: 75,
          clientY: 5,
          pointerId: 1,
        }),
      );
    });
    expect(element.getAttribute("data-state")).toBe("idle");

    await act(async () => {
      element.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
      );
    });
    expect(element.getAttribute("aria-valuenow")).toBe("76");
    view.unmount();
  });

  it("re-reads a part when the component patches the part element", async () => {
    function HostProgress(props: { value: number }): ReactNode {
      const handle = usePrimitive(progress, { value: props.value, showValue: true });
      return usePart("value", handle, { "data-testid": "value" });
    }
    const view = render(<HostProgress value={10} />);
    const value = bySelector<HTMLElement>(view, "[data-testid=value]");
    expect(value.textContent).toBe("10%");
    await view.rerenderAsync(<HostProgress value={80} />);
    expect(value.textContent).toBe("80%");
    view.unmount();
  });
});

describe("a part with geometry: slider and progress", () => {
  // Slider, progress and meter used to paint their track, fill, bar and thumb as
  // the root's ::before/::after, which meant there was no element to take over.
  // They render real parts now, so the React side can own one - and the thing
  // worth proving is that owning the visible part does not take the behaviour
  // with it: the root keeps role, ARIA and the drag, and the part the host owns
  // follows the value the kit computed.
  it("gives a host the slider's thumb, while the root keeps the role, drag and value", async () => {
    let instanceElement: HTMLElement | undefined;
    function HostSlider(): ReactNode {
      const handle = usePrimitive(slider, {
        defaultValue: 50,
        min: 0,
        max: 100,
        label: "Volume",
      });
      instanceElement = handle.instance?.element;
      const fill = usePart("fill", handle, { "data-testid": "fill" });
      const thumb = usePart("thumb", handle, { "data-testid": "thumb" });
      // The host owns the composition: the parts it kept are placed inside the
      // root it kept, which is what keeps a pointer press on the thumb the
      // slider's press (the root's listener sees it bubble).
      return usePart("root", handle, {
        "data-testid": "slider",
        children: (
          <>
            {fill}
            {thumb}
          </>
        ),
      });
    }

    const view = render(<HostSlider />);
    const root = bySelector<HTMLElement>(view, "[data-testid=slider]");
    const thumb = bySelector<HTMLElement>(view, "[data-testid=thumb]");
    const fill = bySelector<HTMLElement>(view, "[data-testid=fill]");

    // (a) The host's element is the root, so it keeps the kit's contract.
    expect(root.getAttribute("role")).toBe("slider");
    expect(root.getAttribute("aria-valuenow")).toBe("50");
    expect(root.getAttribute("aria-valuemin")).toBe("0");
    expect(root.getAttribute("aria-valuemax")).toBe("100");
    expect(root.getAttribute("aria-label")).toBe("Volume");
    expect(root.getAttribute("data-state")).toBe("idle");
    // The thumb is the thumb's part, not the root's: its own attributes, and no
    // second role for a screen reader to read.
    expect(thumb.getAttribute("data-part")).toBe("thumb");
    expect(thumb.getAttribute("aria-hidden")).toBe("true");
    expect(thumb.hasAttribute("role")).toBe(false);
    expect(fill.getAttribute("data-part")).toBe("fill");
    expect(thumb.getAttribute("data-percent")).toBe("50");

    if (instanceElement === undefined) {
      throw new Error("the slider instance should exist");
    }
    // The kit measures its own element; jsdom has no layout, so give it one.
    instanceElement.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 100,
      height: 20,
      right: 100,
      bottom: 20,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    // (b) A press on the part the host owns is still the slider's press.
    await act(async () => {
      thumb.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          clientX: 75,
          clientY: 5,
          pointerId: 1,
        }),
      );
    });
    expect(root.getAttribute("data-state")).toBe("dragging");
    expect(root.getAttribute("aria-valuenow")).toBe("75");

    // (c) The thumb's offset follows: data-percent is the number the stylesheet
    // positions the thumb with (base.css: inline-start: attr(data-percent)), so
    // it is the offset the kit computed, expressed where a host can own it.
    expect(thumb.getAttribute("data-percent")).toBe("75");
    // (d) ...and the fill's width follows from the same number.
    expect(fill.getAttribute("data-percent")).toBe("75");

    await act(async () => {
      thumb.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          cancelable: true,
          clientX: 75,
          clientY: 5,
          pointerId: 1,
        }),
      );
    });
    expect(root.getAttribute("data-state")).toBe("idle");

    await act(async () => {
      thumb.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
      );
    });
    expect(root.getAttribute("aria-valuenow")).toBe("76");
    expect(thumb.getAttribute("data-percent")).toBe("76");
    expect(fill.getAttribute("data-percent")).toBe("76");
    view.unmount();
  });

  it("gives a host the progress bar, which keeps data-part and follows the value", async () => {
    function HostProgress(props: { value: number }): ReactNode {
      const handle = usePrimitive(progress, { value: props.value, label: "Upload" });
      const bar = usePart("bar", handle, { "data-testid": "bar", className: "own" });
      return usePart("root", handle, { "data-testid": "progress", children: bar });
    }

    const view = render(<HostProgress value={25} />);
    const root = bySelector<HTMLElement>(view, "[data-testid=progress]");
    const bar = bySelector<HTMLElement>(view, "[data-testid=bar]");
    expect(root.getAttribute("role")).toBe("progressbar");
    expect(root.getAttribute("aria-valuenow")).toBe("25");
    // The host's bar is the kit's bar: same part name, decorative, and carrying
    // the width the stylesheet paints.
    expect(bar.getAttribute("data-part")).toBe("bar");
    expect(bar.className).toBe("own");
    expect(bar.getAttribute("aria-hidden")).toBe("true");
    expect(bar.hasAttribute("role")).toBe(false);
    expect(bar.getAttribute("data-percent")).toBe("25");

    await view.rerenderAsync(<HostProgress value={80} />);
    expect(root.getAttribute("aria-valuenow")).toBe("80");
    expect(bar.getAttribute("data-percent")).toBe("80");
    view.unmount();
  });

  it("renders the documented part sets in the generated wrappers", () => {
    const view = render(
      <div>
        <Slider label="Volume" defaultValue={30} />
        <Progress value={30} showValue />
        <Meter value={30} />
      </div>,
    );
    const partSet = (root: Element | null): string[] => {
      if (root === null) {
        throw new Error("no element");
      }
      return [...new Set([...root.querySelectorAll("[data-part]")].map(
        (element) => element.getAttribute("data-part") ?? "",
      ))].sort();
    };
    const [sliderElement, progressElement, meterElement] = [
      ...view.container.querySelectorAll(":scope > div > *"),
    ];
    expect(partSet(sliderElement ?? null)).toEqual(["fill", "thumb", "track"]);
    expect(partSet(progressElement ?? null)).toEqual(["bar", "track", "value"]);
    expect(partSet(meterElement ?? null)).toEqual(["bar", "track"]);
    // The root is the component itself and carries no part name.
    expect(sliderElement?.hasAttribute("data-part")).toBe(false);
    expect(progressElement?.hasAttribute("data-part")).toBe(false);
    expect(meterElement?.hasAttribute("data-part")).toBe(false);
    view.unmount();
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

  it("renders a named part from the description when there is no DOM to read", () => {
    function ServerProgress(): ReactNode {
      const handle = usePrimitive(progress, { value: 25, showValue: true });
      return usePart("value", handle);
    }
    const html = renderToString(<ServerProgress />);
    expect(html).toContain('data-part="value"');
    expect(html).toContain("25%");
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

// ---------------------------------------------------------------------------
// Same-commit updates: a prop change reaches the part before the commit ends
// ---------------------------------------------------------------------------

describe("same-commit updates", () => {
  it("follows a prop change in the commit that carried it, with no microtask", () => {
    let renders = 0;
    function HostProgress(props: { value: number }): ReactNode {
      renders += 1;
      const handle = usePrimitive(progress, { value: props.value, showValue: true });
      // The part is read in this render, before useComponent's layout effect has
      // applied the prop the render itself carried. The store's settle effect
      // re-renders through the subscriber before paint, so the assertions below
      // hold without an await.
      return (
        <div>
          {usePart("value", handle, { "data-testid": "value" })}
          <span data-testid="handle" data-value={String(handle.state.value)} />
        </div>
      );
    }

    const view = render(<HostProgress value={10} />);
    const value = bySelector<HTMLElement>(view, "[data-testid=value]");
    const handle = bySelector<HTMLElement>(view, "[data-testid=handle]");
    expect(value.textContent).toBe("10%");
    expect(handle.getAttribute("data-value")).toBe("10");

    const before = renders;
    view.rerender(<HostProgress value={80} />);
    // No await: the host's element already carries the new value, and so does
    // the handle's state, in the commit that changed the prop.
    expect(value.textContent).toBe("80%");
    expect(handle.getAttribute("data-value")).toBe("80");

    // The sync costs one extra render, and it does not become a loop: a rerender
    // whose props did not move settles with the host's own render.
    const synced = renders;
    view.rerender(<HostProgress value={80} />);
    expect(value.textContent).toBe("80%");
    expect(renders - synced).toBe(1);
    expect(renders - before).toBeLessThanOrEqual(3);
    view.unmount();
  });

  it("keeps the generated wrapper's render props current in the same commit", () => {
    const own = (part: PartElementProps): ReactNode => <div data-testid="own" {...part} />;
    const view = render(<Progress value={10} showValue render={own} />);
    const element = bySelector<HTMLElement>(view, "[data-testid=own]");
    expect(element.getAttribute("aria-valuenow")).toBe("10");
    view.rerender(<Progress value={80} showValue render={own} />);
    // The wrapper's render path reads the same instance DOM; it is fixed by the
    // same sync point, not only the usePrimitive hook.
    expect(element.getAttribute("aria-valuenow")).toBe("80");
    expect(element.getAttribute("role")).toBe("progressbar");
    view.unmount();
  });
});

// ---------------------------------------------------------------------------
// Choosing which match: { index } and { scope }
// ---------------------------------------------------------------------------

describe("choosing which match", () => {
  it("takes the third star for { index: 2 } and the first without options", async () => {
    function HostStars(): ReactNode {
      const handle = usePrimitive(rating, { value: 0, max: 5, label: "Score" });
      return (
        <div>
          {usePart("star", handle, { "data-testid": "third" }, undefined, { index: 2 })}
          {usePart("star", handle, { "data-testid": "first" })}
        </div>
      );
    }
    const view = render(<HostStars />);
    const third = bySelector<HTMLElement>(view, "[data-testid=third]");
    expect(third.getAttribute("data-index")).toBe("2");
    expect(third.getAttribute("aria-label")).toBe("3 of 5");
    expect(third.getAttribute("data-part")).toBe("star");
    // Document order is still the default.
    expect(bySelector<HTMLElement>(view, "[data-testid=first]").getAttribute("data-index")).toBe(
      "0",
    );

    // The element is the third part for real: pressing it rates three stars.
    await act(async () => third.click());
    expect(third.getAttribute("data-state")).toBe("filled");
    expect(bySelector<HTMLElement>(view, "[data-testid=first]").getAttribute("data-state")).toBe(
      "filled",
    );
    view.unmount();
  });

  it("restricts the search with { scope } to the component's own elements", () => {
    const items = [
      { id: "draft", title: "Drafted" },
      { id: "ship", title: "Shipped" },
    ];
    function HostTitles(): ReactNode {
      const handle = usePrimitive(timeline, { items, label: "Release" });
      return (
        <div>
          {usePart("title", handle, { "data-testid": "scoped" }, undefined, {
            scope: '[data-id="ship"]',
          })}
          {usePart("title", handle, { "data-testid": "first" })}
        </div>
      );
    }
    const view = render(<HostTitles />);
    // The timeline renders one title per item; the scope takes the one inside
    // the item it names, which is "the row of a specific item".
    expect(bySelector<HTMLElement>(view, "[data-testid=scoped]").textContent).toBe("Shipped");
    expect(bySelector<HTMLElement>(view, "[data-testid=first]").textContent).toBe("Drafted");
    view.unmount();
  });

  it("evaluates a scope selector as ordinary CSS on a live host", () => {
    const items = [
      { id: "draft", title: "Drafted" },
      { id: "ship", title: "Shipped" },
    ];
    function HostTitle(): ReactNode {
      const handle = usePrimitive(timeline, { items, label: "Release" });
      // A descendant combinator is CSS the browser answers; the description path
      // (no DOM) refuses it rather than guessing, which the server test below
      // pins down.
      return usePart("title", handle, { "data-testid": "title" }, undefined, {
        scope: '[data-part="timeline"] > [data-id="ship"]',
      });
    }
    const view = render(<HostTitle />);
    expect(bySelector<HTMLElement>(view, "[data-testid=title]").textContent).toBe("Shipped");
    view.unmount();
  });

  it("reports an index past the last match", () => {
    function TooFar(): ReactNode {
      const handle = usePrimitive(rating, { value: 0, max: 5, label: "Score" });
      return usePart("star", handle, undefined, undefined, { index: 5 });
    }
    expect(() => render(<TooFar />)).toThrow(/5 is out of range/u);
    expect(() => render(<TooFar />)).toThrow(/data-part="star"/u);
  });

  it("reports a scope selector that is not valid CSS", () => {
    const items = [{ id: "ship", title: "Shipped" }];
    function Broken(): ReactNode {
      const handle = usePrimitive(timeline, { items });
      return usePart("title", handle, undefined, undefined, { scope: "##" });
    }
    // A live host asks the browser, and a broken selector is the host's typo:
    // it is reported as one rather than swallowed as "no match".
    expect(() => render(<Broken />)).toThrow(/is not a valid CSS selector/u);
  });

  it("reports a scope that matches nothing", () => {
    const items = [{ id: "draft", title: "Drafted" }];
    function NoRow(): ReactNode {
      const handle = usePrimitive(timeline, { items });
      return usePart("title", handle, undefined, undefined, { scope: '[data-id="ship"]' });
    }
    expect(() => render(<NoRow />)).toThrow(/none of them is inside an element matching/u);
  });

  it("resolves index and scope from the description when there is no DOM", () => {
    const items = [
      { id: "draft", title: "Drafted" },
      { id: "ship", title: "Shipped" },
    ];
    // The component's props are the part options, so a render is the options.
    function ServerTitle(options: PartOptions): ReactNode {
      const handle = usePrimitive(timeline, { items });
      return usePart("title", handle, undefined, undefined, options);
    }
    // A server render has no elements, so the description's own order answers
    // the index...
    expect(renderToString(<ServerTitle index={1} />)).toContain("Shipped");
    // ...and its ancestor chain answers a compound scope selector.
    expect(renderToString(<ServerTitle scope={'[data-id="ship"]'} />)).toContain("Shipped");
  });

  it("refuses a scope selector a description cannot answer", () => {
    const items = [{ id: "ship", title: "Shipped" }];
    function ServerScoped(): ReactNode {
      const handle = usePrimitive(timeline, { items });
      return usePart("title", handle, undefined, undefined, {
        scope: '[data-id="ship"] [data-x]',
      });
    }
    expect(() => renderToString(<ServerScoped />)).toThrow(/needs a live DOM/u);
  });
});

// ---------------------------------------------------------------------------
// Portalled parts: the live layer root
// ---------------------------------------------------------------------------

// A minimal overlay: the root is the element a host can own, and the panel the
// component renders is portalled into the layer root. The panel is therefore not
// under the instance element at all, which is exactly the shape the primitive
// layer used to read from the description.
const overlay = defineComponent({
  name: "test-overlay",
  props: { open: prop.boolean(false), label: prop.text("Panel") },
  setup({ props }) {
    return {
      view() {
        const current = props();
        return {
          tag: "div",
          attrs: { "data-testid": "mount" },
          children: [
            { tag: "span", attrs: { "data-part": "trigger" }, children: ["open"] },
            {
              tag: "div",
              portal: true,
              attrs: {
                "data-part": "panel",
                role: "dialog",
                "data-state": current.open ? "open" : "closed",
                hidden: current.open ? undefined : true,
              },
              children: [
                { tag: "p", attrs: { "data-part": "body" }, children: [current.label] },
              ],
            },
          ],
        };
      },
    };
  },
});

describe("a portalled part", () => {
  function HostOverlay(props: { open: boolean; label?: string }): ReactNode {
    const handle = usePrimitive(overlay, { open: props.open, label: props.label ?? "Sign in" });
    return (
      <div>
        {usePart("panel", handle, { "data-testid": "panel" })}
        <div data-testid="body-host">{usePart("body", handle)}</div>
      </div>
    );
  }

  it("is resolved from the live node under the layer root", () => {
    const view = render(<HostOverlay open={false} />);
    const panel = bySelector<HTMLElement>(view, "[data-testid=panel]");
    expect(panel.getAttribute("role")).toBe("dialog");
    expect(panel.getAttribute("data-state")).toBe("closed");
    expect(panel.hasAttribute("hidden")).toBe(true);

    // The component's own panel is portalled, so it is not under the instance
    // element: it lives under the layer root, and that is the node the part is
    // read from. Host and node agree because they are the same part.
    const live = document.querySelector<HTMLElement>("[data-ui-kit-layer-root] [data-part=panel]");
    expect(live).not.toBeNull();
    expect(live?.closest("[data-ui-kit-layer-root]")).not.toBeNull();
    expect(live?.getAttribute("data-state")).toBe(panel.getAttribute("data-state"));
    expect(live?.hasAttribute("hidden")).toBe(panel.hasAttribute("hidden"));
    expect(live?.getAttribute("role")).toBe(panel.getAttribute("role"));
    view.unmount();
  });

  it("keeps two instances' portalled panels apart", () => {
    // Both instances put a data-part="panel" element in the same layer root, so
    // resolving by the marker alone would cross them. The part is matched to its
    // node through the description identity the renderer stores on the node.
    function TwoOverlays(props: { first: boolean; second: boolean }): ReactNode {
      const first = usePrimitive(overlay, { open: props.first, label: "One" });
      const second = usePrimitive(overlay, { open: props.second, label: "Two" });
      return (
        <div>
          <div data-testid="one">{usePart("panel", first)}</div>
          <div data-testid="two">{usePart("panel", second)}</div>
        </div>
      );
    }
    const view = render(<TwoOverlays first second={false} />);
    const stateOf = (testId: string): string | null =>
      bySelector<HTMLElement>(view, "[data-testid=" + testId + "] [data-part=panel]").getAttribute(
        "data-state",
      );
    expect(stateOf("one")).toBe("open");
    expect(stateOf("two")).toBe("closed");

    view.rerender(<TwoOverlays first={false} second />);
    expect(stateOf("one")).toBe("closed");
    expect(stateOf("two")).toBe("open");
    view.unmount();
  });

  it("follows the open state in the same commit", () => {
    const view = render(<HostOverlay open={false} />);
    const panel = bySelector<HTMLElement>(view, "[data-testid=panel]");
    expect(panel.getAttribute("data-state")).toBe("closed");

    // The store watches the layer root for this part, so the patch that opening
    // makes is seen before paint and the host's panel is current in this commit.
    view.rerender(<HostOverlay open />);
    expect(panel.getAttribute("data-state")).toBe("open");
    expect(panel.hasAttribute("hidden")).toBe(false);

    // A part nested inside the portalled panel follows its content too.
    expect(bySelector<HTMLElement>(view, "[data-testid=body-host]").textContent).toBe("Sign in");
    view.rerender(<HostOverlay open label="Sign out" />);
    expect(bySelector<HTMLElement>(view, "[data-testid=body-host]").textContent).toBe("Sign out");
    view.unmount();
  });

  it("resolves a component's marked, portalled panel: a command palette", () => {
    function HostCommand(props: { open: boolean }): ReactNode {
      const handle = usePrimitive(command, {
        open: props.open,
        label: "Commands",
        groups: [{ id: "g", label: "Group", items: [{ id: "a", label: "Alpha" }] }],
      });
      return usePart("panel", handle, { "data-testid": "panel" });
    }
    const view = render(<HostCommand open />);
    const panel = bySelector<HTMLElement>(view, "[data-testid=panel]");
    // The palette's panel is its root (marked data-part="panel") and it is
    // portalled: the part is the live panel, read through the layer root.
    expect(panel.getAttribute("data-part")).toBe("panel");
    expect(panel.getAttribute("role")).toBe("dialog");
    expect(panel.getAttribute("data-state")).toBe("open");
    expect(panel.hasAttribute("hidden")).toBe(false);

    view.rerender(<HostCommand open={false} />);
    expect(panel.getAttribute("data-state")).toBe("closed");
    expect(panel.hasAttribute("hidden")).toBe(true);
    view.unmount();
  });

  it("follows a dialog's portalled panel, which is the component's root", () => {
    function HostDialog(props: { open: boolean }): ReactNode {
      const handle = usePrimitive(dialog, {
        open: props.open,
        label: "Settings",
        description: "Change things",
      });
      return (
        <div>
          {usePart("root", handle, { "data-testid": "panel" })}
          <div data-testid="desc">{usePart("description", handle)}</div>
        </div>
      );
    }
    const view = render(<HostDialog open />);
    const panel = bySelector<HTMLElement>(view, "[data-testid=panel]");
    expect(panel.getAttribute("role")).toBe("dialog");
    expect(panel.getAttribute("aria-label")).toBe("Settings");
    expect(panel.getAttribute("data-state")).toBe("open");
    // The dialog's panel is the instance element and it lives under the layer
    // root, so the live node is the one on screen.
    expect(
      document
        .querySelector('[data-ui-kit-layer-root] [role=dialog][aria-label="Settings"]')
        ?.getAttribute("data-state"),
    ).toBe("open");

    view.rerender(<HostDialog open={false} />);
    expect(panel.getAttribute("data-state")).toBe("closed");
    expect(bySelector<HTMLElement>(view, "[data-testid=desc]").textContent).toBe("Change things");
    view.unmount();
  });
});
