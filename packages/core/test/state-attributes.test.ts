import { afterEach, describe, expect, it } from "vite-plus/test";
import { autocomplete } from "../src/components/autocomplete";
import { checkbox } from "../src/components/checkbox";
import { collapsible } from "../src/components/collapsible";
import { combobox } from "../src/components/combobox";
import { command } from "../src/components/command";
import type { CommandGroup } from "../src/components/command";
import { field } from "../src/components/field";
import { input } from "../src/components/input";
import { listbox } from "../src/components/listbox";
import type { ListboxOption } from "../src/components/listbox";
import { menu } from "../src/components/menu";
import type { MenuItem } from "../src/components/menu";
import { radio } from "../src/components/radio";
import type { RadioItem } from "../src/components/radio";
import { rating } from "../src/components/rating";
import { select } from "../src/components/select";
import { slider } from "../src/components/slider";
import { switch as switchControl } from "../src/components/switch";
import { tabs } from "../src/components/tabs";
import type { TabItem } from "../src/components/tabs";
import { textarea } from "../src/components/textarea";
import { toast } from "../src/components/toast";
import type { ToastMessage } from "../src/components/toast";
import { tree } from "../src/components/tree";
import type { TreeItem } from "../src/components/tree";
import { layerRoot } from "../src/platform";
import { flush } from "../src/signal";

// Every test here drives the component and then reads the attribute the state
// produced: a prop poke would prove the attribute exists, not that it is true.
// One section per component family, because the acceptance is per attribute.

const instances: { dispose(): void }[] = [];

function track<T extends { dispose(): void }>(instance: T): T {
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

const settle = (): void => flush();

function key(target: EventTarget, name: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  settle();
  return event;
}

function click(target: Element): void {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  settle();
}

function highlighted(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>("[data-highlighted]")];
}

const fruit: ListboxOption[] = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "cherry", label: "Cherry" },
];

describe("data-highlighted: listbox, select, combobox", () => {
  function rows(root: ParentNode): HTMLElement[] {
    return [...root.querySelectorAll<HTMLElement>('[role="option"]')];
  }

  it("listbox highlights exactly the row the keyboard is on", () => {
    const instance = track(listbox({ options: fruit }));
    document.body.append(instance.element);
    instance.element.focus();
    settle();

    expect(highlighted(instance.element)).toHaveLength(1);
    expect(rows(instance.element)[0]?.hasAttribute("data-highlighted")).toBe(true);

    key(instance.element, "ArrowDown");
    expect(rows(instance.element)[0]?.hasAttribute("data-highlighted")).toBe(false);
    expect(rows(instance.element)[1]?.hasAttribute("data-highlighted")).toBe(true);
    expect(highlighted(instance.element)).toHaveLength(1);
  });

  it("select highlights the row the trigger's keyboard points at", () => {
    const instance = track(select({ options: fruit }));
    document.body.append(instance.element);
    instance.api.open();
    settle();
    const panel = document.querySelector<HTMLElement>("[data-select-panel]");
    expect(panel).not.toBeNull();
    expect(highlighted(panel as HTMLElement)).toHaveLength(1);
    expect(rows(panel as HTMLElement)[0]?.hasAttribute("data-highlighted")).toBe(true);

    const trigger = instance.element.querySelector("[role=combobox]") as HTMLElement;
    key(trigger, "ArrowDown");
    expect(rows(panel as HTMLElement)[0]?.hasAttribute("data-highlighted")).toBe(false);
    expect(rows(panel as HTMLElement)[1]?.hasAttribute("data-highlighted")).toBe(true);
    expect(highlighted(panel as HTMLElement)).toHaveLength(1);
    expect(trigger.getAttribute("aria-activedescendant")).toBe(
      rows(panel as HTMLElement)[1]?.id,
    );
  });

  it("combobox highlights the row aria-activedescendant names", () => {
    const instance = track(combobox({ options: fruit }));
    document.body.append(instance.element);
    instance.api.open();
    settle();
    const input = instance.element.querySelector("input[role=combobox]") as HTMLInputElement;
    key(input, "ArrowDown");
    const active = document.querySelector<HTMLElement>('[role="option"][data-highlighted]');
    expect(active).not.toBeNull();
    expect(input.getAttribute("aria-activedescendant")).toBe(active?.id);
    expect(document.querySelectorAll('[role="option"][data-highlighted]')).toHaveLength(1);
  });
});

