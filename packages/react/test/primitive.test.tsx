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
import { button, progress, rating, slider, switchControl } from "@ui-kit/core";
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
import type { PartElementProps, PartHostProps, PrimitiveState, RenderProp } from "../src/primitive";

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
      const handle = usePrimitive(switchControl, { defaultChecked: true, label: "Wifi" });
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
    // The switch's own label is its root's content, and the host wrote none.
    expect(host.textContent).toBe("Wifi");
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
    // The switch's label is not the whole switch: its thumb and its label span
    // both come from the component, and the host wrote none of them.
    const control = bySelector<HTMLButtonElement>(view, "[role=switch]");
    expect(control.textContent).toBe("Wifi");
    expect(control.querySelector("[data-thumb]")).not.toBeNull();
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
