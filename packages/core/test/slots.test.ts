// The content-slot contract: a component renders an element for host content and
// records it on `instance.slots`, and core never learns what a host's node is.
//
// These tests pin the core half: the slot exists, it is the element the host will
// fill, it keeps its identity across patches (an adapter's portal target must not
// churn), and the description children channel keeps working after it. What an
// adapter puts in the slot is its own test's business.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { button } from "../src/components/button";
import { dialog } from "../src/components/dialog";
import { popover } from "../src/components/popover";
import { tooltip } from "../src/components/tooltip";
import { defineComponent, prop } from "../src/component";
import type { Slots } from "../src/component";
import { layerRoot, setInertOuter, setLayerRoot } from "../src/platform";
import { flush } from "../src/signal";

type Instance = { dispose(): void };

const instances: Instance[] = [];

function track<T extends Instance>(instance: T): T {
  instances.push(instance);
  return instance;
}

afterEach(() => {
  for (const instance of instances.splice(0)) {
    instance.dispose();
  }
  layerRoot().replaceChildren();
  setInertOuter(false);
  setLayerRoot(undefined);
  document.body.innerHTML = "";
  document.documentElement.style.overflow = "";
  document.body.style.paddingRight = "";
});

function slotOf(instance: { readonly slots: Slots | undefined }): HTMLElement {
  const slot = instance.slots?.["content"];
  if (!(slot instanceof HTMLElement)) {
    throw new Error("the component did not expose a content slot");
  }
  return slot;
}

// A definition with no slot at all: the contract must stay optional, so the
// instance answers `undefined` and no element claims the data-slot hook.
const plain = defineComponent({
  name: "plain",
  props: { label: prop.text("plain") },
  setup({ props }) {
    return {
      view() {
        return { tag: "div", attrs: { "data-plain": "" }, children: [props().label] };
      },
    };
  },
});

describe("content slots: the contract", () => {
  it("renders [data-slot=content] and exposes it on instance.slots", () => {
    const instance = track(button({ label: "Save" }));
    document.body.append(instance.element);

    const slot = instance.element.querySelector("[data-slot=content]");
    expect(slot).toBeInstanceOf(HTMLElement);
    expect(instance.slots?.content).toBe(slot);
    // The slot is the element the host fills, and the component renders nothing
    // inside it of its own.
    expect(slot?.childNodes.length).toBe(0);
  });

  it("reports no slots at all for a component that does not offer one", () => {
    const instance = track(plain());
    document.body.append(instance.element);

    expect(instance.slots).toBeUndefined();
    expect(instance.element.querySelector("[data-slot]")).toBeNull();
  });

  it("keeps the slot's element across patches, so an adapter's target is stable", () => {
    const instance = track(button({ label: "Save" }));
    document.body.append(instance.element);
    const slot = slotOf(instance);

    instance.update({ label: "Save", disabled: true });
    flush();

    expect(instance.element.querySelector("[data-slot=content]")).toBe(slot);
    expect(instance.slots?.content).toBe(slot);
    expect(instance.element.hasAttribute("disabled")).toBe(true);
  });

  it("renders the slot first, then the description children", () => {
    const instance = track(
      button({
        label: "ignored",
        children: [{ tag: "b", attrs: { "data-part": "label" }, children: ["Save"] }],
      }),
    );
    document.body.append(instance.element);
    const slot = slotOf(instance);

    expect(instance.element.childNodes[0]).toBe(slot);
    expect((instance.element.childNodes[1] as Element).getAttribute("data-part")).toBe("label");
    expect(instance.element.textContent).toBe("Save");
  });

  it("keeps host nodes a host placed in the slot, and owns none of their behaviour", () => {
    const onPress = vi.fn();
    const instance = track(button({ label: "Save", onPress }));
    document.body.append(instance.element);
    const slot = slotOf(instance);

    const hostNode = document.createElement("em");
    hostNode.textContent = "host";
    slot.append(hostNode);

    instance.update({ label: "Save", onPress });
    flush();
    // The component re-rendered but did not touch what the host moved in.
    expect(slotOf(instance)).toBe(slot);
    expect(slot.firstChild).toBe(hostNode);

    instance.element.click();
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("content slots: overlays", () => {
  it("puts a dialog's slot inside its panel", () => {
    const instance = track(dialog({ defaultOpen: true }));
    flush();

    const slot = slotOf(instance);
    expect(slot.getAttribute("data-slot")).toBe("content");
    expect(instance.element.contains(slot)).toBe(true);
    // The host can find it the way it found the panel: in the document.
    expect(document.querySelector("[data-slot=content]")).toBe(slot);
  });

  it("keeps a dialog's slot element across open and close", () => {
    const instance = track(dialog());
    flush();
    const slot = slotOf(instance);

    instance.api.open();
    flush();
    expect(instance.slots?.content).toBe(slot);
    expect(slot.isConnected).toBe(true);

    instance.api.close();
    flush();
    expect(instance.slots?.content).toBe(slot);
    expect(instance.element.contains(slot)).toBe(true);
  });

  it("renders a dialog's description children after the slot", () => {
    const instance = track(
      dialog({
        defaultOpen: true,
        description: "Supporting text",
        children: [{ tag: "p", attrs: { "data-part": "body" }, children: ["Body copy"] }],
      }),
    );
    flush();
    const slot = slotOf(instance);

    expect(instance.element.childNodes[0]).toBe(slot);
    const parts = [...instance.element.querySelectorAll("[data-part=body]")];
    expect(parts).toHaveLength(1);
    expect(instance.element.textContent).toContain("Supporting text");
    expect(instance.element.textContent).toContain("Body copy");
  });

  it("keeps a popover's slot while it is closed, and the content appears after it", () => {
    const instance = track(
      popover({ children: [{ tag: "span", attrs: { "data-part": "body" }, children: ["Panel"] }] }),
    );
    flush();
    const slot = slotOf(instance);
    // Closed: the slot is still rendered (the panel is hidden, not unmounted).
    expect(instance.element.hasAttribute("hidden")).toBe(true);
    expect(instance.element.childNodes[0]).toBe(slot);

    instance.api.open();
    flush();
    expect(instance.slots?.content).toBe(slot);
    expect(slot.nextSibling).toBe(instance.element.querySelector("[data-part=body]"));
  });

  it("renders a tooltip's slot and keeps the label after it", () => {
    const instance = track(tooltip({ label: "Copy to clipboard" }));
    flush();
    const slot = slotOf(instance);

    expect(instance.element.childNodes[0]).toBe(slot);
    expect(instance.element.textContent).toBe("Copy to clipboard");
  });

  it("accepts description children on a tooltip, as the text-only label did", () => {
    const instance = track(tooltip({ children: [{ tag: "b", children: ["Bold help"] }] }));
    flush();
    const slot = slotOf(instance);

    expect(instance.element.childNodes[0]).toBe(slot);
    expect(instance.element.querySelector("b")?.textContent).toBe("Bold help");
  });
});
