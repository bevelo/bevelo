// The layout/media batch of the bulk part port: the elements the ported
// stylesheets address that these components did not render yet.
//
// Each case pins three things, not one:
//
// - the reference name in `data-slot`, because that is what a ported stylesheet
//   matches, and our own name in `data-part`, because that is this kit's
//   contract;
// - that the element is at the position the reference puts it in, by looking it
//   up from the element that should contain it;
// - that the state it reports is real. A pagination's step names are on the
//   buttons that step; a strength meter fills from the value; Caps Lock comes
//   from the key event; the carousel's progress follows the slide; the field's
//   legend names the set that disables its controls. An element added only so a
//   selector could match would satisfy the first two and fail the third.
//
// The custom property assertion needs a real style attribute, so the carousel
// case reads back what the component wrote rather than trusting the view.

import { afterEach, describe, expect, it } from "vite-plus/test";
import { carousel } from "../src/components/carousel";
import { command } from "../src/components/command";
import type { CommandGroup } from "../src/components/command";
import { field } from "../src/components/field";
import { imageCropper } from "../src/components/image-cropper";
import { pagination } from "../src/components/pagination";
import { passwordInput, passwordStrength } from "../src/components/password-input";
import { toolbar } from "../src/components/toolbar";
import type { ToolbarItem } from "../src/components/toolbar";
import { layerRoot } from "../src/platform";
import { flush } from "../src/signal";

interface Instance {
  readonly element: HTMLElement;
  readonly api?: unknown;
  dispose(): void;
}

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
  document.body.innerHTML = "";
});

