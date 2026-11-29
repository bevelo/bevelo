import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  filterSuggestions,
  tokenIdFor,
  tokenInputPrimitive,
} from "../src/primitives/token-input";
import type { PrimitiveToken } from "../src/primitives/token-input";

// The token field's contract without a view: the host-owned token list, the
// suggestion listbox transitions, the commit/remove rules and the chip roving.

type Instance = ReturnType<typeof tokenInputPrimitive>;

const click = () => new Event("click");
const pointerdown = () => new Event("pointerdown");

afterEach(() => {
  document.body.innerHTML = "";
});

const tokens: readonly PrimitiveToken[] = [
  { id: "a", label: "Alpha" },
  { id: "b", label: "Beta" },
];

const chips = (instance: Instance): HTMLElement[] => {
  const root = document.createElement("div");
  for (let index = 0; index < 8; index += 1) {
    const part = instance.part("input-token", { index });
    if (part === undefined) {
      break;
    }
    const chip = document.createElement("span");
    chip.setAttribute("data-token", "");
    chip.setAttribute("data-token-id", String(part.attrs["data-token-id"]));
    chip.tabIndex = Number(part.attrs["tabindex"] ?? -1);
    root.append(chip);
  }
  document.body.append(root);
  return [...root.querySelectorAll<HTMLElement>("[data-token]")];
};

describe("token helpers", () => {
  it("filters by a case-insensitive substring and matches nothing on empty", () => {
    expect(filterSuggestions(["Apple", "Apricot", "Banana"], "ap")).toEqual(["Apple", "Apricot"]);
    expect(filterSuggestions(["Apple", "Banana"], "AN")).toEqual(["Banana"]);
    expect(filterSuggestions(["Apple"], "")).toEqual([]);
    expect(filterSuggestions(["Apple"], "  ")).toEqual([]);
  });

  it("derives a unique id from a label", () => {
    expect(tokenIdFor([], "New York")).toBe("new-york");
    expect(tokenIdFor([{ id: "new-york", label: "New York" }], "New York")).toBe("new-york-2");
    expect(tokenIdFor([], "!!!")).toBe("token");
  });
});

describe("token-input primitive rendering", () => {
  it("renders a labelled group with chips and one input", () => {
    const field = tokenInputPrimitive({ tokens });
    expect(field.part("root")?.tag).toBe("div");
    expect(field.part("root")?.attrs["role"]).toBe("group");
    expect(field.part("root")?.attrs["data-slot"]).toBe("token-input");
    expect(field.part("root")?.attrs["data-part"]).toBe("input");
    expect(field.part("root")?.attrs["aria-label"]).toBe("Tokens");
    expect(field.part("input")?.attrs).toEqual(field.part("root")?.attrs);
    const chip = field.part("input-token", { index: 0 });
    expect(chip?.tag).toBe("span");
    expect(chip?.attrs["data-token"]).toBe("");
    expect(chip?.attrs["data-token-id"]).toBe("a");
    expect(chip?.attrs["data-slot"]).toBe("token-input-token");
    expect(chip?.attrs["data-part"]).toBe("input-token");
    const remove = field.part("input-token-remove", { index: 1 });
    expect(remove?.tag).toBe("button");
    expect(remove?.attrs["aria-label"]).toBe("Remove Beta");
    expect(remove?.attrs["tabindex"]).toBe(-1);
    expect(remove?.attrs["data-remove"]).toBe("");
    const input = field.part("input-editor");
    expect(input?.tag).toBe("input");
    expect(input?.attrs["type"]).toBe("text");
    expect(input?.attrs["data-field"]).toBe("");
    expect(input?.attrs["value"]).toBe("");
    expect(input?.attrs["aria-label"]).toBe("Tokens");
    // No suggestions: not a combobox and no listbox.
    expect(input?.attrs["role"]).toBeUndefined();
    expect(field.part("listbox")).toBeUndefined();
    expect(field.part("option", { index: 0 })).toBeUndefined();
    field.dispose();
  });

  it("becomes a combobox with a listbox when suggestions exist", () => {
    const field = tokenInputPrimitive({ suggestions: ["Apple", "Apricot"], label: "Teams" });
    const input = field.part("input-editor");
    expect(input?.attrs["role"]).toBe("combobox");
    expect(input?.attrs["aria-expanded"]).toBe("false");
    expect(input?.attrs["aria-autocomplete"]).toBe("list");
    expect(input?.attrs["aria-controls"]).toBeUndefined();
    expect(field.part("root")?.attrs["aria-label"]).toBe("Teams");

    field.api.setInput("app");
    expect(field.api.isOpen()).toBe(true);
    const listbox = field.part("listbox");
    expect(listbox?.tag).toBe("ul");
    expect(listbox?.attrs["role"]).toBe("listbox");
    expect(listbox?.attrs["aria-label"]).toBe("Teams suggestions");
    expect(listbox?.attrs["data-state"]).toBe("open");
    const reopened = field.part("input-editor");
    expect(reopened?.attrs["aria-expanded"]).toBe("true");
    expect(reopened?.attrs["aria-controls"]).toBe(listbox?.attrs["id"]);
    expect(field.part("option", { index: 0 })?.attrs["role"]).toBe("option");
    expect(field.part("option", { index: 0 })?.attrs["id"]).toBe(`${listbox?.attrs["id"]}-0`);
    expect(field.part("option", { index: 1 })).toBeUndefined();
    field.dispose();
  });

  it("gives each instance its own listbox id, or the adapter's seed", () => {
    const a = tokenInputPrimitive({ suggestions: ["Apple"] });
    const b = tokenInputPrimitive({ suggestions: ["Apple"] });
    a.api.setInput("a");
    b.api.setInput("a");
    expect(a.api.listboxId()).not.toBe(b.api.listboxId());
    const seeded = tokenInputPrimitive({ suggestions: ["Apple"], idSeed: "r7" });
    expect(seeded.api.listboxId()).toBe("ui-token-listbox-r7");
    a.dispose();
    b.dispose();
    seeded.dispose();
  });
});

