// Structural parts: the elements the reference's stylesheets expect, added as
// real children that hold what they stand for.
//
// Every case here asserts three facts about a part, not just its attribute:
// the element is a child of the node the reference places it in, it carries the
// role (or aria-hidden) its content warrants, and it holds the content it is a
// part of. A part that merely matched a selector would pass a slot-name test and
// fail this one.

import { afterEach, describe, expect, it } from "vite-plus/test";
import { autocomplete } from "../src/components/autocomplete";
import { combobox } from "../src/components/combobox";
import { imageCropper } from "../src/components/image-cropper";
import { menu } from "../src/components/menu";
import type { MenuItem } from "../src/components/menu";
import { meter } from "../src/components/meter";
import { numberInput } from "../src/components/number-input";
import { otpInput } from "../src/components/otp-input";
import { pagination } from "../src/components/pagination";
import { progress } from "../src/components/progress";
import { scrollArea } from "../src/components/scroll-area";
import { select } from "../src/components/select";
import { tabs } from "../src/components/tabs";
import { timeline } from "../src/components/timeline";
import { toast } from "../src/components/toast";
import { tree } from "../src/components/tree";
import { flush } from "../src/signal";
import { layerRoot } from "../src/platform";

const settle = (): void => flush();

interface Mounted {
  readonly element: HTMLElement;
  dispose(): void;
}

const instances: Mounted[] = [];

function mount<T extends Mounted>(instance: T): T {
  instances.push(instance);
  if (instance.element.parentElement === null) {
    document.body.append(instance.element);
  }
  settle();
  return instance;
}

afterEach(() => {
  for (const instance of instances.splice(0)) {
    instance.dispose();
  }
  layerRoot().replaceChildren();
  document.body.innerHTML = "";
});

function one(root: ParentNode, slot: string): HTMLElement {
  const found = root.querySelector<HTMLElement>('[data-slot="' + slot + '"]');
  if (found === null) {
    throw new Error("no [data-slot=" + slot + "] in " + (root as Element).outerHTML);
  }
  return found;
}

function all(root: ParentNode, slot: string): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('[data-slot="' + slot + '"]')];
}

const menuItems: MenuItem[] = [
  { id: "undo", label: "Undo", shortcut: "Ctrl+Z" },
  { id: "redo", label: "Redo", icon: [{ tag: "svg", attrs: { "data-icon": "redo" } }] },
  {
    id: "format",
    label: "Format",
    kind: "group",
    children: [{ id: "bold", label: "Bold", kind: "checkbox", checked: true }],
  },
];

describe("menu parts", () => {
  it("wraps the host icon in the item-icon part and keeps its content", () => {
    const instance = mount(menu({ label: "Edit", defaultOpen: true, items: menuItems }));
    const item = instance.element.querySelector<HTMLElement>('[data-menu-key="redo"]');
    expect(item).not.toBeNull();
    const icon = one(item as Element, "menu-item-icon");
    // The wrapper is the icon part and holds the host's svg; it is not a
    // decorative marker around nothing.
    expect(icon.getAttribute("data-part")).toBe("icon");
    expect(icon.querySelector("[data-icon='redo']")).not.toBeNull();
    expect(icon.closest('[role="menuitem"]')).toBe(item);
  });

  it("renders a group's visible label while the group keeps its accessible name", () => {
    const instance = mount(menu({ label: "Edit", defaultOpen: true, items: menuItems }));
    const group = instance.element.querySelector<HTMLElement>('[role="group"]');
    expect(group).not.toBeNull();
    expect(group?.getAttribute("aria-label")).toBe("Format");
    const label = one(group as Element, "menu-group-label");
    expect(label.getAttribute("data-part")).toBe("label");
    expect(label.textContent).toBe("Format");
    // A visible repeat of the accessible name must not be announced twice.
    expect(label.getAttribute("aria-hidden")).toBe("true");
    expect(group?.firstElementChild).toBe(label);
  });
});

