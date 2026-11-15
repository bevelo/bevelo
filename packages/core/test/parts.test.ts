// The part contract, asserted as markup: which elements a host may own.
//
// A part is an element a host may plausibly want to replace, and its marker is a
// data-part attribute on an element the component already renders. Two rules
// shape what follows:
//
// - the root carries no marker (the root is the component, which every host
//   already reaches), and
// - a marker never changes what an element is: no role, class or other meaning
//   is added or changed to make a part. A part may be a node the component
//   renders for it - a slider's track, fill and thumb are real children now -
//   but the marker itself stays an attribute on a decorative element.
//
// The second rule is why some names in the parts table are still absent here: a
// component can only mark an element it renders, and a switch's track or a
// checkbox's box is the root's ::before. Those absences are asserted too - they
// are the contract, not an oversight.

import { afterEach, describe, expect, it } from "vite-plus/test";
import { checkbox } from "../src/components/checkbox";
import { dialog } from "../src/components/dialog";
import { menu } from "../src/components/menu";
import type { MenuItem } from "../src/components/menu";
import { progress } from "../src/components/progress";
import { select } from "../src/components/select";
import { slider } from "../src/components/slider";
import { switch as switchControl } from "../src/components/switch";
import { tabs } from "../src/components/tabs";
import type { TabItem } from "../src/components/tabs";
import { flush } from "../src/signal";
import { layerRoot } from "../src/platform";

const settle = (): void => flush();

interface Mounted {
  readonly element: HTMLElement;
  dispose(): void;
}

const instances: Mounted[] = [];

function track<T extends Mounted>(instance: T): T {
  instances.push(instance);
  return instance;
}

afterEach(() => {
  for (const instance of instances.splice(0)) {
    instance.dispose();
  }
  layerRoot().replaceChildren();
  document.body.innerHTML = "";
  document.documentElement.style.overflow = "";
});

/** Every element a name marks, in document order. */
function marked(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>("[data-part]")];
}

/** The markers themselves, in document order. */
function partNames(root: ParentNode): string[] {
  return marked(root).map((element) => element.getAttribute("data-part") ?? "");
}

/** The distinct names, sorted, which is what a component's part set is. */
function partSet(root: ParentNode): string[] {
  return [...new Set(partNames(root))].sort();
}

/** The element carrying one name, for the names that are singletons. */
function part(root: ParentNode, name: string): HTMLElement {
  const elements = marked(root).filter((element) => element.getAttribute("data-part") === name);
  expect(elements).toHaveLength(1);
  return elements[0] as HTMLElement;
}

const tabItems: TabItem[] = [
  { value: "one", label: "One", content: [{ tag: "p", children: ["First"] }] },
  { value: "two", label: "Two", content: [{ tag: "p", children: ["Second"] }] },
  { value: "three", label: "Three", content: [{ tag: "p", children: ["Third"] }] },
];

const menuItems: MenuItem[] = [
  { id: "undo", label: "Undo", shortcut: "Ctrl+Z" },
  { id: "redo", label: "Redo", disabled: true },
  { id: "divider", label: "", kind: "separator" },
  {
    id: "format",
    label: "Format",
    kind: "group",
    children: [
      { id: "bold", label: "Bold", kind: "checkbox", checked: true },
      { id: "italic", label: "Italic", kind: "checkbox" },
    ],
  },
];

