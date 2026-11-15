// The adapter contract: attributes and properties in, the component's own DOM
// out, and one instance per connection. These tests assert that seam, not any
// component's behaviour.

import { button, defineComponent, flush, prop } from "@ui-kit/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineElement } from "../src/element";

// A probe component that exposes every prop kind the adapter has to map, so the
// mapping is tested against the schema rather than against a component's
// incidental DOM.
const probe = defineComponent({
  name: "probe",
  props: {
    label: prop.text("default label"),
    count: prop.number(3),
    active: prop.boolean(false),
    expanded: prop.boolean(true),
    tone: prop.choice(["calm", "loud"], "calm"),
    hint: prop.data<string>(),
    items: prop.list<string>([]),
    payload: prop.data<{ id: string }>(),
    focusableWhenDisabled: prop.boolean(false),
    onPing: prop.fn<() => void>(),
  },
  setup({ props }) {
    return {
      api: {
        get label(): string {
          return props().label;
        },
        ping(): void {
          props.peek().onPing?.();
        },
      },
      view() {
        const p = props();
        return {
          tag: "div",
          attrs: {
            "data-part": "probe",
            "data-label": p.label,
            "data-count": String(p.count),
            "data-active": String(p.active),
            "data-expanded": String(p.expanded),
            "data-tone": p.tone,
            "data-hint": p.hint ?? "",
            "data-items": p.items.join("|"),
            "data-payload": p.payload?.id ?? "",
            "data-focusable": String(p.focusableWhenDisabled),
          },
          children: [p.label],
        };
      },
    };
  },
});

const Probe = defineElement(probe, { tag: "ui-probe" });
type ProbeElement = InstanceType<typeof Probe>;

const ShadowProbe = defineElement(probe, { tag: "ui-probe-shadow", shadow: true });
type ShadowProbeElement = InstanceType<typeof ShadowProbe>;

const Button = defineElement(button, { tag: "ui-button" });
type ButtonElement = InstanceType<typeof Button>;

const FancyProbe = defineElement(probe, { tag: "ui-fancy-probe", extends: "div" });
type FancyProbeElement = InstanceType<typeof FancyProbe>;

// A definition that declares a children prop but renders no content slot: it is
// the one case the adapter still cannot adopt DOM for.
const listing = defineComponent({
  name: "listing",
  props: { children: prop.list<string>([]) },
  setup({ props }) {
    return {
      view() {
        return {
          tag: "div",
          attrs: { "data-part": "listing" },
          children: [...props().children],
        };
      },
    };
  },
});

const Listing = defineElement(listing, { tag: "ui-listing" });
type ListingElement = InstanceType<typeof Listing>;

function create<ElementType extends HTMLElement>(tag: string): ElementType {
  return document.createElement(tag) as ElementType;
}

function mount<ElementType extends HTMLElement>(tag: string): ElementType {
  const element = create<ElementType>(tag);
  document.body.append(element);
  return element;
}