describe("data-highlighted: autocomplete and command", () => {
  it("autocomplete highlights the active suggestion", () => {
    const instance = track(
      autocomplete({ options: ["Apple", "Apricot", "Banana"], label: "Fruit" }),
    );
    document.body.append(instance.element);
    const field = instance.element.querySelector("input[role=combobox]") as HTMLInputElement;
    key(field, "ArrowDown");
    expect(field.getAttribute("aria-expanded")).toBe("true");
    const active = document.querySelector<HTMLElement>('[role="option"][data-highlighted]');
    expect(active).not.toBeNull();
    expect(active?.textContent).toBe("Apple");
    expect(field.getAttribute("aria-activedescendant")).toBe(active?.id);
  });

  it("command highlights the active command", () => {
    const groups: CommandGroup[] = [
      {
        id: "file",
        label: "File",
        items: [
          { id: "new", label: "New file" },
          { id: "open", label: "Open file" },
        ],
      },
    ];
    const instance = track(command({ groups, defaultOpen: true }));
    settle();
    const field = document.querySelector<HTMLInputElement>('input[role="combobox"]');
    expect(field).not.toBeNull();
    const first = document.querySelector<HTMLElement>('[role="option"][data-highlighted]');
    expect(first?.getAttribute("data-value")).toBe("new");
    expect((field as HTMLInputElement).getAttribute("aria-activedescendant")).toBe(first?.id);
    key(field as Element, "ArrowDown");
    const next = document.querySelector<HTMLElement>('[role="option"][data-highlighted]');
    expect(next?.getAttribute("data-value")).toBe("open");
    expect((field as HTMLInputElement).getAttribute("aria-activedescendant")).toBe(next?.id);
    expect(document.querySelectorAll('[data-highlighted]')).toHaveLength(1);
  });
});

describe("data-highlighted: menu and its items", () => {
  const items: MenuItem[] = [
    { id: "undo", label: "Undo" },
    { id: "redo", label: "Redo", disabled: true },
    { id: "bold", label: "Bold", kind: "checkbox", checked: true },
    {
      id: "view",
      label: "View",
      kind: "submenu",
      children: [
        { id: "zoom-in", label: "Zoom in" },
        { id: "zoom-out", label: "Zoom out" },
      ],
    },
  ];

  function itemByValue(root: ParentNode, value: string): HTMLElement {
    return root.querySelector<HTMLElement>('[data-value="' + value + '"]') as HTMLElement;
  }

  it("marks the item the keyboard is on, and only it", () => {
    const instance = track(menu({ defaultOpen: true, items }));
    settle();
    expect(itemByValue(instance.element, "undo").hasAttribute("data-highlighted")).toBe(true);
    expect(highlighted(instance.element)).toHaveLength(1);

    key(document.activeElement as Element, "ArrowDown");
    expect(itemByValue(instance.element, "undo").hasAttribute("data-highlighted")).toBe(false);
    expect(itemByValue(instance.element, "bold").hasAttribute("data-highlighted")).toBe(true);
    expect(itemByValue(instance.element, "redo").hasAttribute("data-highlighted")).toBe(false);
    expect(itemByValue(instance.element, "bold").hasAttribute("data-checked")).toBe(true);
    expect(itemByValue(instance.element, "undo").hasAttribute("data-checked")).toBe(false);
  });

  it("moves the highlight into an open submenu and clears it on close", () => {
    const instance = track(menu({ defaultOpen: true, items }));
    settle();
    key(itemByValue(instance.element, "view"), "ArrowRight");
    const submenu = document.querySelector<HTMLElement>('[data-menu-panel="view"]');
    expect(submenu).not.toBeNull();
    expect(itemByValue(submenu as HTMLElement, "zoom-in").hasAttribute("data-highlighted")).toBe(
      true,
    );
    expect(itemByValue(instance.element, "view").hasAttribute("data-highlighted")).toBe(false);

    instance.api.close();
    settle();
    expect(highlighted(document)).toHaveLength(0);
  });
});