/** The element carrying both names, or a failure naming the one that is missing. */
function part(root: ParentNode, slot: string, partName: string, index = 0): HTMLElement {
  const all = [...root.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`)];
  const element = all[index];
  if (element === undefined) {
    throw new Error(`no element carries data-slot="${slot}" (found ${all.length})`);
  }
  expect(element.getAttribute("data-part")).toBe(partName);
  return element;
}

function mount<T extends Instance>(instance: T): T {
  document.body.append(instance.element);
  track(instance);
  return instance;
}

describe("pagination step parts", () => {
  it("names all four step buttons in both namespaces", () => {
    const instance = mount(pagination({ pageCount: 20, page: 5 }));
    flush();
    const root = instance.element;
    const slots = [
      ["pagination-first", "first"],
      ["pagination-previous", "previous"],
      ["pagination-next", "next"],
      ["pagination-last", "last"],
    ] as const;
    for (const [slot, partName] of slots) {
      const button = part(root, slot, partName);
      // The step each button announces is the step it performs.
      expect(button.getAttribute("data-direction")).toBe(partName);
      expect(button.tagName).toBe("BUTTON");
    }
  });

  it("keeps the step names on the elements that actually step", () => {
    const instance = mount(pagination({ pageCount: 20, defaultPage: 5 }));
    flush();
    const root = instance.element;
    part(root, "pagination-next", "next").click();
    flush();
    expect(root.getAttribute("data-page")).toBe("6");
    part(root, "pagination-last", "last").click();
    flush();
    expect(root.getAttribute("data-page")).toBe("20");
    // At the end the last step is disabled, and it stays a disabled control
    // rather than disappearing: the position in the row must not move.
    expect(part(root, "pagination-last", "last").hasAttribute("disabled")).toBe(true);
  });
});

describe("toolbar entry parts", () => {
  const entries: ToolbarItem[] = [
    { value: "cut", label: "Cut" },
    { value: "copy", label: "Copy" },
    { value: "divider", kind: "separator" },
    {
      value: "zoom",
      kind: "group",
      label: "Zoom",
      items: [
        { value: "in", label: "Zoom in" },
        { value: "out", label: "Zoom out", disabled: true },
      ],
    },
    { value: "search", kind: "input", label: "Find", placeholder: "Find" },
    { value: "docs", kind: "link", label: "Documentation", href: "/docs" },
  ];

  it("renders a divider, a group, a field and a link", () => {
    const instance = mount(toolbar({ items: entries }));
    flush();
    const root = instance.element;

    const separator = part(root, "toolbar-separator", "separator");
    expect(separator.getAttribute("role")).toBe("separator");
    // The divider sits between two actions; it must not become a tab stop.
    expect(separator.hasAttribute("tabindex")).toBe(false);

    const group = part(root, "toolbar-group", "group");
    expect(group.getAttribute("role")).toBe("group");
    expect(group.getAttribute("aria-label")).toBe("Zoom");
    expect(group.querySelectorAll("[data-toolbar-item]")).toHaveLength(2);

    const input = part(root, "toolbar-input", "input");
    expect(input.tagName).toBe("INPUT");
    expect(input.getAttribute("aria-label")).toBe("Find");

    const link = part(root, "toolbar-link", "link");
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe("/docs");
  });

  it("keeps one tab stop across groups and leaves the separator out", () => {
    const instance = mount(toolbar({ items: entries }));
    flush();
    const root = instance.element;
    const stops = [...root.querySelectorAll<HTMLElement>("[data-toolbar-item]")].filter(
      (element) => element.getAttribute("tabindex") === "0",
    );
    expect(stops).toHaveLength(1);
    expect(stops[0]?.getAttribute("data-value")).toBe("cut");
  });

  it("reports button, link and disabled-group presses, never the divider", () => {
    const reported: string[] = [];
    const instance = mount(
      toolbar({ items: entries, onClick: (value) => reported.push(value) }),
    );
    flush();
    const root = instance.element;
    part(root, "toolbar-button", "button", 0).click();
    const link = part(root, "toolbar-link", "link");
    // jsdom cannot navigate; the component deliberately lets the browser follow
    // a link, so the test stops the default rather than the activation.
    link.addEventListener("click", (event) => event.preventDefault());
    link.click();
    // A disabled entry in the group never reports.
    const disabled = root.querySelector<HTMLElement>('[data-value="out"]');
    disabled?.click();
    flush();
    expect(reported).toEqual(["cut", "docs"]);
  });

  it("disables every entry in a disabled group and nothing outside it", () => {
    const instance = mount(
      toolbar({
        items: [
          { value: "run", label: "Run" },
          {
            value: "format",
            kind: "group",
            disabled: true,
            items: [{ value: "bold", label: "Bold" }],
          },
        ],
      }),
    );
    flush();
    const root = instance.element;
    expect(root.querySelector<HTMLElement>('[data-value="bold"]')?.hasAttribute("disabled")).toBe(
      true,
    );
    expect(
      root.querySelector<HTMLElement>('[data-value="run"]')?.hasAttribute("disabled"),
    ).toBe(false);
  });
});

describe("field set parts", () => {
  it("renders a fieldset, its legend and its group when the field holds items", () => {
    const instance = mount(
      field({
        label: "Address",
        hint: "Where we deliver.",
        items: [
          { tag: "input", attrs: { id: "street", "aria-describedby": "field-set-hint" } },
        ],
      }),
    );
    flush();
    const root = instance.element;

    const set = part(root, "field-set", "set");
    expect(set.tagName).toBe("FIELDSET");
    // A legend names a fieldset natively only as its first child.
    const legend = part(root, "field-legend", "legend");
    expect(legend.tagName).toBe("LEGEND");
    expect(legend.textContent).toBe("Address");
    expect(set.firstElementChild).toBe(legend);

    const group = part(root, "field-group", "group");
    expect(group.contains(root.querySelector("#street"))).toBe(true);
    // The root keeps the field's own name, so the stylesheet's field rules
    // still reach the set through it.
    expect(root.getAttribute("data-slot")).toBe("field");
    expect(root.hasAttribute("data-set")).toBe(true);
  });

  it("disables every control in the set through the native fieldset", () => {
    const instance = mount(
      field({
        label: "Billing",
        disabled: true,
        items: [{ tag: "input", attrs: { id: "card" } }],
      }),
    );
    flush();
    const set = part(instance.element, "field-set", "set");
    expect(set.hasAttribute("disabled")).toBe(true);
    const control = set.querySelector<HTMLInputElement>("#card");
    // A disabled fieldset disables its descendants without touching them.
    expect(control?.matches(":disabled")).toBe(true);
  });

  it("renders no set when the field wraps a single control", () => {
    const instance = mount(field({ label: "Email", children: [{ tag: "input", attrs: {} }] }));
    flush();
    const root = instance.element;
    expect(root.querySelector('[data-slot="field-set"]')).toBeNull();
    expect(root.querySelector('[data-slot="field-legend"]')).toBeNull();
    expect(root.querySelector('[data-slot="field-label"]')).not.toBeNull();
  });
});

describe("image-cropper parts", () => {
  it("draws the eight grips on the crop, hidden from the accessibility tree", () => {
    const instance = mount(imageCropper({ src: "photo.png" }));
    flush();
    const root = instance.element;
    const handles = [...root.querySelectorAll<HTMLElement>('[data-slot="image-cropper-handle"]')];
    expect(handles).toHaveLength(8);
    expect(handles.map((handle) => handle.getAttribute("data-position"))).toEqual([
      "nw",
      "n",
      "ne",
      "e",
      "se",
      "s",
      "sw",
      "w",
    ]);
    for (const handle of handles) {
      expect(handle.getAttribute("data-part")).toBe("handle");
      expect(handle.getAttribute("aria-hidden")).toBe("true");
      // The grips belong to the crop box, not to the viewport: they mark the
      // rectangle the crop takes.
      expect(handle.parentElement?.getAttribute("data-slot")).toBe("image-cropper-selection");
    }
  });

  it("names the preview after the shape it cuts", () => {
    const rect = mount(imageCropper({ src: "photo.png" }));
    flush();
    const result = part(rect.element, "image-cropper-result", "preview");
    expect(result.getAttribute("role")).toBe("img");
    expect(result.getAttribute("aria-label")).toContain("crop preview");

    const round = mount(imageCropper({ src: "photo.png", shape: "circle" }));
    flush();
    expect(round.element.querySelector('[data-slot="image-cropper-result"]')).toBeNull();
    const avatar = part(round.element, "image-cropper-avatar", "preview");
    expect(avatar.getAttribute("data-shape")).toBe("circle");
  });

  it("can leave the preview out", () => {
    const instance = mount(imageCropper({ src: "photo.png", preview: false }));
    flush();
    expect(instance.element.querySelector('[data-slot="image-cropper-result"]')).toBeNull();
  });
});

describe("password-input parts", () => {
  it("renders the Caps Lock hint and marks the field when the key is on", () => {
    const instance = mount(passwordInput({ id: "pw" }));
    flush();
    const root = instance.element;
    // The element exists so a stylesheet can style it, and it hides itself while
    // the message would be false.
    const hint = part(root, "caps-lock", "caps-lock");
    expect(hint.textContent).toBe("Caps Lock is on.");
    expect(hint.hasAttribute("hidden")).toBe(true);
    expect(root.hasAttribute("data-capslock")).toBe(false);

    const control = root.querySelector("input");
    control?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "a", bubbles: true, modifierCapsLock: true }),
    );
    flush();
    expect(root.hasAttribute("data-capslock")).toBe(true);
    expect(instance.api).toMatchObject({ capsLock: true });
    expect(hint.hasAttribute("hidden")).toBe(false);
    expect(hint.getAttribute("role")).toBe("status");
    expect(hint.getAttribute("data-capslock")).toBe("");

    control?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "a", bubbles: true, modifierCapsLock: false }),
    );
    flush();
    expect(root.hasAttribute("data-capslock")).toBe(false);
    expect(hint.hasAttribute("hidden")).toBe(true);
  });

  it("fills the strength meter from the value", () => {
    const instance = mount(passwordInput({ value: "correct horse battery" }));
    flush();
    const meter = part(instance.element, "strength", "strength");
    expect(meter.getAttribute("aria-hidden")).toBe("true");
    const cells = [...meter.children];
    expect(cells).toHaveLength(4);
    const filled = cells.filter((cell) => cell.hasAttribute("data-on"));
    expect(filled).toHaveLength(passwordStrength("correct horse battery"));
    expect(filled.length).toBeGreaterThan(0);
  });

  it("scores nothing typed as zero, and a long mixed password as full", () => {
    expect(passwordStrength("")).toBe(0);
    expect(passwordStrength("a")).toBe(1);
    expect(passwordStrength("correct horse battery staple")).toBe(2);
    expect(passwordStrength("Correct-Horse-9!")).toBe(4);
  });
});

describe("command parts", () => {
  const groups: CommandGroup[] = [
    {
      id: "file",
      label: "File",
      items: [
        { id: "new", label: "New file", icon: [{ tag: "span", children: ["+"] }] },
        { id: "open", label: "Open file" },
      ],
    },
  ];

  it("announces the result count in a status region", () => {
    const instance = mount(command({ defaultOpen: true, groups }));
    flush();
    const status = part(instance.element, "command-status", "status");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.getAttribute("data-count")).toBe("2");
    expect(status.textContent).toBe("2 commands");
  });

  it("names the row count and drops the region's voice when nothing matches", () => {
    const instance = mount(command({ defaultOpen: true, groups, query: "zzz" }));
    flush();
    const status = part(instance.element, "command-status", "status");
    // The empty state is the only status when there is nothing to count.
    expect(status.hasAttribute("role")).toBe(false);
    expect(
      instance.element.querySelector('[role="status"]')?.textContent,
    ).toBe("No commands found");
  });

  it("marks a row's icon as decoration beside its label", () => {
    const instance = mount(command({ defaultOpen: true, groups }));
    flush();
    const icon = part(instance.element, "command-item-icon", "item-icon");
    expect(icon.getAttribute("aria-hidden")).toBe("true");
    expect(icon.parentElement?.getAttribute("data-value")).toBe("new");
    // The row's name is its label, not the glyph.
    expect(icon.parentElement?.textContent).toBe("+New file");
  });
});

describe("carousel parts", () => {
  it("gives every slide a tile and keeps the host's content inside it", () => {
    const instance = mount(carousel({ children: ["one", "two", "three"] }));
    flush();
    const root = instance.element;
    const tiles = [...root.querySelectorAll<HTMLElement>('[data-slot="tile"]')];
    expect(tiles).toHaveLength(3);
    expect(tiles.map((tile) => tile.getAttribute("data-part"))).toEqual(["tile", "tile", "tile"]);
    expect(tiles[0]?.textContent).toBe("one");
    // The tile is the slide's child, where the reference's example writes it.
    expect(tiles[0]?.parentElement?.getAttribute("data-slot")).toBe("carousel-item");
  });

  it("draws a progress track and moves it with the slide", () => {
    const instance = mount(carousel({ children: ["one", "two", "three"], defaultIndex: 0 }));
    flush();
    const root = instance.element;
    const bar = part(root, "bar", "progress");
    expect(bar.getAttribute("aria-hidden")).toBe("true");
    // The fill is the bar's child: the stylesheet scales it by the custom
    // property, so the child itself carries no name.
    expect(bar.children).toHaveLength(1);
    expect(root.style.getPropertyValue("--carousel-progress")).toBe("0.0000");

    instance.api?.go(1);
    flush();
    expect(root.style.getPropertyValue("--carousel-progress")).toBe("0.5000");
  });

  it("counts round the loop instead of stopping at the last slide", () => {
    const instance = mount(carousel({ children: ["one", "two"], loop: true }));
    flush();
    const root = instance.element;
    expect(root.style.getPropertyValue("--carousel-progress")).toBe("0.0000");
    instance.api?.next();
    flush();
    // With loop the track goes round: one of two slides is halfway, not the end.
    expect(root.style.getPropertyValue("--carousel-progress")).toBe("0.5000");
  });
});
