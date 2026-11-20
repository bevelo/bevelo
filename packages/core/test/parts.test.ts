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
//
// The overlay panels are the same limit in its sharpest form: a dialog, popover,
// tooltip, hover-card, drawer and menu *are* their panel. The portalled element
// the host receives is the panel itself, so "panel" cannot be a part of them
// without putting a marker on a root - and a dialog panel marked "panel" would
// also pick up base.css's command-palette [role="dialog"][data-part="panel"]
// layout rules. A title or a close control only a host's own content renders is
// not invented either. What those components can do is be *reached*: the panel
// is the root part, and the platform keeps the same element in its layer stack.
// Both facts are asserted below, because that reachability is what lets a
// portalled part be found at all.

import { afterEach, describe, expect, it } from "vite-plus/test";
import { alertDialog } from "../src/components/alert-dialog";
import { checkbox } from "../src/components/checkbox";
import { dialog } from "../src/components/dialog";
import { drawer } from "../src/components/drawer";
import { hoverCard } from "../src/components/hover-card";
import { menu } from "../src/components/menu";
import type { MenuItem } from "../src/components/menu";
import { popover } from "../src/components/popover";
import { progress } from "../src/components/progress";
import { select } from "../src/components/select";
import { slider } from "../src/components/slider";
import { switch as switchControl } from "../src/components/switch";
import { tabs } from "../src/components/tabs";
import type { TabItem } from "../src/components/tabs";
import { toast } from "../src/components/toast";
import type { ToastMessage } from "../src/components/toast";
import { tooltip } from "../src/components/tooltip";
import { flush } from "../src/signal";
import { layerRoot, layers, PRESENCE_TIMEOUT } from "../src/platform";

const settle = (): void => flush();

/** Waits for a dismissed toast's deferred removal: the node stays in the
 * document while its exit runs, and jsdom's documented fallback for "is it
 * done" is a timer rather than `getAnimations`. */
async function settleExit(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, PRESENCE_TIMEOUT + 20));
  flush();
}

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
  it("marks the track and the built-in thumb inside it", () => {
    const instance = track(switchControl({ label: "Wifi", defaultChecked: true }));
    document.body.append(instance.element);
    settle();

    // The control is a real element (the track) now that the label is outside
    // it, so the track is nameable; the root label still carries no marker.
    expect(partSet(instance.element)).toEqual(["switch", "thumb"]);
    const trackPart = part(instance.element, "switch");
    expect(trackPart.getAttribute("role")).toBe("switch");
    expect(trackPart.parentElement).toBe(instance.element);
    expect(instance.element.tagName).toBe("LABEL");
    expect(instance.element.hasAttribute("data-part")).toBe(false);
    const thumb = part(instance.element, "thumb");
    // The marked element is the one the component already drew: the thumb hook,
    // hidden from the accessibility tree, carrying the state it shows.
    expect(thumb).toBe(instance.element.querySelector("[data-thumb]"));
    expect(thumb.getAttribute("aria-hidden")).toBe("true");
    expect(thumb.getAttribute("data-state")).toBe("on");
    expect(thumb.children).toHaveLength(0);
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

    expect(partSet(instance.element)).toEqual(["switch", "thumb"]);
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
    // The label is outside the control now, so the button box is the inner one.
    const box = instance.element.querySelector('[data-slot="checkbox"]');
    expect(box?.tagName).toBe("BUTTON");
    expect(box?.getAttribute("role")).toBe("checkbox");
    expect(instance.element.tagName).toBe("LABEL");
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

  it("names no panel, title or close, and reaches the layer as the root", () => {
    const instance = track(
      dialog({ label: "Settings", description: "Change your preferences.", defaultOpen: true }),
    );
    settle();

    // Three of the four names the table asks for have no element to sit on. The
    // panel is the root, so a marker there would be a root marker (and would hand
    // the panel the command palette's [role="dialog"][data-part="panel"] layout
    // rules); the title is the label prop written as aria-label; the close
    // control is the host's own content. None of the three is invented.
    expect(partSet(instance.element)).toEqual(["description"]);
    expect(instance.element.querySelector('[data-part="panel"]')).toBeNull();
    // A plain dialog renders no heading (the label stays the accessible name);
    // the drawer and alert-dialog shapes opt into one, and their tests pin it.
    expect(instance.element.querySelector('[data-part="title"]')).toBeNull();
    expect(instance.element.querySelector('[data-part="close"]')).toBeNull();
    expect(instance.element.getAttribute("aria-label")).toBe("Settings");

    // What cannot be named can still be reached: the panel is the root element
    // and the platform's layer element, which is where a portalled part is read
    // from when it is not under the instance element.
    expect(instance.element.getAttribute("role")).toBe("dialog");
    expect(layerRoot().contains(instance.element)).toBe(true);
    expect(layers()).toContain(instance.element);
  });
});