describe("data-readonly and data-invalid: form controls", () => {
  it("checkbox refuses edits while readonly and says so", () => {
    const editable = track(checkbox({ renderAsButton: true, defaultChecked: false }));
    document.body.append(editable.element);
    expect(editable.element.hasAttribute("data-readonly")).toBe(false);
    const box = editable.element.matches("button")
      ? editable.element
      : editable.element.querySelector("button") ?? editable.element;
    click(box);
    expect(box.getAttribute("data-state")).toBe("checked");
    expect(box.hasAttribute("data-checked")).toBe(true);

    const locked = track(checkbox({ renderAsButton: true, readOnly: true, invalid: true }));
    document.body.append(locked.element);
    const lockedBox = locked.element.matches("button")
      ? locked.element
      : locked.element.querySelector("button") ?? locked.element;
    expect(lockedBox.hasAttribute("data-readonly")).toBe(true);
    expect(lockedBox.hasAttribute("data-invalid")).toBe(true);
    expect(lockedBox.getAttribute("aria-readonly")).toBe("true");
    click(lockedBox);
    expect(lockedBox.getAttribute("data-state")).toBe("unchecked");
    expect(lockedBox.hasAttribute("data-checked")).toBe(false);
  });

  it("the native checkbox carries the same readonly state", () => {
    const instance = track(checkbox({ readOnly: true, invalid: true }));
    document.body.append(instance.element);
    const root = instance.element.matches('[data-slot="checkbox"]')
      ? instance.element
      : (instance.element.querySelector<HTMLElement>('[data-slot="checkbox"]') as HTMLElement);
    expect(root.hasAttribute("data-readonly")).toBe(true);
    expect(root.hasAttribute("data-invalid")).toBe(true);
    const control = root.querySelector("input") as HTMLInputElement;
    expect(control.getAttribute("aria-readonly")).toBe("true");
    control.checked = true;
    control.dispatchEvent(new Event("change", { bubbles: true }));
    settle();
    expect(control.checked).toBe(false);
    expect(root.getAttribute("data-state")).toBe("unchecked");
  });

  it("switch refuses the toggle while readonly and marks invalid", () => {
    const instance = track(switchControl({ readOnly: true, invalid: true }));
    document.body.append(instance.element);
    expect(instance.element.hasAttribute("data-readonly")).toBe(true);
    expect(instance.element.hasAttribute("data-invalid")).toBe(true);
    expect(instance.element.getAttribute("aria-readonly")).toBe("true");
    click(instance.element);
    expect(instance.element.getAttribute("data-state")).toBe("off");
  });

  it("radio refuses selection changes while retaining the group state", () => {
    const items: RadioItem[] = [
      { value: "one", label: "One" },
      { value: "two", label: "Two" },
    ];
    const instance = track(
      radio({ items, defaultValue: "one", readOnly: true, invalid: true }),
    );
    document.body.append(instance.element);
    expect(instance.element.hasAttribute("data-readonly")).toBe(true);
    expect(instance.element.hasAttribute("data-invalid")).toBe(true);
    const radios = [...instance.element.querySelectorAll<HTMLElement>('[role="radio"]')];
    expect(radios[0]?.hasAttribute("data-readonly")).toBe(true);
    expect(radios[0]?.hasAttribute("data-checked")).toBe(true);
    const row = instance.element.querySelectorAll("label")[1] as HTMLElement;
    click(row);
    expect(instance.api.value()).toBe("one");
    expect(radios[1]?.hasAttribute("data-checked")).toBe(false);
  });

  it("select refuses a new value while readonly, and the trigger says so", () => {
    const instance = track(select({ options: fruit, readOnly: true, invalid: true }));
    document.body.append(instance.element);
    const trigger = instance.element.querySelector("[role=combobox]") as HTMLElement;
    expect(trigger.hasAttribute("data-readonly")).toBe(true);
    expect(trigger.hasAttribute("data-invalid")).toBe(true);
    expect(trigger.getAttribute("aria-readonly")).toBe("true");
    instance.api.open();
    settle();
    const row = document.querySelector<HTMLElement>('[data-select-panel] [role="option"]');
    click(row as HTMLElement);
    expect(instance.api.value()).toBeUndefined();
  });

  it("slider refuses pointer and key changes while readonly", () => {
    const instance = track(slider({ defaultValue: 20, readOnly: true, invalid: true }));
    document.body.append(instance.element);
    expect(instance.element.hasAttribute("data-readonly")).toBe(true);
    expect(instance.element.hasAttribute("data-invalid")).toBe(true);
    expect(instance.element.getAttribute("aria-readonly")).toBe("true");
    key(instance.element, "ArrowRight");
    expect(instance.element.getAttribute("aria-valuenow")).toBe("20");
    instance.api.setValue(80);
    settle();
    expect(instance.element.getAttribute("aria-valuenow")).toBe("20");
  });
});

