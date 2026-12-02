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
import { Avatar, AvatarFallback, AvatarImage } from "../src/avatar";
import {
  ColorPicker,
  ColorPickerArea,
  ColorPickerAreaThumb,
  ColorPickerInput,
  ColorPickerSlider,
  ColorPickerSliderThumb,
  ColorPickerSwatch,
  ColorPickerSwatches,
  ColorPickerSwatchItem,
} from "../src/color-picker";
import { Field, FieldDescription, FieldError, FieldLabel } from "../src/field";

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
    // The part's value is its id suffix now: the data-slot vocabulary replaced
    // the data-value marker, so the id is the machine-readable name.
    expect(tabs.map((tab) => tab.id.split("-tab-").pop())).toEqual(["account", "password"]);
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
describe("composing a colour picker out of parts", () => {
  const presets = ["#0000ff", "#00ff00"];

  function Composed(props: { onValueChange?: (value: string) => void }) {
    return (
      <ColorPicker label="Accent" defaultValue="#ff0000" onChange={props.onValueChange}>
        <ColorPickerArea>
          <ColorPickerAreaThumb />
        </ColorPickerArea>
        <ColorPickerSlider channel="hue">
          <ColorPickerSliderThumb />
        </ColorPickerSlider>
        <ColorPickerInput aria-label="Hex" />
        <ColorPickerSwatch />
        <ColorPickerSwatches aria-label="Presets">
          {presets.map((preset) => (
            <ColorPickerSwatchItem key={preset} value={preset} />
          ))}
        </ColorPickerSwatches>
      </ColorPicker>
    );
  }

  it("renders the reference's inline tree with the kit's roles and ARIA", () => {
    const view = render(<Composed />);
    // A composed picker is a group, not a popover: no trigger, no panel.
    const root = bySelector<HTMLElement>(view, '[data-slot="color-picker"]');
    expect(root.getAttribute("role")).toBe("group");
    // A composed picker has no trigger to carry the label, so the group is named.
    expect(root.getAttribute("aria-label")).toBe("Accent");
    expect(root.getAttribute("data-color")).toBe("#ff0000");
    expect(view.container.querySelector("[data-trigger]")).toBeNull();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    const area = bySelector<HTMLElement>(view, "[data-part=area]");
    expect(area.getAttribute("role")).toBe("slider");
    expect(area.getAttribute("aria-valuetext")).toBe("Saturation 100%, brightness 100%");
    expect(bySelector(view, "[data-part=area-thumb]")).toBeDefined();
    const slider = bySelector<HTMLElement>(view, "[data-part=slider]");
    expect(slider.getAttribute("role")).toBe("slider");
    expect(slider.getAttribute("aria-valuenow")).toBe("0");
    expect(bySelector(view, "[data-part=slider-thumb]")).toBeDefined();
    expect(bySelector(view, "[data-part=input]")).toBeInstanceOf(HTMLInputElement);
    expect(bySelector(view, "[data-part=swatch]").getAttribute("aria-label")).toBe("Color #ff0000");
    expect(bySelector(view, "[data-part=swatches]").getAttribute("aria-label")).toBe("Presets");
    expect(view.container.querySelectorAll("[data-part=swatch-item]")).toHaveLength(2);
    view.unmount();
  });

  it("drags on the area and reports the colour under the pointer", async () => {
    const seen: string[] = [];
    const view = render(<Composed onValueChange={(value) => seen.push(value)} />);
    const area = bySelector<HTMLElement>(view, "[data-part=area]");
    area.getBoundingClientRect = box(100, 100);
    await act(async () => {
      area.dispatchEvent(pointer("pointerdown", 50, 25));
    });
    // Half way across is saturation 50%, a quarter down is brightness 75%.
    expect(area.getAttribute("aria-valuetext")).toBe("Saturation 50%, brightness 75%");
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatch(/^#[0-9a-f]{6}$/u);
    view.unmount();
  });

  it("changes hue with a press on the slider and with the keyboard", async () => {
    const seen: string[] = [];
    const view = render(<Composed onValueChange={(value) => seen.push(value)} />);
    const slider = bySelector<HTMLElement>(view, "[data-part=slider]");
    slider.getBoundingClientRect = box(100, 10);
    await act(async () => {
      slider.dispatchEvent(pointer("pointerdown", 25, 5));
    });
    expect(slider.getAttribute("aria-valuenow")).toBe("90");
    await act(async () => {
      slider.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
      );
    });
    expect(slider.getAttribute("aria-valuenow")).toBe("91");
    expect(seen).toHaveLength(2);
    view.unmount();
  });

  it("selects a preset from the swatch list", async () => {
    const seen: string[] = [];
    const view = render(<Composed onValueChange={(value) => seen.push(value)} />);
    const items = [...view.container.querySelectorAll<HTMLElement>("[data-part=swatch-item]")];
    expect(items[0]?.getAttribute("data-slot")).toBe("color-picker-swatch-item");
    await act(async () => {
      items[0]?.click();
    });
    expect(seen).toEqual(["#0000ff"]);
    expect(bySelector(view, "[data-part=swatch]").getAttribute("aria-label")).toBe("Color #0000ff");
    view.unmount();
  });

  it("accepts a hex typed into the field", async () => {
    const seen: string[] = [];
    const view = render(<Composed onValueChange={(value) => seen.push(value)} />);
    const input = bySelector<HTMLInputElement>(view, "[data-part=input]");
    await act(async () => {
      input.value = "#00ff00";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(seen).toEqual(["#00ff00"]);
    expect(bySelector(view, "[data-part=area]").getAttribute("aria-valuetext")).toBe(
      "Saturation 100%, brightness 100%",
    );
    view.unmount();
  });

  it("keeps the whole component working when no parts are passed", () => {
    const view = render(<ColorPicker label="Accent" defaultValue="#ff0000" />);
    const trigger = bySelector<HTMLElement>(view, "[data-trigger]");
    expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
    expect(bySelector(view, "[data-slot=color-picker-value]").textContent).toBe("#ff0000");
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    view.unmount();
  });

  it("says how to wire a part used outside its picker", () => {
    expect(() => render(<ColorPickerArea />)).toThrow(/must be rendered inside <ColorPicker>/u);
  });
});

describe("composing an avatar out of parts", () => {
  it("renders the image and the fallback with the kit's state", () => {
    const view = render(
      <Avatar>
        <AvatarImage src="https://example.test/ada.png" alt="Ada Lovelace" />
        <AvatarFallback>AL</AvatarFallback>
      </Avatar>,
    );
    const root = bySelector<HTMLElement>(view, '[data-slot="avatar"]');
    // The image's alt is the name, so the root stays silent: the kit announces
    // a person once, on whichever element carries the words.
    expect(root.getAttribute("role")).toBeNull();
    expect(root.getAttribute("data-state")).toBe("loading");
    const image = bySelector<HTMLImageElement>(view, "[data-part=image]");
    expect(image.getAttribute("alt")).toBe("Ada Lovelace");
    expect(image.src).toBe("https://example.test/ada.png");
    expect(image.hasAttribute("hidden")).toBe(false);
    const fallback = bySelector<HTMLElement>(view, "[data-part=initials]");
    // The host's children are the fallback's content.
    expect(fallback.textContent).toBe("AL");
    expect(fallback.hasAttribute("hidden")).toBe(true);
    view.unmount();
  });

  it("shows the fallback when the image fails and reports the state", async () => {
    const statuses: string[] = [];
    const view = render(
      <Avatar onStatusChange={(status) => statuses.push(status)}>
        <AvatarImage src="https://example.test/missing.png" alt="Ada Lovelace" />
        <AvatarFallback>AL</AvatarFallback>
      </Avatar>,
    );
    const image = bySelector<HTMLImageElement>(view, "[data-part=image]");
    await act(async () => {
      image.dispatchEvent(new Event("error"));
    });
    expect(statuses).toEqual(["error"]);
    expect(bySelector<HTMLElement>(view, "[data-part=image]").hasAttribute("hidden")).toBe(true);
    expect(bySelector<HTMLElement>(view, "[data-part=initials]").hasAttribute("hidden")).toBe(false);
    expect(bySelector<HTMLElement>(view, '[data-slot="avatar"]').getAttribute("data-state")).toBe(
      "error",
    );
    view.unmount();
  });

  it("keeps the whole component working when no parts are passed", () => {
    const view = render(<Avatar name="Ada Lovelace" />);
    expect(bySelector(view, "[data-part=initials]").textContent).toBe("AL");
    view.unmount();
  });

  it("loads an image part the host wrapped in its own component", async () => {
    function MyImage() {
      return <AvatarImage src="https://example.test/ada.png" alt="Ada Lovelace" />;
    }
    const statuses: string[] = [];
    const view = render(
      <Avatar onStatusChange={(status) => statuses.push(status)}>
        <MyImage />
        <AvatarFallback>AL</AvatarFallback>
      </Avatar>,
    );
    const root = bySelector<HTMLElement>(view, '[data-slot="avatar"]');
    expect(root.getAttribute("data-state")).toBe("loading");
    const image = bySelector<HTMLImageElement>(view, "[data-part=image]");
    expect(image.hasAttribute("hidden")).toBe(false);
    await act(async () => {
      image.dispatchEvent(new Event("load"));
    });
    expect(statuses).toEqual(["loaded"]);
    view.unmount();
  });
});

describe("composing a field out of parts", () => {
  it("wires the caption and the two messages to the control's ids", () => {
    const view = render(
      <Field id="brand" required>
        <FieldLabel>Brand color</FieldLabel>
        <input aria-label="Brand" />
        <FieldDescription>Used on the invoice.</FieldDescription>
        <FieldError>Pick a brand colour.</FieldError>
      </Field>,
    );
    const root = bySelector<HTMLElement>(view, '[data-slot="field"]');
    expect(root.getAttribute("data-required")).toBe("");
    const label = bySelector<HTMLElement>(view, "[data-part=label]");
    expect(label.tagName).toBe("LABEL");
    expect(label.getAttribute("for")).toBe("brand");
    expect(label.getAttribute("id")).toBe("brand-label");
    // The host's children are the caption, in full: the composed caption is the
    // host's content, so the kit's required marker is not added to it.
    expect(label.textContent).toBe("Brand color");
    const description = bySelector<HTMLElement>(view, "[data-part=description]");
    expect(description.getAttribute("id")).toBe("brand-hint");
    expect(description.textContent).toBe("Used on the invoice.");
    const error = bySelector<HTMLElement>(view, "[data-part=error]");
    expect(error.getAttribute("id")).toBe("brand-error");
    expect(error.textContent).toBe("Pick a brand colour.");
    view.unmount();
  });

  it("keeps the whole component working when no parts are passed", () => {
    const view = render(
      <Field label="Email" hint="We never share it." error="Required." invalid />,
    );
    expect(bySelector(view, '[data-slot="field-label"]').textContent).toBe("Email");
    expect(bySelector(view, "[data-hint]").textContent).toBe("We never share it.");
    expect(bySelector(view, "[data-error]").textContent).toBe("Required.");
    expect(bySelector(view, '[data-slot="field"]').getAttribute("data-invalid")).toBe("");
    view.unmount();
  });

  it("says how to wire a part used outside its field", () => {
    expect(() => render(<FieldLabel>Label</FieldLabel>)).toThrow(/must be rendered inside <Field>/u);
  });
});

describe("composition through a host's own wrappers", () => {
  it("finds the parts and the presets inside a row the host wrote", () => {
    const view = render(
      <ColorPicker label="Accent" defaultValue="#ff0000">
        <div data-slot="row">
          <ColorPickerSwatches aria-label="Presets">
            <ColorPickerSwatchItem value="#0000ff" />
            <ColorPickerSwatchItem value="#00ff00" />
          </ColorPickerSwatches>
        </div>
        <div data-slot="row">
          <ColorPickerInput aria-label="Hex" />
        </div>
      </ColorPicker>,
    );
    expect(view.container.querySelectorAll("[data-part=swatch-item]")).toHaveLength(2);
    expect(bySelector(view, "[data-part=swatches]").getAttribute("aria-label")).toBe("Presets");
    expect(view.container.querySelector("[data-trigger]")).toBeNull();
    view.unmount();
  });

  it("finds an avatar's image inside a wrapper", () => {
    const view = render(
      <Avatar>
        <div data-slot="row">
          <AvatarImage src="https://example.test/ada.png" alt="Ada Lovelace" />
          <AvatarFallback>AL</AvatarFallback>
        </div>
      </Avatar>,
    );
    expect(bySelector<HTMLImageElement>(view, "[data-part=image]").src).toBe(
      "https://example.test/ada.png",
    );
    view.unmount();
  });
});