describe("token-input primitive committing", () => {
  const keydownOn = (instance: Instance, key: string) => {
    const input = document.createElement("input");
    document.body.append(input);
    const handler = instance.part("input-editor")?.on["keydown"];
    input.addEventListener("keydown", (event) => handler?.(event));
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    input.dispatchEvent(event);
    return event;
  };

  it("commits typed text on Enter and clears the input", () => {
    const onChange = vi.fn();
    const onInput = vi.fn();
    const onQueryChange = vi.fn();
    const field = tokenInputPrimitive({ onChange, onInput, onQueryChange });
    field.api.setInput("Beta");
    expect(onInput).toHaveBeenLastCalledWith("Beta");
    expect(onQueryChange).toHaveBeenLastCalledWith("Beta");
    keydownOn(field, "Enter");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith([{ id: "beta", label: "Beta" }]);
    expect(onInput).toHaveBeenLastCalledWith("");
    expect(field.api.inputValue()).toBe("");
    field.dispose();
  });

  it("commits on a comma and trims the text", () => {
    const onChange = vi.fn();
    const field = tokenInputPrimitive({ onChange });
    field.api.setInput("  Gamma  ");
    keydownOn(field, ",");
    expect(onChange).toHaveBeenCalledWith([{ id: "gamma", label: "Gamma" }]);
    field.dispose();
  });

  it("does nothing for empty text and ignores a duplicate label", () => {
    const onChange = vi.fn();
    const empty = tokenInputPrimitive({ onChange });
    keydownOn(empty, "Enter");
    keydownOn(empty, ",");
    expect(onChange).not.toHaveBeenCalled();

    const duplicate = tokenInputPrimitive({ tokens: [{ id: "alpha", label: "Alpha" }], onChange });
    duplicate.api.setInput("  alpha  ");
    keydownOn(duplicate, "Enter");
    expect(onChange).not.toHaveBeenCalled();
    empty.dispose();
    duplicate.dispose();
  });

  it("commits the highlighted suggestion on Enter", () => {
    const onChange = vi.fn();
    const field = tokenInputPrimitive({ suggestions: ["Apple", "Apricot"], onChange });
    field.api.setInput("ap");
    field.api.next();
    expect(field.api.activeIndex()).toBe(0);
    keydownOn(field, "Enter");
    expect(onChange).toHaveBeenCalledWith([{ id: "apple", label: "Apple" }]);
    field.dispose();
  });

  it("commits a suggestion on a pointer press", () => {
    const onChange = vi.fn();
    const field = tokenInputPrimitive({ suggestions: ["Apple", "Banana"], onChange });
    field.api.setInput("ban");
    field.part("option", { index: 0 })?.on["pointerdown"]?.(pointerdown());
    expect(onChange).toHaveBeenCalledWith([{ id: "banana", label: "Banana" }]);
    field.dispose();
  });

  it("folds onTokensChange and onInputValueChange onto the canonical names", () => {
    const onTokensChange = vi.fn();
    const onInputValueChange = vi.fn();
    const field = tokenInputPrimitive({ onTokensChange, onInputValueChange });
    field.api.setInput("Delta");
    expect(onInputValueChange).toHaveBeenCalledWith("Delta");
    field.api.add("Delta");
    expect(onTokensChange).toHaveBeenCalledWith([{ id: "delta", label: "Delta" }]);
    field.dispose();
  });
});