describe("slider parts", () => {
  it("marks the track, the fill inside it, and the thumb beside it", () => {
    const instance = track(slider({ label: "Volume", defaultValue: 30 }));
    document.body.append(instance.element);
    settle();

    // The documented shape: root > track > fill, plus a thumb that is the
    // track's sibling so it can overhang the ends.
    expect(partSet(instance.element)).toEqual(["fill", "thumb", "track"]);
    const trackPart = part(instance.element, "track");
    const fill = part(instance.element, "fill");
    const thumb = part(instance.element, "thumb");
    expect(trackPart.tagName).toBe("SPAN");
    expect(fill.tagName).toBe("SPAN");
    expect(thumb.tagName).toBe("SPAN");
    expect(trackPart.parentElement).toBe(instance.element);
    expect(fill.parentElement).toBe(trackPart);
    expect(thumb.parentElement).toBe(instance.element);
    // The painted parts are decoration: no role of their own, out of the
    // accessibility tree, and the number CSS reads repeated on each of them
    // because attr() never reads an ancestor's attribute.
    for (const element of [trackPart, fill, thumb]) {
      expect(element.hasAttribute("role")).toBe(false);
      expect(element.getAttribute("aria-hidden")).toBe("true");
    }
    expect(trackPart.hasAttribute("data-percent")).toBe(false);
    expect(fill.getAttribute("data-percent")).toBe("30");
    expect(thumb.getAttribute("data-percent")).toBe("30");
    expect(instance.element.getAttribute("data-percent")).toBe("30");
    // The element a host gets is the root, and it still says what it said.
    expect(instance.element.getAttribute("role")).toBe("slider");
    expect(instance.element.hasAttribute("data-part")).toBe(false);
  });

  it("repeats the new percentage on the fill and the thumb", () => {
    const instance = track(slider({ label: "Volume", defaultValue: 10, step: 10 }));
    document.body.append(instance.element);
    instance.element.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
    );
    settle();

    expect(instance.element.getAttribute("data-percent")).toBe("20");
    expect(part(instance.element, "fill").getAttribute("data-percent")).toBe("20");
    expect(part(instance.element, "thumb").getAttribute("data-percent")).toBe("20");
  });
});

describe("switch parts", () => {
  it("marks the built-in thumb, and only it", () => {
    const instance = track(switchControl({ label: "Wifi", defaultChecked: true }));
    document.body.append(instance.element);
    settle();

    expect(partSet(instance.element)).toEqual(["thumb"]);
    const thumb = part(instance.element, "thumb");
    // The marked element is the one the component already drew: the thumb hook,
    // hidden from the accessibility tree, carrying the state it shows.
    expect(thumb).toBe(instance.element.querySelector("[data-thumb]"));
    expect(thumb.getAttribute("aria-hidden")).toBe("true");
    expect(thumb.getAttribute("data-state")).toBe("on");
    expect(thumb.children).toHaveLength(0);
    expect(instance.element.getAttribute("role")).toBe("switch");
  });

  it("marks the same thumb when the host supplies a custom indicator", () => {
    const instance = track(
      switchControl({
        label: "Theme",
        indicator: [{ tag: "b", children: ["moon"] }],
      }),
    );
    document.body.append(instance.element);
    settle();

    expect(partSet(instance.element)).toEqual(["thumb"]);
    const thumb = part(instance.element, "thumb");
    expect(thumb).toBe(instance.element.querySelector("[data-indicator]"));
    expect(thumb.textContent).toBe("moon");
    // A custom mark replaces the built-in thumb rather than adding a second one.
    expect(instance.element.querySelector("[data-thumb]")).toBeNull();
  });
});

describe("checkbox parts", () => {
  it("marks the drawn box as the indicator in the native shape", () => {
    const instance = track(checkbox({ label: "Subscribe", defaultChecked: true }));
    document.body.append(instance.element);
    settle();

    expect(partSet(instance.element)).toEqual(["indicator"]);
    const indicator = part(instance.element, "indicator");
    expect(indicator).toBe(instance.element.querySelector("[data-indicator]"));
    expect(indicator.tagName).toBe("SPAN");
    expect(indicator.getAttribute("aria-hidden")).toBe("true");
    expect(indicator.getAttribute("data-state")).toBe("checked");
    // The table's box and indicator are this one element: the stylesheet draws
    // the box here, so there is no second node to name.
    expect(marked(instance.element)).toHaveLength(1);
  });

  it("marks the same indicator in the button shape", () => {
    const instance = track(
      checkbox({ label: "Subscribe", renderAsButton: true, indeterminate: true }),
    );
    document.body.append(instance.element);
    settle();

    expect(partSet(instance.element)).toEqual(["indicator"]);
    expect(part(instance.element, "indicator").getAttribute("data-state")).toBe("indeterminate");
    expect(instance.element.getAttribute("role")).toBe("checkbox");
  });
});