describe("data-valid / data-invalid on fields and inputs", () => {
  it("field exposes data-valid only while the field is known-good", () => {
    const instance = track(field({ label: "Email", valid: true }));
    document.body.append(instance.element);
    expect(instance.element.hasAttribute("data-valid")).toBe(true);
    expect(instance.element.hasAttribute("data-invalid")).toBe(false);

    const flagged = track(field({ label: "Email", valid: true, invalid: true }));
    document.body.append(flagged.element);
    expect(flagged.element.hasAttribute("data-valid")).toBe(false);
    expect(flagged.element.hasAttribute("data-invalid")).toBe(true);
  });

  it("input and textarea carry the valid and invalid states", () => {
    const text = track(input({ label: "Name", valid: true }));
    document.body.append(text.element);
    expect(text.element.hasAttribute("data-valid")).toBe(true);
    const area = track(textarea({ label: "Notes", valid: true }));
    document.body.append(area.element);
    expect(area.element.hasAttribute("data-valid")).toBe(true);
  });
});

describe("toast: front and expanded", () => {
  const messages: ToastMessage[] = [
    { id: "one", title: "Saved" },
    { id: "two", title: "Copied" },
  ];

  function region(): HTMLElement {
    return document.querySelector<HTMLElement>('[data-slot="toast-region"]') as HTMLElement;
  }

  function toasts(): HTMLElement[] {
    return [...document.querySelectorAll<HTMLElement>('[data-slot="toast"]')];
  }

  it("marks the first live toast as the front of the stack", () => {
    track(toast({ messages }));
    settle();
    const items = toasts();
    expect(items[0]?.hasAttribute("data-front")).toBe(true);
    expect(items[1]?.hasAttribute("data-front")).toBe(false);
    expect(region().hasAttribute("data-expanded")).toBe(false);
  });

  it("expands the stack while the pointer is inside and collapses on leave", () => {
    track(toast({ messages }));
    settle();
    region().dispatchEvent(new PointerEvent("pointerenter"));
    settle();
    expect(region().hasAttribute("data-expanded")).toBe(true);
    for (const item of toasts()) {
      expect(item.hasAttribute("data-expanded")).toBe(true);
    }
    region().dispatchEvent(new PointerEvent("pointerleave"));
    settle();
    expect(region().hasAttribute("data-expanded")).toBe(false);
    expect(toasts()[0]?.hasAttribute("data-expanded")).toBe(false);
  });
});

