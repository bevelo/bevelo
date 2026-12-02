// What a page can do with <bevelo-autocomplete> beyond the primitive's options:
// read-only, status, open control, looping, submit, grouped items, form
// association, highlight, the extended `api`, row rendering and the async
// loader, each driven through the DOM the way a reader would.

import { flush } from "@bevelo/core";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { UiAutocompleteElement } from "../src/elements/autocomplete";
import type { AutocompleteApi, AutocompleteOptionState, AutocompleteStatusState } from "../src/elements/autocomplete";
import { createAsyncOptionsLoader } from "../src/async-options";

type Host = InstanceType<typeof UiAutocompleteElement> & Record<string, unknown>;

const fruits = ["Apple", "Banana", "Cherry"];

function mount(setup: (element: Host) => void = () => {}, parent: HTMLElement = document.body): Host {
  const element = new UiAutocompleteElement() as Host;
  element.setAttribute("label", "Fruit");
  element.options = fruits;
  setup(element);
  parent.append(element);
  flush();
  return element;
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
});

const input = (): HTMLInputElement => document.querySelector<HTMLInputElement>('[data-part="input"]')!;
const popupOpen = (): boolean => document.querySelector('[data-part="popup"]')?.hasAttribute("hidden") === false;
const rowTexts = (): string[] => [...document.querySelectorAll('[role="option"]')].map((row) => row.textContent ?? "");
const activeRow = (): string | undefined =>
  document.querySelector('[role="option"][data-active]')?.textContent ?? undefined;

function press(key: string): void {
  input().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  flush();
}

function type(text: string): void {
  input().value = text;
  input().dispatchEvent(new Event("input", { bubbles: true }));
  flush();
}

async function settle(): Promise<void> {
  await Promise.resolve();
  flush();
}

function details(element: HTMLElement, name: string): unknown[] {
  const seen: unknown[] = [];
  element.addEventListener(name, (event) => seen.push((event as CustomEvent).detail));
  return seen;
}