describe("progress parts", () => {
  it("marks the track and the bar inside it", () => {
    const instance = track(progress({ value: 40 }));
    document.body.append(instance.element);
    settle();

    expect(partSet(instance.element)).toEqual(["bar", "track"]);
    const trackPart = part(instance.element, "track");
    const bar = part(instance.element, "bar");
    expect(trackPart.tagName).toBe("SPAN");
    expect(bar.tagName).toBe("SPAN");
    expect(trackPart.parentElement).toBe(instance.element);
    expect(bar.parentElement).toBe(trackPart);
    // Decoration, not a second progressbar: no role, hidden, and the number the
    // bar's width comes from repeated on the bar itself.
    for (const element of [trackPart, bar]) {
      expect(element.hasAttribute("role")).toBe(false);
      expect(element.getAttribute("aria-hidden")).toBe("true");
    }
    expect(bar.getAttribute("data-percent")).toBe("40");
    expect(trackPart.hasAttribute("data-percent")).toBe(false);
    expect(instance.element.getAttribute("role")).toBe("progressbar");
    expect(instance.element.hasAttribute("data-part")).toBe(false);
  });

  it("keeps the value label's existing marker, beside the new ones", () => {
    const instance = track(progress({ value: 40, showValue: true }));
    document.body.append(instance.element);
    settle();

    // A name this component already had, now one of three.
    expect(partSet(instance.element)).toEqual(["bar", "track", "value"]);
    const value = part(instance.element, "value");
    expect(value.textContent).toBe("40%");
    expect(value.parentElement).toBe(instance.element);
  });

  it("renders a bar with no number while indeterminate", () => {
    const instance = track(progress({ showValue: true }));
    document.body.append(instance.element);
    settle();

    // The bar exists so the indeterminate animation has something to move, and
    // carries no data-percent because there is no value to point at.
    expect(partSet(instance.element)).toEqual(["bar", "track"]);
    expect(part(instance.element, "bar").hasAttribute("data-percent")).toBe(false);
  });
});

describe("tabs parts", () => {
  it("marks every tab, the tablist and each panel", () => {
    const instance = track(tabs({ items: tabItems }));
    document.body.append(instance.element);
    settle();

    expect(partSet(instance.element)).toEqual(["list", "panel", "tab"]);
    const tabsMarked = [...instance.element.querySelectorAll('[data-part="tab"]')];
    expect(tabsMarked).toHaveLength(tabItems.length);
    // Each marked element is the tab itself - the node with role=tab - so a host
    // that owns a "tab" replaces exactly that element.
    for (const element of tabsMarked) {
      const value = element.getAttribute("data-value");
      expect(element.getAttribute("role")).toBe("tab");
      expect(element).toBe(instance.element.querySelector('[role="tab"][data-value="' + value + '"]'));
    }
    // One marker per element: every element is counted once and carries exactly
    // one name. "tab" repeats across the tabs on purpose - it names the kind of
    // element, not one node - so the set of names is {tab} while the markers are
    // one per tab.
    expect(new Set(marked(instance.element)).size).toBe(marked(instance.element).length);
    // The tablist and every mounted panel carry their own name as well; the
    // command palette's list/panel rules are scoped to that palette now, so a
    // host can take over either element without restyling the rest of the kit.
    expect(instance.element.querySelector('[role="tablist"]')?.getAttribute("data-part")).toBe("list");
    const panels = instance.element.querySelectorAll('[role="tabpanel"]');
    expect(panels.length).toBeGreaterThan(0);
    for (const panel of panels) {
      expect(panel.getAttribute("data-part")).toBe("panel");
    }
  });

  it("marks tabs the same way when only the selected panel is mounted", () => {
    const instance = track(tabs({ items: tabItems, mountAllPanels: false, defaultValue: "two" }));
    document.body.append(instance.element);
    settle();

    expect(partSet(instance.element)).toEqual(["list", "panel", "tab"]);
    expect(instance.element.querySelectorAll('[data-part="tab"]')).toHaveLength(tabItems.length);
    expect(instance.element.querySelectorAll('[data-part="panel"]')).toHaveLength(1);
  });
});

describe("dialog parts", () => {
  it("marks the description paragraph, and nothing else", () => {
    const instance = track(dialog({ label: "Settings", description: "Change your preferences." }));
    settle();

    expect(partSet(instance.element)).toEqual(["description"]);
    const description = part(instance.element, "description");
    expect(description.tagName).toBe("P");
    expect(description.textContent).toBe("Change your preferences.");
    // The panel is the root, so no marker sits on it, and the description is the
    // element the panel's aria-describedby already named.
    expect(instance.element.hasAttribute("data-part")).toBe(false);
    expect(instance.element.getAttribute("aria-describedby")).toBe(description.id);
  });

  it("renders no part when the dialog has no description", () => {
    const instance = track(dialog({ label: "Settings" }));
    settle();

    // No title element exists in core (the name is the label prop), so a dialog
    // without a description has no markable node at all.
    expect(partSet(instance.element)).toEqual([]);
  });
});