describe("collapsible: data-variant", () => {
  it("writes the host-visible variant only when the host asked for one", () => {
    const plain = track(collapsible({ label: "Show" }));
    document.body.append(plain.element);
    expect(plain.element.hasAttribute("data-variant")).toBe(false);

    const card = track(collapsible({ label: "Show", variant: "card" }));
    document.body.append(card.element);
    expect(card.element.getAttribute("data-variant")).toBe("card");
    expect(card.element.querySelector("[data-slot=collapsible-trigger]")?.hasAttribute("data-variant")).toBe(false);

    const ghost = track(collapsible({ label: "Show", variant: "ghost" }));
    document.body.append(ghost.element);
    expect(ghost.element.getAttribute("data-variant")).toBe("ghost");
    expect(
      ghost.element.querySelector("[data-slot=collapsible-trigger]")?.getAttribute("data-variant"),
    ).toBe("ghost");
  });
});


describe("data-highlighted: rating preview", () => {
  it("highlights every star up to the pointer and clears on leave", () => {
    const instance = track(rating({ max: 5 }));
    document.body.append(instance.element);
    const stars = [...instance.element.querySelectorAll<HTMLElement>('[data-slot="rating-item"]')];
    expect(highlighted(instance.element)).toHaveLength(0);

    stars[2]?.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse" }));
    settle();
    expect(stars.slice(0, 3).every((star) => star.hasAttribute("data-highlighted"))).toBe(true);
    expect(stars[3]?.hasAttribute("data-highlighted")).toBe(false);

    instance.element.dispatchEvent(new PointerEvent("pointerleave"));
    settle();
    expect(highlighted(instance.element)).toHaveLength(0);
  });
});

describe("data-current: tree", () => {
  const items: TreeItem[] = [
    {
      id: "src",
      label: "src",
      children: [
        { id: "index", label: "index.ts" },
        { id: "util", label: "util.ts" },
      ],
    },
    { id: "readme", label: "README.md" },
  ];

  function rows(root: ParentNode): HTMLElement[] {
    return [...root.querySelectorAll<HTMLElement>('[role="treeitem"]')];
  }

  it("marks the row carrying the roving tab stop as current", () => {
    const instance = track(tree({ items, label: "Files" }));
    document.body.append(instance.element);
    expect(rows(instance.element)[0]?.hasAttribute("data-current")).toBe(true);
    expect(rows(instance.element)[1]?.hasAttribute("data-current")).toBe(false);

    key(rows(instance.element)[0] as Element, "ArrowDown");
    expect(rows(instance.element)[0]?.hasAttribute("data-current")).toBe(false);
    expect(rows(instance.element)[1]?.hasAttribute("data-current")).toBe(true);
    expect(highlighted(instance.element)).toHaveLength(0);
  });
});

describe("tabs: data-activation-direction", () => {
  const items: TabItem[] = [
    { value: "one", label: "One", content: [{ tag: "p", children: ["First"] }] },
    { value: "two", label: "Two", content: [{ tag: "p", children: ["Second"] }] },
    { value: "three", label: "Three", content: [{ tag: "p", children: ["Third"] }] },
  ];

  function tab(value: string): HTMLElement {
    return document.querySelector<HTMLElement>('[role="tab"][data-value="' + value + '"]') as HTMLElement;
  }

  it("writes the direction of the change the user just made", () => {
    const instance = track(tabs({ items }));
    document.body.append(instance.element);
    expect(instance.element.getAttribute("data-activation-direction")).toBe("none");

    click(tab("two"));
    expect(instance.element.getAttribute("data-activation-direction")).toBe("right");
    const panels = [...instance.element.querySelectorAll<HTMLElement>("[role=tabpanel]")];
    for (const panel of panels) {
      expect(panel.getAttribute("data-activation-direction")).toBe("right");
    }
    expect(tab("two").getAttribute("data-activation-direction")).toBe("right");

    click(tab("one"));
    expect(instance.element.getAttribute("data-activation-direction")).toBe("left");
    expect(tab("three").getAttribute("data-activation-direction")).toBe("left");
  });
});
