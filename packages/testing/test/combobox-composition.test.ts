// Seventeenth composition proof: a combobox with no primitive. The host owns
// data, rendering, popup visibility and what selection means; the behaviors own
// filtering, list semantics, input key policy, caret preservation and dismissal.

import {
  bindComboboxInput,
  bindDismissals,
  bindListbox,
  bindPressKeepsFocus,
  comboboxCreateText,
  comboboxEffectiveQuery,
  comboboxSelectedLabel,
  createLocalFilter,
} from "@bevelo/core";
import type { ComboboxInputBinding, ListboxBinding } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";

interface Item {
  value: string;
  label: string;
  disabled?: boolean;
}

const people: Item[] = [
  { value: "ada", label: "Ada Lovelace" },
  { value: "grace", label: "Grace Hopper" },
  { value: "edsger", label: "Edsger Dijkstra", disabled: true },
  { value: "katherine", label: "Katherine Johnson" },
];

function press(target: Element, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function pointer(target: Element, type: "pointerdown" | "click"): MouseEvent {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

function combobox(items: readonly Item[] = people) {
  const input = document.createElement("input");
  const panel = document.createElement("div");
  document.body.append(input, panel);
  let open = false;
  let selected: string | undefined;
  const changes: unknown[] = [];
  let inputKeys: ComboboxInputBinding | undefined;
  let listbox: ListboxBinding | undefined;
  let releaseDismissals: (() => void) | undefined;

  const filter = createLocalFilter({
    items,
    textOf: (item) => item.label,
    onChange: () => {
      renderRows();
      if (filter.query() !== "") listbox?.setActive(listbox.firstEnabled());
    },
  });

  const labelOf = (value: string | undefined) => comboboxSelectedLabel(value, items);
  const effectiveQuery = () => comboboxEffectiveQuery(input.value, selected, items);
  const onInput = () => filter.setQuery(effectiveQuery());
  input.addEventListener("input", onInput);
  const sync = () => {
    panel.hidden = !open;
    panel.toggleAttribute("inert", !open);
    if (open && releaseDismissals === undefined) {
      releaseDismissals = bindDismissals(panel, () => {
        close();
        return true;
      });
    }
    if (!open) {
      releaseDismissals?.();
      releaseDismissals = undefined;
    }
    inputKeys?.refresh();
  };
  const setOpen = (next: boolean) => {
    if (!next) input.value = labelOf(selected);
    filter.setQuery(effectiveQuery());
    open = next;
    sync();
  };
  const close = () => setOpen(false);

  function renderRows(): void {
    panel.innerHTML = "";
    for (const item of filter.items()) {
      const row = document.createElement("div");
      row.setAttribute("role", "option");
      row.dataset["value"] = item.value;
      row.textContent = item.label;
      if (item.disabled === true) row.setAttribute("aria-disabled", "true");
      panel.append(row);
    }
    listbox?.refresh();
  }

  listbox = bindListbox(panel, {
    focusOwner: input,
    onChange(value) {
      changes.push(value);
      selected = typeof value === "string" ? value : undefined;
      input.value = labelOf(selected);
      close();
    },
  });
  const keepCaret = bindPressKeepsFocus(panel);
  inputKeys = bindComboboxInput(input, {
    listbox,
    controls: panel,
    open: () => open,
    requestOpen(next) {
      setOpen(next);
    },
  });
  renderRows();
  sync();

  return {
    input,
    panel,
    filter,
    listbox,
    inputKeys: inputKeys,
    isOpen: () => open,
    selected: () => selected,
    changes,
    rows: () => [...panel.querySelectorAll<HTMLElement>('[role="option"]')],
    release() {
      releaseDismissals?.();
      keepCaret.dispose();
      inputKeys?.dispose();
      listbox?.dispose();
      input.removeEventListener("input", onInput);
      filter.dispose();
    },
  };
}

const cleanups: Array<() => void> = [];
function harness(items?: readonly Item[]) {
  const instance = combobox(items);
  cleanups.push(instance.release);
  return instance;
}

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  document.body.innerHTML = "";
});