function probePart(element: HTMLElement): HTMLElement {
  const found = element.querySelector("[data-part=probe]");
  if (!(found instanceof HTMLElement)) {
    throw new Error("probe part is missing");
  }
  return found;
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("defineElement", () => {
  it("exposes the registered tag and the attributes derived from the schema", () => {
    expect(Probe.tag).toBe("ui-probe");
    expect([...Probe.observedAttributes]).toEqual([
      "label",
      "count",
      "active",
      "expanded",
      "tone",
      "hint",
      "payload",
      "focusable-when-disabled",
    ]);
    expect([...Probe.observedAttributes]).not.toContain("items");
    expect([...Probe.observedAttributes]).not.toContain("on-ping");
  });

  it("renders the component's element when the tag is created", () => {
    const element = mount<ProbeElement>("ui-probe");
    const view = probePart(element);
    expect(element.instance.element).toBe(view);
    expect(view.tagName).toBe("DIV");
    expect(view.getAttribute("data-label")).toBe("default label");
  });

  it("maps boolean attributes by presence and falls back to the default", () => {
    const element = mount<ProbeElement>("ui-probe");
    const view = probePart(element);

    expect(view.getAttribute("data-active")).toBe("false");
    expect(view.getAttribute("data-expanded")).toBe("true");

    element.setAttribute("active", "");
    flush();
    expect(view.getAttribute("data-active")).toBe("true");

    element.removeAttribute("active");
    flush();
    expect(view.getAttribute("data-active")).toBe("false");
  });

  it("parses number attributes as floats", () => {
    const element = mount<ProbeElement>("ui-probe");
    const view = probePart(element);

    element.setAttribute("count", "4.5");
    flush();
    expect(view.getAttribute("data-count")).toBe("4.5");
    expect(element.count).toBe(4.5);
  });

  it("falls back to the prop's default when a number attribute is unparseable", () => {
    const element = mount<ProbeElement>("ui-probe");
    const view = probePart(element);

    element.setAttribute("count", "not a number");
    flush();
    expect(view.getAttribute("data-count")).toBe("3");
  });

  it("maps text, choice and data attributes to the string they hold", () => {
    const element = mount<ProbeElement>("ui-probe");
    const view = probePart(element);

    element.setAttribute("label", "hello");
    element.setAttribute("tone", "loud");
    element.setAttribute("hint", "typed");
    flush();

    expect(view.getAttribute("data-label")).toBe("hello");
    expect(view.getAttribute("data-tone")).toBe("loud");
    expect(view.getAttribute("data-hint")).toBe("typed");
    expect(element.label).toBe("hello");
  });

  it("reaches camelCase props through kebab-case attribute names", () => {
    const element = mount<ProbeElement>("ui-probe");
    const view = probePart(element);

    expect([...Probe.observedAttributes]).toContain("focusable-when-disabled");
    element.setAttribute("focusable-when-disabled", "");
    flush();

    expect(element.focusableWhenDisabled).toBe(true);
    expect(view.getAttribute("data-focusable")).toBe("true");
  });

  it("lets a property setter win over the attribute of the same name", () => {
    const element = mount<ProbeElement>("ui-probe");
    const view = probePart(element);

    element.setAttribute("label", "from attribute");
    element.label = "from property";
    flush();

    expect(element.label).toBe("from property");
    expect(view.getAttribute("data-label")).toBe("from property");
  });

  it("applies a property set before connection on connect", () => {
    const element = create<ProbeElement>("ui-probe");
    element.label = "early";
    document.body.append(element);

    expect(probePart(element).getAttribute("data-label")).toBe("early");
    expect(element.api.label).toBe("early");
  });

  it("updates the rendered DOM when an attribute changes", () => {
    const element = mount<ProbeElement>("ui-probe");
    const view = probePart(element);
    expect(view.textContent).toBe("default label");

    element.setAttribute("label", "changed");
    flush();

    expect(view.getAttribute("data-label")).toBe("changed");
    expect(view.textContent).toBe("changed");
  });

  it("reaches the instance api through element.api", () => {
    const element = mount<ProbeElement>("ui-probe");
    const onPing = vi.fn();
    element.onPing = onPing;

    expect(element.api.label).toBe("default label");
    element.api.ping();
    expect(onPing).toHaveBeenCalledTimes(1);
    flush();
  });

  it("takes list and function props as properties, not attributes", () => {
    const element = mount<ProbeElement>("ui-probe");

    element.items = ["a", "b"];
    element.payload = { id: "p1" };
    flush();

    expect(probePart(element).getAttribute("data-items")).toBe("a|b");
    expect(probePart(element).getAttribute("data-payload")).toBe("p1");
  });

  it("disposes on disconnect: no further updates, listeners no longer active", () => {
    const element = mount<ButtonElement>("ui-button");
    const onPress = vi.fn();
    element.onPress = onPress;
    const inner = element.querySelector("button");
    if (!(inner instanceof HTMLButtonElement)) {
      throw new Error("button part is missing");
    }

    inner.click();
    expect(onPress).toHaveBeenCalledTimes(1);

    element.remove();
    element.disabled = true;
    flush();
    inner.click();

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(inner.getAttribute("data-disabled")).toBeNull();
    expect(() => element.instance).toThrow(/has no instance/u);
  });

  it("registers a customised built-in against that built-in's interface", () => {
    document.body.innerHTML = '<div is="ui-fancy-probe" label="extended"></div>';
    flush();

    const host = document.querySelector("div");
    expect(host).toBeInstanceOf(FancyProbe);
    const element = host as unknown as FancyProbeElement;
    expect(element.api.label).toBe("extended");
    expect(probePart(element).getAttribute("data-label")).toBe("extended");
  });

  it("places the component's element in a shadow root in shadow mode", () => {
    const element = mount<ShadowProbeElement>("ui-probe-shadow");
    const root = element.shadowRoot;

    expect(root).not.toBeNull();
    expect(root?.querySelector("[data-part=probe]")).not.toBeNull();
    expect(element.querySelector("[data-part=probe]")).toBeNull();
    expect(element.childNodes.length).toBe(0);
  });

  it("adopts light-DOM children when the definition declares no children prop", () => {
    const element = create<ProbeElement>("ui-probe");
    element.append("host text");
    document.body.append(element);

    expect(probePart(element).textContent).toContain("host text");
    expect(element.childNodes.length).toBe(1);

    element.remove();
    expect(element.textContent).toBe("host text");
  });

  it("adopts light-DOM children into the content slot on connect", () => {
    const element = create<ButtonElement>("ui-button");
    element.append("save");
    document.body.append(element);

    const slot = element.instance.slots?.content;
    expect(slot?.getAttribute("data-slot")).toBe("content");
    expect(slot?.textContent).toBe("save");
    // The slot is the component's own element, inside the button it rendered.
    expect(element.querySelector("button [data-slot=content]")).toBe(slot);
    // The host's nodes moved; the host itself holds only the component element.
    expect(element.childNodes).toHaveLength(1);
  });

  it("returns adopted nodes to the host on disconnect, markup intact", () => {
    const element = create<ButtonElement>("ui-button");
    const icon = document.createElement("span");
    icon.setAttribute("data-icon", "check");
    icon.textContent = "Save";
    element.append(icon);
    document.body.append(element);
    expect(element.querySelector("button [data-slot=content] [data-icon=check]")).toBe(icon);

    element.remove();

    // The instance element is gone, its node came back, and the element kept the
    // children it moved in rather than losing them with the disposed component.
    expect(element.querySelector("button")).toBeNull();
    expect(icon.parentElement).toBe(element);
    expect(element.querySelector("[data-icon=check]")?.textContent).toBe("Save");
  });

  it("leaves light-DOM children alone and warns once when the definition has no slot", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const first = create<ListingElement>("ui-listing");
    first.append("save");
    document.body.append(first);

    const second = create<ListingElement>("ui-listing");
    second.append("cancel");
    document.body.append(second);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain("light-DOM");
    expect(first.querySelector("[data-part=listing]")?.textContent).toBe("");
    expect(first.textContent).toContain("save");
  });

  it("keeps two elements of the same tag independent", () => {
    const first = mount<ProbeElement>("ui-probe");
    const second = mount<ProbeElement>("ui-probe");

    first.setAttribute("label", "first");
    second.setAttribute("label", "second");
    flush();

    expect(probePart(first).getAttribute("data-label")).toBe("first");
    expect(probePart(second).getAttribute("data-label")).toBe("second");

    first.setAttribute("label", "first again");
    flush();
    expect(probePart(second).getAttribute("data-label")).toBe("second");
  });

  it("creates a fresh instance when a disconnected element is connected again", () => {
    const element = mount<ProbeElement>("ui-probe");
    const first = element.instance;

    element.remove();
    document.body.append(element);

    expect(element.instance).not.toBe(first);
    expect(probePart(element).getAttribute("data-label")).toBe("default label");
  });
});
