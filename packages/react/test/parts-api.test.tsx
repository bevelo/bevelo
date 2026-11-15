// The part components, proven the way the reference composes them.
//
// A host that wants the reference's API writes <Slider> with parts inside it and
// expects the same DOM contract and the same behaviour the whole component has.
// These tests are parity tests: the composed tree must produce the same roles,
// ARIA, data attributes and reactions, because otherwise the parts are a second
// component wearing the first one's name.

import { act } from "react";
import { createRoot } from "react-dom/client";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  Slider,
  SliderControl,
  SliderFill,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
  SliderValue,
} from "../src/slider";
import { Tabs, TabsList, TabsPanel, TabsTab, TabsTrigger } from "../src/tabs";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no PointerEvent, and the kit's drag path ignores a plain MouseEvent
// (`event instanceof PointerEvent` is how a slider decides a press is a pointer
// press), so the drag test brings its own.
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

/** A laid-out box for an element: jsdom has no layout at all. */
function box(width: number, height: number): () => DOMRect {
  return () =>
    ({
      left: 0,
      top: 0,
      width,
      height,
      right: width,
      bottom: height,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
}

function pointer(type: string, clientX: number, clientY = 5): PointerEvent {
  return new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX,
    clientY,
    pointerId: 1,
  });
}

afterEach(() => {
  document.body.innerHTML = "";
});

// The reference example, written against our part names.
function ComposedSlider(props: { defaultValue: number; onValueChange?: (value: number) => void }) {
  return (
    <Slider label="Volume" defaultValue={props.defaultValue} onChange={props.onValueChange}>
      <div data-slot="row">
        <SliderValue />
      </div>
      <SliderControl>
        <SliderTrack>
          <SliderIndicator />
          <SliderThumb />
        </SliderTrack>
      </SliderControl>
    </Slider>
  );
}