describe("token-input primitive removing", () => {
  it("removes the last token on Backspace in an empty input", () => {
    const onChange = vi.fn();
    const field = tokenInputPrimitive({ tokens, onChange });
    const input = document.createElement("input");
    const handler = field.part("input-editor")?.on["keydown"];
    input.addEventListener("keydown", (event) => handler?.(event));
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true }),
    );
    expect(onChange).toHaveBeenCalledWith([{ id: "a", label: "Alpha" }]);
    field.dispose();
  });

  it("keeps the tokens when Backspace has text to delete", () => {
    const onChange = vi.fn();
    const field = tokenInputPrimitive({ tokens, onChange });
    field.api.setInput("Alp");
    const input = document.createElement("input");
    const handler = field.part("input-editor")?.on["keydown"];
    input.addEventListener("keydown", (event) => handler?.(event));
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true }),
    );
    expect(onChange).not.toHaveBeenCalled();
    field.dispose();
  });

  it("removes a token from its remove button", () => {
    const onChange = vi.fn();
    const field = tokenInputPrimitive({ tokens, onChange });
    field.part("input-token-remove", { index: 0 })?.on["click"]?.(click());
    expect(onChange).toHaveBeenCalledWith([{ id: "b", label: "Beta" }]);
    field.dispose();
  });

  it("removes the chip a Delete or Backspace key happened in", () => {
    const onChange = vi.fn();
    const field = tokenInputPrimitive({ tokens, onChange });
    const [first] = chips(field);
    if (!first) {
      throw new Error("no chip");
    }
    const handler = field.part("input-token", { index: 0 })?.on["keydown"];
    first.addEventListener("keydown", (event) => handler?.(event));
    first.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true }),
    );
    expect(onChange).toHaveBeenCalledWith([{ id: "b", label: "Beta" }]);
    field.dispose();
  });
});

describe("token-input primitive listbox navigation", () => {
  it("wraps the highlight with next and prev and exposes the activedescendant", () => {
    const field = tokenInputPrimitive({ suggestions: ["Apple", "Apricot", "Banana"] });
    field.api.setInput("a");
    const id = field.api.listboxId();
    field.api.next();
    expect(field.api.activeIndex()).toBe(0);
    expect(field.part("input-editor")?.attrs["aria-activedescendant"]).toBe(`${id}-0`);
    expect(field.part("option", { index: 0 })?.attrs["aria-selected"]).toBe("true");
    field.api.next();
    expect(field.api.activeIndex()).toBe(1);
    field.api.prev();
    expect(field.api.activeIndex()).toBe(0);
    field.api.prev();
    expect(field.api.activeIndex()).toBe(2);
    expect(field.part("option", { index: 2 })?.attrs["aria-selected"]).toBe("true");
    field.dispose();
  });

  it("opens on focus with matches and closes on Escape and blur", () => {
    const field = tokenInputPrimitive({ suggestions: ["Apple", "Apricot"] });
    field.api.setInput("ap");
    field.api.close();
    expect(field.api.isOpen()).toBe(false);
    field.part("input-editor")?.on["focus"]?.(new Event("focus"));
    expect(field.api.isOpen()).toBe(true);
    field.api.next();
    expect(field.api.activeIndex()).toBe(0);
    field.part("input-editor")?.on["blur"]?.(new Event("blur"));
    expect(field.api.isOpen()).toBe(false);
    expect(field.api.activeIndex()).toBe(-1);

    field.api.setInput("ap");
    const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    field.part("input-editor")?.on["keydown"]?.(event);
    expect(event.defaultPrevented).toBe(true);
    expect(field.api.isOpen()).toBe(false);
    field.dispose();
  });

  it("opens on ArrowDown and moves with the arrows", () => {
    const field = tokenInputPrimitive({ suggestions: ["Apple", "Apricot"] });
    field.api.setInput("ap");
    field.api.close();
    const down = new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true });
    field.part("input-editor")?.on["keydown"]?.(down);
    expect(field.api.isOpen()).toBe(true);
    field.part("input-editor")?.on["keydown"]?.(down);
    expect(field.api.activeIndex()).toBe(0);
    field.dispose();
  });
});