describe("bevelo-autocomplete capabilities", () => {
  it("capability(autocomplete.read-only) keeps the popup shut, hides clear and commits nothing", async () => {
    const element = mount((host) => {
      host.setAttribute("default-value", "Apple");
      host.setAttribute("read-only", "");
      host.setAttribute("trigger", "");
    });
    const opens = details(element, "bevelo-open-change");
    const changes = details(element, "bevelo-change");
    expect(input().hasAttribute("readonly")).toBe(true);
    expect(input().value).toBe("Apple");
    expect(document.querySelector('[data-part="clear"]')).toBeNull();
    input().focus();
    press("ArrowDown");
    press("Enter");
    (document.querySelector('[data-part="trigger"]') as HTMLElement).click();
    await settle();
    expect(popupOpen()).toBe(false);
    expect(opens).toEqual([]);
    expect(changes).toEqual([]);
  });

  it("capability(autocomplete.status) drives loading from status and renders the status and empty content", async () => {
    const seen: AutocompleteStatusState[] = [];
    const element = mount((host) => {
      host.setAttribute("status", "loading");
      host.setAttribute("default-open", "");
      host.renderStatus = (state: AutocompleteStatusState) => {
        seen.push(state);
        return state.loading ? "Searching" : `${state.count} found`;
      };
      host.renderEmpty = (state: AutocompleteStatusState) => `Nothing for “${state.query}”`;
    });
    const region = (): Element | null => document.querySelector('div[role="status"][data-part="status"]');
    expect(region()?.textContent).toBe("Searching");
    expect(document.querySelector('[data-part="loading"]')).not.toBeNull();
    expect(document.querySelector('[role="listbox"]')).toBeNull();
    element.setAttribute("status", "ready");
    flush();
    expect(region()?.textContent).toBe("3 found");
    expect(seen.at(-1)).toEqual({ loading: false, count: 3, query: "", empty: false, status: "ready" });
    input().focus();
    type("zz");
    expect(document.querySelector('[data-part="empty"]')?.textContent).toBe("Nothing for “zz”");
    expect(region()?.textContent).toBe("0 found");
  });

  it("capability(autocomplete.open) reports every transition and follows a controlled open", async () => {
    const element = mount((host) => host.setAttribute("open", ""));
    element.removeAttribute("open");
    flush();
    const reports: unknown[] = [];
    element.addEventListener("bevelo-open-change", (event) => {
      const next = (event as CustomEvent<boolean>).detail;
      reports.push(next);
      element.toggleAttribute("open", next);
    });
    await settle();
    expect(popupOpen()).toBe(true);
    press("Escape");
    await settle();
    expect(reports).toEqual([false]);
    expect(popupOpen()).toBe(false);
    input().focus();
    await settle();
    expect(reports).toEqual([false, true]);
    expect(popupOpen()).toBe(true);
  });

  it("capability(autocomplete.open) restores a controlled open the host does not accept, and honours default-open", async () => {
    const element = mount((host) => host.setAttribute("open", ""));
    const reports = details(element, "bevelo-open-change");
    expect(popupOpen()).toBe(true);
    press("Escape");
    await settle();
    expect(reports).toEqual([false]);
    expect(popupOpen()).toBe(true);
    document.body.innerHTML = "";
    mount((host) => host.setAttribute("default-open", ""));
    expect(popupOpen()).toBe(true);
  });

  it("capability(autocomplete.loop) wraps ArrowDown from the last row to the first and ArrowUp back", () => {
    mount((host) => host.setAttribute("loop", ""));
    input().focus();
    press("ArrowDown");
    press("ArrowDown");
    press("ArrowDown");
    expect(activeRow()).toBe("Cherry");
    press("ArrowDown");
    expect(activeRow()).toBe("Apple");
    press("ArrowUp");
    expect(activeRow()).toBe("Cherry");
  });

  it("capability(autocomplete.submit) dispatches bevelo-submit after a choice, never for clear", () => {
    const element = mount((host) => host.setAttribute("submit-on-select", ""));
    const submits = details(element, "bevelo-submit");
    const changes = details(element, "bevelo-change");
    input().focus();
    flush();
    (document.querySelectorAll('[role="option"]')[1] as HTMLElement).click();
    flush();
    expect(changes.at(-1)).toBe("Banana");
    expect(submits).toEqual(["Banana"]);
    input().focus();
    press("ArrowDown");
    press("Enter");
    expect(submits).toEqual(["Banana", "Apple"]);
    (document.querySelector('[data-part="clear"]') as HTMLElement).click();
    flush();
    expect(changes.at(-1)).toBe("");
    expect(submits).toHaveLength(2);
  });

  it("capability(autocomplete.items) lays suggestions out in groups and separators, with emptyItems while blank", async () => {
    mount((host) => {
      host.items = [
        { type: "group", label: "Tree fruits", items: ["Apple", "Cherry"] },
        { type: "separator" },
        { type: "group", label: "Berries", items: ["Blueberry", "Strawberry"] },
        "Banana",
      ];
      host.emptyItems = [{ type: "group", label: "Recent", items: ["Cherry"] }];
    });
    input().focus();
    flush();
    expect(rowTexts()).toEqual(["Cherry"]);
    expect(document.querySelector('[role="group"] [data-part="label"]')?.textContent).toBe("Recent");
    type("berr");
    await settle();
    expect(rowTexts()).toEqual(["Blueberry", "Strawberry"]);
    type("a");
    await settle();
    const groups = [...document.querySelectorAll('[role="listbox"] > [role="group"]')];
    expect(groups.map((group) => group.querySelector('[data-part="label"]')?.textContent)).toEqual([
      "Tree fruits",
      "Berries",
    ]);
    const label = groups[0]!.querySelector('[data-part="label"][data-scope="group"]')!;
    expect(groups[0]!.getAttribute("aria-labelledby")).toBe(label.id);
    expect(document.querySelectorAll('[role="listbox"] > [role="separator"][data-part="separator"]')).toHaveLength(1);
    expect(rowTexts()).toEqual(["Apple", "Strawberry", "Banana"]);
    (document.querySelectorAll('[role="option"]')[2] as HTMLElement).click();
    flush();
    expect(input().value).toBe("Banana");
  });

  describe("form association", () => {
    const recorded = new WeakMap<object, { value?: unknown; validity?: ValidityStateFlags | undefined }>();
    beforeAll(() => {
      const proto = ElementInternals.prototype as unknown as Record<string, unknown>;
      proto["setFormValue"] = function (this: object, value: unknown) {
        recorded.set(this, { ...recorded.get(this), value });
      };
      proto["setValidity"] = function (this: object, validity?: ValidityStateFlags) {
        recorded.set(this, { ...recorded.get(this), validity });
      };
    });

    it("capability(autocomplete.form) submits the field's text under name and reports a missing required value", () => {
      const form = document.createElement("form");
      form.id = "order";
      document.body.append(form);
      const element = mount((host) => {
        host.setAttribute("name", "fruit");
        host.setAttribute("form", "order");
        host.setAttribute("required", "");
      });
      const internals = (element as unknown as { internals: object }).internals;
      expect(UiAutocompleteElement.formAssociated).toBe(true);
      expect(element.getAttribute("form")).toBe("order");
      expect(recorded.get(internals)?.validity).toEqual({ valueMissing: true });
      input().focus();
      type("Kiwi");
      expect(recorded.get(internals)?.value).toBe("Kiwi");
      expect(recorded.get(internals)?.validity).toEqual({});
    });
  });

  it("capability(autocomplete.highlight) dispatches bevelo-highlight with the active suggestion and its index", () => {
    const element = mount();
    const reports = details(element, "bevelo-highlight");
    input().focus();
    press("ArrowDown");
    press("ArrowDown");
    expect(reports).toEqual([
      ["Apple", { index: 0 }],
      ["Banana", { index: 1 }],
    ]);
    press("Escape");
    expect(reports.at(-1)).toEqual([undefined, { index: -1 }]);
  });

  it("capability(autocomplete.controller) adds focus to the element's api", () => {
    const element = mount();
    const changes = details(element, "bevelo-change");
    const api = element.api as AutocompleteApi;
    api.focus();
    expect(document.activeElement).toBe(input());
    api.setValue("Cherry");
    flush();
    expect(input().value).toBe("Cherry");
    expect(changes).toEqual(["Cherry"]);
    api.open();
    flush();
    expect(popupOpen()).toBe(true);
  });

  it("capability(autocomplete.custom-rendering) gives renderOption the match segments", () => {
    const seen: AutocompleteOptionState[] = [];
    mount((host) => {
      host.renderOption = (_option: string, state: AutocompleteOptionState) => {
        seen.push(state);
        return state.segments.map((segment) => {
          if (!segment.match) return segment.text;
          const mark = document.createElement("mark");
          mark.textContent = segment.text;
          return mark;
        });
      };
    });
    input().focus();
    type("an");
    expect(document.querySelector('[role="option"] mark')?.textContent).toBe("an");
    expect(rowTexts()).toEqual(["Banana"]);
    expect(seen.at(-1)).toMatchObject({
      option: "Banana",
      index: 0,
      segments: [
        { text: "B", match: false },
        { text: "an", match: true },
        { text: "ana", match: false },
      ],
    });
  });

  it("capability(autocomplete.async) feeds createAsyncOptionsLoader results through items, status and bevelo-input", async () => {
    vi.useFakeTimers();
    const cities = ["Berlin", "Boston", "Paris"];
    const load = vi.fn((query: string) =>
      Promise.resolve(cities.filter((city) => city.toLowerCase().startsWith(query.toLowerCase()))),
    );
    const element = mount((host) => {
      host.options = [];
      host.filter = () => true;
      host.renderStatus = (state: AutocompleteStatusState) => (state.loading ? "Searching" : `${state.count} cities`);
    });
    const loader = createAsyncOptionsLoader(load, {
      debounce: 200,
      onChange: (state) => {
        element.items = state.items as string[];
        element.setAttribute("status", state.status);
        flush();
      },
    });
    element.addEventListener("bevelo-input", (event) => loader.setQuery((event as CustomEvent).detail as string));
    expect(load).not.toHaveBeenCalled();
    input().focus();
    type("b");
    expect(document.querySelector('[data-part="status"]')?.textContent).toBe("Searching");
    await vi.advanceTimersByTimeAsync(200);
    expect(load).toHaveBeenCalledWith("b", expect.objectContaining({ page: 0 }));
    expect(rowTexts()).toEqual(["Berlin", "Boston"]);
    expect(document.querySelector('[data-part="status"]')?.textContent).toBe("2 cities");
    loader.dispose();
  });
});