describe("composing a slider out of parts", () => {
  it("produces the whole component's root contract and part names", () => {
    const composed = render(<ComposedSlider defaultValue={75} />);
    const whole = render(<Slider label="Volume" defaultValue={75} />);

    const composedRoot = bySelector<HTMLElement>(composed, "[role=slider]");
    const wholeRoot = bySelector<HTMLElement>(whole, "[role=slider]");
    // Same tag, same role and the same ARIA: the part is the kit's element.
    expect(composedRoot.tagName).toBe(wholeRoot.tagName);
    for (const name of [
      "role",
      "aria-valuemin",
      "aria-valuemax",
      "aria-valuenow",
      "aria-orientation",
      "aria-label",
      "data-state",
      "data-orientation",
      "data-value",
      "data-percent",
      "tabindex",
    ]) {
      expect(composedRoot.getAttribute(name)).toBe(wholeRoot.getAttribute(name));
    }
    // The parts carry the names the kit's markers and the reference agree on.
    expect(bySelector(composed, "[data-part=track]")).toBeDefined();
    expect(bySelector(composed, "[data-part=fill]").getAttribute("data-slot")).toBe(
      "slider-indicator",
    );
    expect(bySelector(composed, "[data-part=thumb]").getAttribute("data-slot")).toBe(
      "slider-thumb",
    );
    // The reference's name for the filled part resolves to the same element.
    composed.rerender(
      <Slider label="Volume" defaultValue={75}>
        <SliderControl>
          <SliderTrack>
            <SliderFill />
            <SliderThumb />
          </SliderTrack>
        </SliderControl>
      </Slider>,
    );
    expect(bySelector(composed, "[data-part=fill]").hasAttribute("data-percent")).toBe(true);
    composed.unmount();
    whole.unmount();
  });

  it("drags, and moves the thumb and the fill with the value", async () => {
    const view = render(<ComposedSlider defaultValue={50} />);
    const root = bySelector<HTMLElement>(view, "[role=slider]");
    const thumb = bySelector<HTMLElement>(view, "[data-part=thumb]");
    const fill = bySelector<HTMLElement>(view, "[data-part=fill]");
    // The host's element is the one on screen; the kit measures it through the
    // part layer, so giving the host a box is enough for the drag to be real.
    root.getBoundingClientRect = box(100, 20);

    await act(async () => {
      thumb.dispatchEvent(pointer("pointerdown", 75));
    });
    expect(root.getAttribute("data-state")).toBe("dragging");
    expect(root.getAttribute("aria-valuenow")).toBe("75");
    expect(thumb.getAttribute("data-percent")).toBe("75");
    expect(fill.getAttribute("data-percent")).toBe("75");

    await act(async () => {
      root.dispatchEvent(pointer("pointermove", 20));
    });
    expect(root.getAttribute("aria-valuenow")).toBe("20");

    await act(async () => {
      root.dispatchEvent(pointer("pointerup", 20));
    });
    expect(root.getAttribute("data-state")).toBe("idle");
    view.unmount();
  });

  it("steps with the keyboard like the whole component", async () => {
    const changes: number[] = [];
    const composed = render(
      <ComposedSlider defaultValue={30} onValueChange={(value) => changes.push(value)} />,
    );
    const root = bySelector<HTMLElement>(composed, "[role=slider]");
    await act(async () => {
      root.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
      );
    });
    expect(root.getAttribute("aria-valuenow")).toBe("31");
    expect(changes).toEqual([31]);
    composed.unmount();
  });

  it("renders the value as text from the state the control reports", async () => {
    const view = render(<ComposedSlider defaultValue={64} />);
    const value = bySelector<HTMLElement>(view, "[data-slot=slider-value]");
    expect(value.textContent).toBe("64");
    const root = bySelector<HTMLElement>(view, "[role=slider]");
    await act(async () => {
      root.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
      );
    });
    expect(bySelector<HTMLElement>(view, "[data-slot=slider-value]").textContent).toBe("65");
    view.unmount();
  });

  it("takes the host's props on a part, merged over the kit's", () => {
    const view = render(
      <Slider label="Volume" defaultValue={10}>
        <SliderControl className="own-control">
          <SliderTrack className="own-track" data-testid="track">
            <SliderThumb aria-label="Volume thumb" className="own-thumb" />
          </SliderTrack>
        </SliderControl>
      </Slider>,
    );
    const root = bySelector<HTMLElement>(view, "[role=slider]");
    expect(root.classList.contains("own-control")).toBe(true);
    // The kit's own attributes survive the host's class name.
    expect(root.getAttribute("aria-valuenow")).toBe("10");
    expect(bySelector(view, "[data-testid=track]").classList.contains("own-track")).toBe(true);
    expect(bySelector(view, "[data-testid=track]").getAttribute("data-part")).toBe("track");
    const thumb = bySelector<HTMLElement>(view, ".own-thumb");
    expect(thumb.getAttribute("aria-label")).toBe("Volume thumb");
    expect(thumb.getAttribute("data-part")).toBe("thumb");
    view.unmount();
  });

  it("keeps the whole component working when no parts are passed", () => {
    const view = render(<Slider label="Volume" defaultValue={40} />);
    const root = bySelector<HTMLElement>(view, "[role=slider]");
    expect(root.querySelector("[data-part=track]")).not.toBeNull();
    expect(root.querySelector("[data-part=thumb]")).not.toBeNull();
    view.unmount();
  });

  it("says how to wire a part used outside its slider", () => {
    expect(() => render(<SliderThumb />)).toThrow(/must be rendered inside <Slider>/u);
  });
});