describe("select parts", () => {
  const options = [
    { value: "apple", label: "Apple" },
    { value: "banana", label: "Banana" },
    { value: "cherry", label: "Cherry", group: "Citrus" },
  ];

  it("wraps each option's text in the item-text part", () => {
    const instance = mount(select({ options, label: "Fruit", defaultOpen: true }));
    const texts = all(document, "select-item-text");
    expect(texts).toHaveLength(options.length);
    for (const [index, text] of texts.entries()) {
      expect(text.getAttribute("data-part")).toBe("label");
      expect(text.closest('[role="option"]')).not.toBeNull();
      expect(text.textContent).toBe(options[index]?.label);
    }
  });

  it("renders a group's visible label inside the group", () => {
    const instance = mount(select({ options, label: "Fruit", defaultOpen: true }));
    const group = document.querySelector<HTMLElement>('[data-slot="select-group"]');
    expect(group).not.toBeNull();
    const label = one(group as Element, "select-group-label");
    expect(label.textContent).toBe("Citrus");
    expect(label.getAttribute("aria-hidden")).toBe("true");
    expect(group?.getAttribute("aria-label")).toBe("Citrus");
  });
});

describe("combobox parts", () => {
  const options = [
    { value: "apple", label: "Apple" },
    { value: "pear", label: "Pear", group: "Top" },
  ];

  it("wraps option text and renders the group label", () => {
    mount(combobox({ options, label: "Fruit", defaultOpen: true }));
    const texts = all(document, "combobox-item-text");
    expect(texts).toHaveLength(options.length);
    expect(texts[0]?.textContent).toBe("Apple");
    expect(texts[0]?.getAttribute("data-part")).toBe("label");
    const group = document.querySelector<HTMLElement>('[data-slot="combobox-group"]');
    const label = one(group as Element, "combobox-group-label");
    expect(label.textContent).toBe("Top");
    expect(label.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("autocomplete parts", () => {
  it("wraps each suggestion's text in the item-text part", () => {
    const instance = mount(autocomplete({ options: ["alpha", "beta"], label: "Search" }));
    (instance.api as { open?: () => void }).open?.();
    settle();
    const texts = all(document, "autocomplete-item-text");
    expect(texts.map((text) => text.textContent)).toEqual(["alpha", "beta"]);
    expect(texts[0]?.closest('[role="option"]')).not.toBeNull();
    expect(texts[0]?.getAttribute("data-part")).toBe("label");
  });
});

describe("tree parts", () => {
  const items = [
    {
      id: "src",
      label: "src",
      expanded: true,
      children: [{ id: "index", label: "index.ts" }],
    },
  ];

  it("wraps each row's text in the label part", () => {
    const instance = mount(tree({ label: "Files", items }));
    const labels = all(instance.element, "tree-label");
    expect(labels).toHaveLength(2);
    expect(labels.map((label) => label.textContent)).toEqual(["src", "index.ts"]);
    for (const label of labels) {
      expect(label.getAttribute("data-part")).toBe("label");
      expect(label.closest('[role="treeitem"]')).not.toBeNull();
    }
  });

  it("renders a twisty only on a branch, carrying the expanded state", () => {
    const instance = mount(tree({ label: "Files", items }));
    const indicators = all(instance.element, "tree-indicator");
    // One branch, one twisty: the leaf does not claim an expansion it cannot do.
    expect(indicators).toHaveLength(1);
    const indicator = indicators[0] as HTMLElement;
    expect(indicator.getAttribute("data-part")).toBe("indicator");
    expect(indicator.getAttribute("aria-hidden")).toBe("true");
    expect(indicator.hasAttribute("data-expanded")).toBe(true);
    expect(indicator.closest('[role="treeitem"]')?.getAttribute("data-id")).toBe("src");
  });

  it("keeps the twisty state in step with collapse", () => {
    const instance = mount(tree({ label: "Files", items }));
    instance.api.toggle("src");
    settle();
    const indicator = all(instance.element, "tree-indicator")[0] as HTMLElement;
    expect(indicator.hasAttribute("data-expanded")).toBe(false);
  });
});

describe("pagination parts", () => {
  it("renders First and Last as real buttons that report the edge page", () => {
    const changes: number[] = [];
    const instance = mount(
      pagination({ pageCount: 10, defaultPage: 5, onChange: (page) => changes.push(page) }),
    );
    const first = one(instance.element, "pagination-first");
    const last = one(instance.element, "pagination-last");
    expect(first.tagName).toBe("BUTTON");
    expect(first.getAttribute("aria-label")).toBe("First page");
    expect(first.getAttribute("data-part")).toBe("first");
    expect(last.getAttribute("aria-label")).toBe("Last page");
    expect(last.getAttribute("data-part")).toBe("last");
    first.click();
    last.click();
    settle();
    expect(changes).toEqual([1, 10]);
  });

  it("disables the edge button that cannot move", () => {
    const firstPage = mount(pagination({ pageCount: 10, defaultPage: 1 }));
    expect(one(firstPage.element, "pagination-first").hasAttribute("disabled")).toBe(true);
    const lastPage = mount(pagination({ pageCount: 10, defaultPage: 10 }));
    expect(one(lastPage.element, "pagination-last").hasAttribute("disabled")).toBe(true);
  });
});

describe("number-input parts", () => {
  it("puts the field and its buttons in one group", () => {
    const instance = mount(numberInput({ label: "Count" }));
    const group = one(instance.element, "number-input-group");
    expect(group.getAttribute("data-part")).toBe("group");
    expect(group.querySelector("input[role='spinbutton']")).not.toBeNull();
    expect(group.querySelectorAll("button")).toHaveLength(2);
    expect(instance.element.firstElementChild).toBe(group);
  });

  it("submits the value through a hidden input when the host names the field", () => {
    const instance = mount(numberInput({ label: "Count", name: "quantity", defaultValue: 3 }));
    const hidden = instance.element.querySelector<HTMLInputElement>('input[type="hidden"]');
    expect(hidden).not.toBeNull();
    expect(hidden?.name).toBe("quantity");
    expect(hidden?.value).toBe("3");
    expect(hidden?.getAttribute("aria-hidden")).toBe("true");
  });

  it("renders no hidden input when the field is unnamed", () => {
    const instance = mount(numberInput({ label: "Count" }));
    expect(instance.element.querySelector('input[type="hidden"]')).toBeNull();
  });
});

describe("otp-input parts", () => {
  it("groups the cells and separates the groups without hiding a cell", () => {
    const instance = mount(otpInput({ label: "Code", length: 6, groupSize: 3 }));
    const groups = all(instance.element, "otp-input-group");
    const separators = all(instance.element, "otp-input-separator");
    expect(groups).toHaveLength(2);
    expect(separators).toHaveLength(1);
    expect(groups[0]?.querySelectorAll("input")).toHaveLength(3);
    expect(groups[1]?.querySelectorAll("input")).toHaveLength(3);
    expect(separators[0]?.getAttribute("aria-hidden")).toBe("true");
    // The cells stay one control in order: grouping is presentation, not a
    // second widget.
    expect(instance.element.querySelectorAll("input")).toHaveLength(6);
  });

  it("renders one unbroken row when no group size is given", () => {
    const instance = mount(otpInput({ label: "Code", length: 4 }));
    expect(all(instance.element, "otp-input-group")).toHaveLength(0);
    expect(all(instance.element, "otp-input-separator")).toHaveLength(0);
    expect(instance.element.querySelectorAll("input")).toHaveLength(4);
  });
});

describe("progress and meter labels", () => {
  it("renders the visible label only when asked, without renaming the bar", () => {
    const plain = mount(progress({ value: 50 }));
    expect(all(plain.element, "progress-label")).toHaveLength(0);

    const labelled = mount(progress({ value: 50, label: "Upload", showLabel: true }));
    const label = one(labelled.element, "progress-label");
    expect(label.textContent).toBe("Upload");
    expect(label.getAttribute("data-part")).toBe("label");
    // The bar is already named by aria-label; the painted copy is decorative.
    expect(label.getAttribute("aria-hidden")).toBe("true");
    expect(labelled.element.getAttribute("aria-label")).toBe("Upload");
  });

  it("gives the meter the same label part", () => {
    const instance = mount(meter({ value: 30, label: "Battery", showLabel: true }));
    const label = one(instance.element, "meter-label");
    expect(label.textContent).toBe("Battery");
    expect(label.getAttribute("aria-hidden")).toBe("true");
    expect(instance.element.getAttribute("aria-label")).toBe("Battery");
  });
});

describe("timeline parts", () => {
  it("renders the marker and the rail as decorative parts of the item", () => {
    const instance = mount(
      timeline({
        items: [
          { id: "a", title: "Ordered", status: "complete" },
          { id: "b", title: "Shipped", status: "active" },
        ],
      }),
    );
    const markers = all(instance.element, "timeline-marker");
    const connectors = all(instance.element, "timeline-connector");
    expect(markers).toHaveLength(2);
    expect(connectors).toHaveLength(2);
    for (const marker of markers) {
      expect(marker.getAttribute("data-part")).toBe("icon");
      expect(marker.getAttribute("aria-hidden")).toBe("true");
      expect(marker.closest('[role="listitem"], li')).not.toBeNull();
    }
    for (const connector of connectors) {
      expect(connector.getAttribute("data-part")).toBe("connector");
      expect(connector.getAttribute("aria-hidden")).toBe("true");
    }
    // The last item is marked so a stylesheet can drop its dangling rail.
    expect(connectors[1]?.closest("li")?.hasAttribute("data-last")).toBe(true);
  });
});

describe("image-cropper parts", () => {
  it("puts the rule-of-thirds grid inside the crop selection", () => {
    const instance = mount(imageCropper({ src: "/photo.png" }));
    const grid = one(instance.element, "image-cropper-grid");
    expect(grid.getAttribute("data-part")).toBe("grid");
    expect(grid.getAttribute("aria-hidden")).toBe("true");
    const selection = one(instance.element, "image-cropper-selection");
    expect(selection.contains(grid)).toBe(true);
    // The grid is the crop area's overlay, not a second control.
    expect(grid.hasAttribute("role")).toBe(false);
  });
});

describe("tabs parts", () => {
  it("renders the indicator only when the host opts in", () => {
    const plain = mount(
      tabs({ items: [{ value: "one", label: "One" }], defaultValue: "one" }),
    );
    expect(all(plain.element, "tabs-indicator")).toHaveLength(0);

    const withIndicator = mount(
      tabs({
        items: [
          { value: "one", label: "One" },
          { value: "two", label: "Two" },
        ],
        defaultValue: "two",
        indicator: true,
      }),
    );
    const indicator = one(withIndicator.element, "tabs-indicator");
    expect(indicator.getAttribute("data-part")).toBe("indicator");
    expect(indicator.getAttribute("aria-hidden")).toBe("true");
    // It is placed against the tablist, which must be its containing block.
    const list = one(withIndicator.element, "tabs-list");
    expect(list.style.position).toBe("relative");
    expect(indicator.parentElement).toBe(list);
  });

  it("wraps a tab's icon in the tab-icon part", () => {
    const instance = mount(
      tabs({
        items: [
          {
            value: "one",
            label: "One",
            icon: [{ tag: "svg", attrs: { "data-icon": "star" } }],
          },
        ],
        defaultValue: "one",
      }),
    );
    const icon = one(instance.element, "tabs-tab-icon");
    expect(icon.getAttribute("data-part")).toBe("icon");
    expect(icon.getAttribute("aria-hidden")).toBe("true");
    expect(icon.querySelector("[data-icon='star']")).not.toBeNull();
    expect(icon.closest('[role="tab"]')).not.toBeNull();
  });
});

describe("scroll-area parts", () => {
  it("wraps the content the host supplies in the content part", () => {
    const instance = mount(scrollArea({ label: "Log", children: ["Line"] }));
    const content = one(instance.element, "scroll-area-content");
    expect(content.getAttribute("data-part")).toBe("content");
    expect(content.textContent).toBe("Line");
    const viewport = one(instance.element, "scroll-area-viewport");
    expect(viewport.contains(content)).toBe(true);
  });

  it("renders the corner where both bars meet only on a two-axis area", () => {
    const vertical = mount(scrollArea({ label: "Log", children: ["Line"] }));
    expect(all(vertical.element, "scroll-area-corner")).toHaveLength(0);

    const both = mount(
      scrollArea({ label: "Log", orientation: "both", children: ["Line"] }),
    );
    const corner = one(both.element, "scroll-area-corner");
    expect(corner.getAttribute("data-part")).toBe("corner");
    expect(corner.getAttribute("aria-hidden")).toBe("true");
    expect(corner.parentElement).toBe(both.element);
    expect(typeof both.api.scrollToEnd).toBe("function");
  });
});

describe("toast front semantics", () => {
  it("marks the stack's first message as the front one, and the region as expanded", () => {
    const instance = mount(
      toast({
        messages: [
          { id: "old", title: "Older" },
          { id: "new", title: "Newer" },
        ],
      }),
    );
    const toasts = instance.element.querySelectorAll<HTMLElement>('[data-slot="toast"]');
    expect(toasts).toHaveLength(2);
    expect(toasts[0]?.hasAttribute("data-front")).toBe(true);
    expect(toasts[1]?.hasAttribute("data-front")).toBe(false);
    expect(toasts[0]?.hasAttribute("data-expanded")).toBe(false);
    instance.element.dispatchEvent(new PointerEvent("pointerenter", { bubbles: false }));
    settle();
    for (const item of instance.element.querySelectorAll('[data-slot="toast"]')) {
      expect(item.hasAttribute("data-expanded")).toBe(true);
    }
    expect(instance.element.hasAttribute("data-expanded")).toBe(true);
  });
});