describe("combobox composition", () => {
  it("writes the input/listbox relationship while closed", () => {
    const view = harness();
    expect(view.input.getAttribute("role")).toBe("combobox");
    expect(view.input.getAttribute("aria-autocomplete")).toBe("list");
    expect(view.input.getAttribute("aria-expanded")).toBe("false");
    expect(view.input.hasAttribute("aria-controls")).toBe(false);
    expect(view.panel.getAttribute("role")).toBe("listbox");
    expect(view.panel.getAttribute("tabindex")).toBe("-1");
    expect(view.panel.hidden).toBe(true);
  });

  it("typing filters through the input, opens the popup and highlights the first match", () => {
    const view = harness();
    view.input.focus();
    view.input.value = "johnson";
    view.input.dispatchEvent(new Event("input", { bubbles: true }));

    expect(view.isOpen()).toBe(true);
    expect(view.input.getAttribute("aria-expanded")).toBe("true");
    expect(view.input.getAttribute("aria-controls")).toBe(view.panel.id);
    expect(view.rows().map((row) => row.dataset["value"])).toEqual(["katherine"]);
    expect(view.input.getAttribute("aria-activedescendant")).toBe(view.rows()[0]?.id);
    expect(document.activeElement).toBe(view.input);
  });

  it("ArrowDown opens closed and highlights first", () => {
    const view = harness();
    const down = press(view.input, "ArrowDown");
    expect(down.defaultPrevented).toBe(true);
    expect(view.isOpen()).toBe(true);
    expect(view.listbox.activeValue()).toBe("ada");
  });

  it("ArrowUp opens closed on the last enabled row", () => {
    const view = harness();
    press(view.input, "ArrowUp");
    expect(view.isOpen()).toBe(true);
    expect(view.listbox.activeValue()).toBe("katherine");
  });

  it("open arrows move the active descendant while focus stays in the input", () => {
    const view = harness();
    view.input.focus();
    press(view.input, "ArrowDown");
    press(view.input, "ArrowDown");

    expect(view.listbox.activeValue()).toBe("grace");
    expect(view.input.getAttribute("aria-activedescendant")).toBe(view.rows()[1]?.id);
    expect(document.activeElement).toBe(view.input);
  });

  it("Enter chooses the active row, fills the label and closes without moving focus", () => {
    const view = harness();
    view.input.focus();
    press(view.input, "ArrowDown");
    press(view.input, "ArrowDown");
    const enter = press(view.input, "Enter");

    expect(enter.defaultPrevented).toBe(true);
    expect(view.changes).toEqual(["grace"]);
    expect(view.selected()).toBe("grace");
    expect(view.input.value).toBe("Grace Hopper");
    expect(view.isOpen()).toBe(false);
    expect(document.activeElement).toBe(view.input);
  });

  it("closing clears the active descendant and reopening starts from the first row", () => {
    const view = harness();
    press(view.input, "ArrowDown");
    press(view.input, "ArrowDown");
    press(view.input, "Enter");

    expect(view.input.hasAttribute("aria-activedescendant")).toBe(false);
    expect(view.listbox.activeValue()).toBeUndefined();

    press(view.input, "ArrowDown");
    expect(view.listbox.activeValue()).toBe("ada");
  });

  it("clicking the closed input opens the popup", () => {
    const view = harness();
    view.input.click();
    expect(view.isOpen()).toBe(true);
    expect(view.input.getAttribute("aria-expanded")).toBe("true");
    expect(view.listbox.activeValue()).toBe("ada");
  });

  it("Space and printable text remain query keys rather than list activation", () => {
    const view = harness();
    press(view.input, "ArrowDown");
    const space = press(view.input, " ");
    const letter = press(view.input, "x");

    expect(space.defaultPrevented).toBe(false);
    expect(letter.defaultPrevented).toBe(false);
    expect(view.selected()).toBeUndefined();
  });

  it("closed Home stays a caret key; open Home moves the highlight", () => {
    const view = harness();
    const closedHome = press(view.input, "Home");
    expect(closedHome.defaultPrevented).toBe(false);

    press(view.input, "ArrowDown");
    press(view.input, "ArrowDown");
    const openHome = press(view.input, "Home");
    expect(openHome.defaultPrevented).toBe(true);
    expect(view.listbox.activeValue()).toBe("ada");
  });

  it("Escape closes and consumes; Tab closes without stealing the navigation key", () => {
    const view = harness();
    press(view.input, "ArrowDown");
    const escape = press(view.input, "Escape");
    expect(escape.defaultPrevented).toBe(true);
    expect(view.isOpen()).toBe(false);

    press(view.input, "ArrowDown");
    const tab = press(view.input, "Tab");
    expect(tab.defaultPrevented).toBe(false);
    expect(view.isOpen()).toBe(false);
  });

  it("pressing a row keeps the caret and clicking it selects through the same path", () => {
    const view = harness();
    view.input.focus();
    press(view.input, "ArrowDown");
    const row = view.rows()[1] as HTMLElement;
    const down = pointer(row, "pointerdown");
    pointer(row, "click");

    expect(down.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(view.input);
    expect(view.selected()).toBe("grace");
    expect(view.input.value).toBe("Grace Hopper");
    expect(view.isOpen()).toBe(false);
  });

  it("an outside press dismisses the composed popup once", () => {
    const view = harness();
    press(view.input, "ArrowDown");
    const outside = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
    document.body.dispatchEvent(outside);

    expect(view.isOpen()).toBe(false);
    expect(outside.defaultPrevented).toBe(true);
  });

  it("Alt+ArrowDown opens and Alt+ArrowUp closes", () => {
    const view = harness();
    const openKey = press(view.input, "ArrowDown", { altKey: true });
    expect(openKey.defaultPrevented).toBe(true);
    expect(view.isOpen()).toBe(true);
    expect(view.listbox.activeValue()).toBe("ada");
    const closeKey = press(view.input, "ArrowUp", { altKey: true });
    expect(closeKey.defaultPrevented).toBe(true);
    expect(view.isOpen()).toBe(false);
  });


  it("the selected label is display text, so reopening starts unfiltered", () => {
    const view = harness();

    press(view.input, "ArrowDown");
    const rowsBefore = view.rows().length;
    press(view.input, "Enter");
    expect(view.input.value).toBe("Ada Lovelace");
    expect(view.filter.query()).toBe("");

    press(view.input, "ArrowDown");
    expect(view.rows()).toHaveLength(rowsBefore);
    expect(view.rows().map((row) => row.textContent)).toContain("Grace Hopper");
  });

  it("editing the selected label turns the field back into a query", () => {
    const view = harness();

    press(view.input, "ArrowDown");
    press(view.input, "Enter");
    view.input.value = "Ada";
    view.input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(view.filter.query()).toBe("Ada");
    expect(view.rows().map((row) => row.textContent)).toEqual(["Ada Lovelace"]);
  });

  it("Escape abandons the draft and restores the selected label", () => {
    const view = harness();

    press(view.input, "ArrowDown");
    press(view.input, "Enter");
    view.input.value = "gr";
    view.input.dispatchEvent(new Event("input", { bubbles: true }));
    press(view.input, "Escape");

    expect(view.input.value).toBe("Ada Lovelace");
    expect(view.filter.query()).toBe("");
    expect(view.rows().map((row) => row.textContent)).toContain("Katherine Johnson");
  });

  it("create-row text rejects empty, duplicate labels and exact values", () => {
    expect(comboboxCreateText("  New person  ", people)).toBe("New person");
    expect(comboboxCreateText("   ", people)).toBe("");
    expect(comboboxCreateText("ada", people)).toBe("");
    expect(comboboxCreateText("ada lovelace", people)).toBe("");
  });

  it("dispose removes input key and input wiring", () => {
    const view = harness();
    view.inputKeys.dispose();
    const arrow = press(view.input, "ArrowDown");
    expect(arrow.defaultPrevented).toBe(false);
    expect(view.isOpen()).toBe(false);
  });
});