describe("composing tabs out of parts", () => {
  const items = [
    { value: "profile", label: "Profile" },
    { value: "billing", label: "Billing" },
  ];

  it("renders the reference's tree, which names its tabs only in the parts", () => {
    const view = render(
      <Tabs defaultValue="account">
        <TabsList aria-label="Settings">
          <TabsTab value="account">Account</TabsTab>
          <TabsTab value="password">Password</TabsTab>
        </TabsList>
        <TabsPanel value="account">Update your name and email address.</TabsPanel>
        <TabsPanel value="password">Choose a new password.</TabsPanel>
      </Tabs>,
    );
    const list = bySelector<HTMLElement>(view, "[role=tablist]");
    expect(list.getAttribute("data-part")).toBe("list");
    expect(list.getAttribute("aria-label")).toBe("Settings");
    const tabs = [...view.container.querySelectorAll<HTMLElement>("[role=tab]")];
    expect(tabs.map((tab) => tab.getAttribute("data-value"))).toEqual(["account", "password"]);
    expect(tabs[0]?.getAttribute("aria-selected")).toBe("true");
    expect(tabs[1]?.getAttribute("aria-selected")).toBe("false");
    // The host's children are the tab's content, which wins over the item label.
    expect(tabs[0]?.textContent).toBe("Account");
    const panels = [...view.container.querySelectorAll<HTMLElement>("[role=tabpanel]")];
    expect(panels[0]?.textContent).toBe("Update your name and email address.");
    expect(panels[0]?.hasAttribute("hidden")).toBe(false);
    expect(panels[1]?.hasAttribute("hidden")).toBe(true);
    view.unmount();
  });

  it("selects on a click and reports the value", async () => {
    const seen: string[] = [];
    const view = render(
      <Tabs
        label="Account"
        defaultValue="profile"
        items={items}
        onValueChange={(value) => seen.push(value)}
      >
        <TabsList>
          <TabsTab value="profile">Profile</TabsTab>
          <TabsTrigger value="billing">Billing</TabsTrigger>
        </TabsList>
        <TabsPanel value="profile">one</TabsPanel>
        <TabsPanel value="billing">two</TabsPanel>
      </Tabs>,
    );
    const tabs = [...view.container.querySelectorAll<HTMLElement>("[role=tab]")];
    await act(async () => {
      tabs[1]?.click();
    });
    expect(seen).toEqual(["billing"]);
    const after = [...view.container.querySelectorAll<HTMLElement>("[role=tab]")];
    expect(after[1]?.getAttribute("aria-selected")).toBe("true");
    const panels = [...view.container.querySelectorAll<HTMLElement>("[role=tabpanel]")];
    expect(panels[1]?.hasAttribute("hidden")).toBe(false);
    view.unmount();
  });

  it("refuses a disabled tab's press, like the whole component", async () => {
    const seen: string[] = [];
    const view = render(
      <Tabs defaultValue="overview" onValueChange={(value) => seen.push(value)}>
        <TabsList aria-label="Dashboard">
          <TabsTab value="overview">Overview</TabsTab>
          <TabsTab value="reports" disabled>
            Reports
          </TabsTab>
        </TabsList>
        <TabsPanel value="overview">Revenue.</TabsPanel>
        <TabsPanel value="reports">On the Pro plan.</TabsPanel>
      </Tabs>,
    );
    const tabs = [...view.container.querySelectorAll<HTMLElement>("[role=tab]")];
    expect(tabs[1]?.getAttribute("aria-disabled")).toBe("true");
    await act(async () => {
      tabs[1]?.click();
    });
    expect(seen).toEqual([]);
    const after = [...view.container.querySelectorAll<HTMLElement>("[role=tab]")];
    expect(after[0]?.getAttribute("aria-selected")).toBe("true");
    view.unmount();
  });

  it("says which value a part names that no item has", () => {
    expect(() =>
      render(
        <Tabs defaultValue="a">
          <TabsList>
            <TabsTab value="a">A</TabsTab>
          </TabsList>
          <TabsPanel value="missing">x</TabsPanel>
        </Tabs>,
      ),
    ).toThrow(/no item has that value/u);
  });

  it("keeps the whole component working when no parts are passed", () => {
    const view = render(
      <Tabs
        label="Account"
        defaultValue="profile"
        items={[{ value: "profile", label: "Profile", content: [{ tag: "p", children: ["hi"] }] }]}
      />,
    );
    expect(bySelector(view, "[role=tablist]")).toBeDefined();
    expect(bySelector(view, "[role=tab]").textContent).toBe("Profile");
    view.unmount();
  });
});