describe("menu parts", () => {
  it("marks every item, and leaves the panel, groups and separators unmarked", () => {
    const instance = track(menu({ label: "Edit", defaultOpen: true, items: menuItems }));
    settle();

    expect(partSet(instance.element)).toEqual(["indicator", "item", "label"]);
    const items = [...instance.element.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
    expect(items.length).toBeGreaterThan(0);
    const marks = marked(instance.element).filter(
      (element) => element.getAttribute("data-part") === "item",
    );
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

  it("gives a submenu panel no part name, only its data-menu-panel hook", () => {
    const submenuItems: MenuItem[] = [
      { id: "undo", label: "Undo" },
      {
        id: "view",
        label: "View",
        kind: "submenu",
        children: [{ id: "zoom-in", label: "Zoom in" }],
      },
    ];
    const instance = track(menu({ label: "Edit", defaultOpen: true, items: submenuItems }));
    settle();
    const trigger = instance.element.querySelector<HTMLElement>('[data-value="view"]');
    expect(trigger).not.toBeNull();
    trigger?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
    );
    settle();

    const submenu = document.querySelector<HTMLElement>('[data-menu-panel="view"]');
    expect(submenu).not.toBeNull();
    expect(submenu?.getAttribute("role")).toBe("menu");
    expect(submenu?.parentElement?.hasAttribute("data-ui-kit-layer-root")).toBe(true);
    // A submenu panel is a panel too, and it keeps the hook the stylesheet and
    // the positioner already read. It takes no part name: "panel" names the
    // menu's own panel, which is the root, so the name would either resolve to a
    // submenu or throw while none is open - a worse contract than no name.
    expect(submenu?.hasAttribute("data-part")).toBe(false);
  });
});

describe("alert-dialog parts", () => {
  it("marks the button row, its two controls and the description", () => {
    const instance = track(
      alertDialog({
        label: "Delete this file?",
        description: "It cannot be undone.",
        defaultOpen: true,
      }),
    );
    settle();

    expect(partSet(instance.element)).toEqual(["actions", "cancel", "confirm", "description", "title"]);
    expect(instance.element.getAttribute("role")).toBe("alertdialog");
    expect(instance.element.hasAttribute("data-part")).toBe(false);

    // The row is the documented element: the panel's last child, holding exactly
    // the two answers in the order the family documents (Cancel first, so the
    // alert dialog's initial focus lands on the way out).
    const actions = part(instance.element, "actions");
    expect(actions.tagName).toBe("DIV");
    expect(actions.parentElement).toBe(instance.element);
    expect(actions).toBe(instance.element.lastElementChild);
    expect(actions.hasAttribute("role")).toBe(false);

    const cancel = part(instance.element, "cancel");
    const confirm = part(instance.element, "confirm");
    expect([...actions.children]).toEqual([cancel, confirm]);
    expect(cancel.tagName).toBe("BUTTON");
    expect(confirm.tagName).toBe("BUTTON");
    expect(cancel.getAttribute("type")).toBe("button");
    expect(confirm.getAttribute("type")).toBe("button");
    expect(cancel.getAttribute("data-action")).toBe("cancel");
    expect(confirm.getAttribute("data-action")).toBe("confirm");
    expect(cancel.textContent).toBe("Cancel");
    expect(confirm.textContent).toBe("Confirm");

    // The description is the element the panel's aria-describedby already named:
    // the same part dialog has, rendered by the shared family.
    const description = part(instance.element, "description");
    expect(description.tagName).toBe("P");
    expect(description.textContent).toBe("It cannot be undone.");
    expect(instance.element.getAttribute("aria-describedby")).toBe(description.id);
  });

  it("has no close part: Cancel is the close control, already named cancel", () => {
    const instance = track(alertDialog({ label: "Discard?" }));
    settle();

    // Without a description there is nothing beyond the row and its two buttons;
    // no close button is invented, because Cancel already dismisses and is the
    // element the stylesheet paints as the negative answer.
    expect(partSet(instance.element)).toEqual(["actions", "cancel", "confirm", "title"]);
    expect(instance.element.querySelector('[data-part="close"]')).toBeNull();
    expect(instance.element.querySelector('[data-part="panel"]')).toBeNull();
    expect(instance.element.querySelector('[data-part="title"]')?.tagName).toBe("H2");
    // The heading is the name now, so the panel is named by it.
    expect(instance.element.getAttribute("aria-labelledby")).toBe(part(instance.element, "title").id);
  });
});

describe("drawer parts", () => {
  it("marks the description, the one part the dialog family gives it", () => {
    const instance = track(
      drawer({
        label: "Filters",
        description: "Pick a date range.",
        defaultOpen: true,
        side: "left",
      }),
    );
    settle();

    expect(partSet(instance.element)).toEqual(["close", "description", "handle", "title"]);
    expect(instance.element.hasAttribute("data-part")).toBe(false);
    expect(instance.element.getAttribute("role")).toBe("dialog");
    expect(instance.element.getAttribute("data-side")).toBe("left");
    expect(instance.element.getAttribute("data-size")).toBe("0");
    const description = part(instance.element, "description");
    expect(description.tagName).toBe("P");
    expect(instance.element.getAttribute("aria-describedby")).toBe(description.id);
    // The side and the size describe the root, not a part, and the panel is the
    // root: the layer names the same element a host gets.
    expect(layerRoot().contains(instance.element)).toBe(true);
    expect(layers()).toContain(instance.element);
    expect(instance.element.querySelector('[data-part="panel"]')).toBeNull();
    // The chrome the family gives a drawer: a heading, a close button and the
    // grabber the swipe gesture starts from (only when swipeToDismiss is on,
    // which is the default).
    expect(instance.element.querySelector('[data-part="title"]')?.tagName).toBe("H2");
    expect(instance.element.querySelector('[data-part="close"]')?.tagName).toBe("BUTTON");
    expect(instance.element.querySelector('[data-part="handle"]')?.tagName).toBe("BUTTON");
  });

  it("renders no part when the drawer has no description", () => {
    const instance = track(drawer({ label: "Filters", defaultOpen: true }));
    settle();

    expect(partSet(instance.element)).toEqual(["close", "handle", "title"]);
  });
});

describe("popover parts", () => {
  it("has no parts: the panel is the root", () => {
    const anchorElement = document.createElement("button");
    document.body.append(anchorElement);
    const instance = track(
      popover({ label: "Filters", defaultOpen: true, anchor: () => anchorElement }),
    );
    settle();

    // The one name the table has for a popover is the panel, and the panel is the
    // element the host already holds: the instance's root. Marking it would mark
    // a root and would hand it the command palette's dialog-panel layout rules.
    expect(partSet(instance.element)).toEqual([]);
    expect(instance.element.hasAttribute("data-part")).toBe(false);
    expect(instance.element.getAttribute("role")).toBe("dialog");
    expect(layerRoot().contains(instance.element)).toBe(true);
    expect(layers()).toContain(instance.element);
  });

  it("gives host children no part name either", () => {
    const anchorElement = document.createElement("button");
    document.body.append(anchorElement);
    const instance = track(
      popover({
        label: "Filters",
        defaultOpen: true,
        anchor: () => anchorElement,
        children: [{ tag: "p", attrs: { "data-marker": "" }, children: ["Body"] }],
      }),
    );
    settle();

    // Content is content: a host's nodes inside the panel are not parts, and the
    // component adds no marker of its own around them.
    expect(marked(instance.element)).toEqual([]);
    expect(instance.element.querySelector("[data-marker]")?.textContent).toBe("Body");
  });
});

describe("tooltip parts", () => {
  it("has no parts: the bubble is the root and a tooltip has no title element", () => {
    const anchorElement = document.createElement("button");
    document.body.append(anchorElement);
    const instance = track(
      tooltip({ label: "Help", defaultOpen: true, anchor: () => anchorElement }),
    );
    settle();

    expect(partSet(instance.element)).toEqual([]);
    expect(instance.element.hasAttribute("data-part")).toBe(false);
    expect(instance.element.getAttribute("role")).toBe("tooltip");
    expect(instance.element.textContent).toContain("Help");
    // The text is the panel's own content, not a title part: the table's "panel"
    // is this element, which is the root the host already has.
    expect(layerRoot().contains(instance.element)).toBe(true);
    expect(layers()).toContain(instance.element);
  });
});

describe("hover-card parts", () => {
  it("has no parts: the card is the root", () => {
    const anchorElement = document.createElement("button");
    document.body.append(anchorElement);
    const instance = track(
      hoverCard({
        label: "Ada Lovelace",
        defaultOpen: true,
        anchor: () => anchorElement,
        children: [{ tag: "p", children: ["Mathematician"] }],
      }),
    );
    settle();

    expect(partSet(instance.element)).toEqual([]);
    expect(instance.element.hasAttribute("data-part")).toBe(false);
    expect(instance.element.getAttribute("role")).toBe("dialog");
    expect(instance.element.getAttribute("aria-label")).toBe("Ada Lovelace");
    expect(instance.element.textContent).toBe("Mathematician");
    expect(layerRoot().contains(instance.element)).toBe(true);
    expect(layers()).toContain(instance.element);
  });
});

describe("toast parts", () => {
  const messages: ToastMessage[] = [
    { id: "saved", title: "Saved", description: "Your changes are stored." },
    { id: "retrying", title: "Retrying", status: "error" },
  ];

  it("marks the title, the description and the close of each message", () => {
    const instance = track(toast({ messages, dismissLabel: "Dismiss" }));
    settle();

    // The names repeat per message: two titles and two close buttons, one
    // description because only one message has supporting text, and the status
    // glyph every message carries. The set is what the component names; the
    // markers are one per element.
    expect(partSet(instance.element)).toEqual(["close", "description", "icon", "title"]);
    const markedElements = marked(instance.element);
    const titles = markedElements.filter(
      (element) => element.getAttribute("data-part") === "title",
    );
    const closes = markedElements.filter(
      (element) => element.getAttribute("data-part") === "close",
    );
    expect(titles.map((element) => element.textContent)).toEqual(["Saved", "Retrying"]);
    expect(closes).toHaveLength(2);

    const rows = [...instance.element.querySelectorAll<HTMLElement>('[role="status"], [role="alert"]')];
    expect(rows).toHaveLength(2);
    const saved = rows[0];
    const retrying = rows[1];
    if (!saved || !retrying) {
      throw new Error("both toast messages should have rendered");
    }
    expect(saved.getAttribute("role")).toBe("status");
    expect(retrying.getAttribute("role")).toBe("alert");
    // Each marked node is inside its own message and is the documented element:
    // the title is the message's first child, the close control its last.
    expect(saved.firstElementChild).toBe(titles[0]);
    expect(saved.lastElementChild).toBe(closes[0]);
    expect(retrying.firstElementChild).toBe(titles[1]);
    for (const close of closes) {
      expect(close.tagName).toBe("BUTTON");
      expect(close.getAttribute("type")).toBe("button");
      expect(close.getAttribute("aria-label")).toBe("Dismiss");
    }

    const description = part(instance.element, "description");
    expect(description.tagName).toBe("P");
    expect(description.textContent).toBe("Your changes are stored.");
    expect(description.parentElement).toBe(saved);
    expect(retrying.querySelector('[data-part="description"]')).toBeNull();
    // The live region is the root and keeps no marker.
    expect(instance.element.getAttribute("role")).toBe("region");
    expect(instance.element.hasAttribute("data-part")).toBe(false);
    expect(instance.element.getAttribute("aria-label")).toBe("Notifications");
  });

  it("dismisses through the marked close button, taking that message's parts with it", async () => {
    const instance = track(toast({ messages }));
    settle();
    const firstClose = marked(instance.element).find(
      (element) => element.getAttribute("data-part") === "close",
    );
    expect(firstClose).toBeDefined();
    firstClose?.click();
    settle();

    // Dismissed, not gone: the node keeps its parts while its exit plays.
    expect(instance.element.querySelector('[data-id="saved"]')?.hasAttribute("data-ending-style")).toBe(
      true,
    );

    await settleExit();
    // The marked button was the real control, so the parts it owned leave with it.
    const titles = marked(instance.element)
      .filter((element) => element.getAttribute("data-part") === "title")
      .map((element) => element.textContent);
    expect(titles).toEqual(["Retrying"]);
    expect(instance.element.querySelector('[data-id="saved"]')).toBeNull();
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
    expect(partSet(document)).toEqual(["button", "label", "listbox", "option"]);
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
    const inPage = [
      track(switchControl({ label: "Wifi" })),
      track(checkbox({ label: "Subscribe" })),
      track(slider({ label: "Volume" })),
      track(progress({ value: 10 })),
      track(tabs({ items: tabItems })),
      track(select({ options: [], label: "Empty" })),
    ];
    // The overlays are their own root, and the renderer has already put each one
    // in the layer root: appending them here would re-parent the portal.
    const portalled = [
      track(dialog({ label: "Settings", description: "Copy" })),
      track(alertDialog({ label: "Sure?", description: "Copy" })),
      track(drawer({ label: "Filters", description: "Copy" })),
      track(menu({ label: "Edit", items: menuItems })),
      track(popover({ label: "Filters" })),
      track(tooltip({ label: "Help" })),
      track(hoverCard({ label: "Preview" })),
      track(toast({ messages: [{ id: "one", title: "Saved" }] })),
    ];
    for (const instance of inPage) {
      document.body.append(instance.element);
    }
    settle();

    for (const instance of [...inPage, ...portalled]) {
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
      // The three modal overlays stay closed here: their parts are rendered
      // while closed, and opening several modal traps at once is not a state a
      // host can be in (each makes the page inert), so the test does not ask for
      // it. Menu, toast and the non-modal panels need their open state only when
      // their parts do.
      track(dialog({ label: "Settings", description: "Copy" })),
      track(alertDialog({ label: "Sure?", description: "Copy" })),
      track(drawer({ label: "Filters", description: "Copy" })),
      track(menu({ label: "Edit", defaultOpen: true, items: menuItems })),
      track(toast({ messages: [{ id: "one", title: "Saved", description: "Copy" }] })),
      track(popover({ label: "Filters" })),
      track(tooltip({ label: "Help" })),
      track(hoverCard({ label: "Preview" })),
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

  it("keeps every overlay root in the layer root, where a portalled part is read from", () => {
    const overlays = [
      track(dialog({ label: "Settings", description: "Copy" })),
      track(alertDialog({ label: "Sure?", description: "Copy" })),
      track(drawer({ label: "Filters", description: "Copy" })),
      track(menu({ label: "Edit", items: menuItems })),
      track(popover({ label: "Filters" })),
      track(tooltip({ label: "Help" })),
      track(hoverCard({ label: "Preview" })),
      track(toast({ messages: [{ id: "one", title: "Saved" }] })),
    ];
    settle();

    for (const instance of overlays) {
      // The instance's element is the portalled panel itself, and the platform
      // keeps that same element as its layer - so a host (and the primitive
      // layer's portalled-part lookup) can reach the panel from the layer root
      // without a marker on it.
      expect(instance.element.parentElement).toBe(layerRoot());
      expect(document.body.contains(instance.element)).toBe(true);
      expect(marked(instance.element).some((element) => element === instance.element)).toBe(false);
    }
  });
});