describe("token-input primitive chips roving", () => {
  it("keeps exactly one tab stop and moves it, clamping at the ends", () => {
    const field = tokenInputPrimitive({ tokens: [...tokens, { id: "c", label: "Gamma" }] });
    expect(field.get().focusId).toBe("a");
    expect(field.part("input-token", { index: 0 })?.attrs["tabindex"]).toBe(0);
    expect(field.part("input-token", { index: 1 })?.attrs["tabindex"]).toBe(-1);
    field.api.stepFocus(1);
    expect(field.part("input-token", { index: 1 })?.attrs["tabindex"]).toBe(0);
    field.api.edgeFocus("last");
    expect(field.part("input-token", { index: 2 })?.attrs["tabindex"]).toBe(0);
    field.api.stepFocus(1);
    expect(field.get().focusId).toBe("c");
    field.api.edgeFocus("first");
    expect(field.get().focusId).toBe("a");
    field.api.stepFocus(-1);
    expect(field.get().focusId).toBe("a");
    field.dispose();
  });

  it("takes the tab stop from a chip focus and falls back when the chip goes", () => {
    const field = tokenInputPrimitive({ tokens });
    field.part("input-token", { index: 1 })?.on["focus"]?.(new Event("focus"));
    expect(field.get().focusId).toBe("b");
    field.update({ tokens: [{ id: "a", label: "Alpha" }] });
    expect(field.get().focusId).toBe("a");
    field.update({ tokens: [] });
    expect(field.get().focusId).toBe("");
    field.dispose();
  });

  it("moves the chip tab stop from the chip keydown", () => {
    const field = tokenInputPrimitive({ tokens: [...tokens, { id: "c", label: "Gamma" }] });
    const [first] = chips(field);
    if (!first) {
      throw new Error("no chip");
    }
    const handler = field.part("input-token", { index: 0 })?.on["keydown"];
    first.addEventListener("keydown", (event) => handler?.(event));
    first.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
    );
    expect(field.get().focusId).toBe("b");
    first.dispatchEvent(
      new KeyboardEvent("keydown", { key: "End", bubbles: true, cancelable: true }),
    );
    expect(field.get().focusId).toBe("c");
    field.dispose();
  });
});

describe("token-input primitive controlled and disabled", () => {
  it("follows a controlled input value and reports typing without writing it", () => {
    const onInput = vi.fn();
    const field = tokenInputPrimitive({ inputValue: "Al", onInput });
    expect(field.part("input-editor")?.attrs["value"]).toBe("Al");
    field.api.setInput("Alp");
    expect(onInput).toHaveBeenLastCalledWith("Alp");
    expect(field.get().inputValue).toBe("Al");
    field.update({ inputValue: "Alpha" });
    expect(field.part("input-editor")?.attrs["value"]).toBe("Alpha");
    field.dispose();
  });

  it("closes an open listbox when the suggestions stop matching", () => {
    const field = tokenInputPrimitive({ suggestions: ["Apple"] });
    field.api.setInput("app");
    expect(field.part("listbox")).toBeDefined();
    field.update({ suggestions: ["Banana"] });
    expect(field.part("listbox")).toBeUndefined();
    expect(field.part("input-editor")?.attrs["aria-expanded"]).toBe("false");
    field.dispose();
  });

  it("opens on creation when the initial text already matches", () => {
    const field = tokenInputPrimitive({ inputValue: "ap", suggestions: ["Apple"] });
    expect(field.api.isOpen()).toBe(true);
    expect(field.part("listbox")).toBeDefined();
    field.dispose();
  });

  it("refuses typing, adding and removing while disabled", () => {
    const onChange = vi.fn();
    const onInput = vi.fn();
    const field = tokenInputPrimitive({
      tokens: [{ id: "a", label: "Alpha" }],
      suggestions: ["Apple"],
      disabled: true,
      onChange,
      onInput,
    });
    expect(field.part("input-editor")?.attrs["disabled"]).toBe(true);
    expect(field.part("input-token-remove", { index: 0 })?.attrs["disabled"]).toBe(true);
    expect(field.part("input-token", { index: 0 })?.attrs["tabindex"]).toBe(-1);
    field.api.setInput("Beta");
    field.api.add("Beta");
    field.api.remove("a");
    field.api.open();
    field.part("input-token-remove", { index: 0 })?.on["click"]?.(click());
    expect(onChange).not.toHaveBeenCalled();
    expect(onInput).not.toHaveBeenCalled();
    expect(field.api.isOpen()).toBe(false);
    field.dispose();
  });

  it("closes an open list when the field becomes disabled", () => {
    const field = tokenInputPrimitive({ suggestions: ["Apple"] });
    field.api.setInput("app");
    expect(field.api.isOpen()).toBe(true);
    field.update({ disabled: true });
    expect(field.api.isOpen()).toBe(false);
    field.dispose();
  });
});