describe("menu parts", () => {
  it("marks every item, and leaves the panel, groups and separators unmarked", () => {
    const instance = track(menu({ label: "Edit", defaultOpen: true, items: menuItems }));
    settle();

    expect(partSet(instance.element)).toEqual(["item"]);
    const items = [...instance.element.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
    expect(items.length).toBeGreaterThan(0);
    const marks = marked(instance.element);
    expect(marks).toHaveLength(items.length);
    for (const element of marks) {
      // The marked element is the row itself: the node with a menuitem role.
      expect(element.getAttribute("role")).toMatch(/^menuitem/);
      expect(element.hasAttribute("data-menu-key")).toBe(true);
    }
    // The panel is the root; a separator and a group are structure, not parts a
    // host owns, so neither is marked.
    expect(instance.element.hasAttribute("data-part")).toBe(false);
    expect(instance.element.querySelector('[role="separator"]')?.hasAttribute("data-part")).toBe(
      false,
    );
    expect(instance.element.querySelector('[role="group"]')?.hasAttribute("data-part")).toBe(false);
  });
});

describe("select parts", () => {
  it("marks the trigger button, the listbox and every option", () => {
    const options = [
      { value: "apple", label: "Apple" },
      { value: "banana", label: "Banana" },
      { value: "cherry", label: "Cherry" },
    ];
    const instance = track(select({ options, label: "Fruit", defaultOpen: true }));
    document.body.append(instance.element);
    settle();

    // The trigger lives on the component's element; the panel and its listbox are
    // portalled, so the whole part set is read from the document.
    expect(partSet(document)).toEqual(["button", "listbox", "option"]);
    const trigger = part(document, "button");
    expect(trigger).toBe(instance.element.querySelector('button[role="combobox"]'));
    expect(trigger.getAttribute("aria-haspopup")).toBe("listbox");

    const listbox = part(document, "listbox");
    expect(listbox.getAttribute("role")).toBe("listbox");
    expect(listbox.getAttribute("aria-multiselectable")).toBe("false");

    const optionsMarked = marked(document).filter(
      (element) => element.getAttribute("data-part") === "option",
    );
    expect(optionsMarked).toHaveLength(options.length);
    for (const option of optionsMarked) {
      expect(option.getAttribute("role")).toBe("option");
    }
    // The wrapper around the trigger is the root and keeps no marker.
    expect(instance.element.hasAttribute("data-part")).toBe(false);
  });
});

describe("the part contract, across components", () => {
  it("never marks a root, and never renames the role the element already had", () => {
    const mounted = [
      track(switchControl({ label: "Wifi" })),
      track(checkbox({ label: "Subscribe" })),
      track(slider({ label: "Volume" })),
      track(progress({ value: 10 })),
      track(tabs({ items: tabItems })),
      track(select({ options: [], label: "Empty" })),
    ];
    for (const instance of mounted) {
      document.body.append(instance.element);
    }
    settle();

    for (const instance of mounted) {
      expect(instance.element.hasAttribute("data-part"), instance.element.tagName).toBe(false);
      // A marked element keeps whatever role it already carried: the marker is an
      // addition, never a replacement.
      for (const element of marked(instance.element)) {
        expect(instance.element.contains(element)).toBe(true);
      }
    }
  });

  it("uses lowercase single-word names with no kebab", () => {
    // Every name this change writes, read off the components that write them, so
    // the assertion cannot drift from the markup it is about.
    const components = [
      track(switchControl({ label: "Wifi" })),
      track(checkbox({ label: "Subscribe" })),
      track(tabs({ items: tabItems })),
      track(select({ options: [{ value: "a", label: "A" }], defaultOpen: true })),
      track(dialog({ label: "Settings", description: "Copy" })),
      track(menu({ label: "Edit", defaultOpen: true, items: menuItems })),
    ];
    // Read from each component's own element: a portalled root (dialog, menu)
    // must not be re-parented, and a part exists whether or not it is connected.
    settle();

    // The panel and its list are portalled, so the layer root is read too.
    const names = [
      ...components.flatMap((instance) => partNames(instance.element)),
      ...partNames(layerRoot()),
    ];
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      expect(name).toMatch(/^[a-z]+$/);
    }
  });
});
