// Property-based regression tests for historical @bevelo/web fixes.

import { flush } from "@bevelo/core";
import type { ChangeDetails, ListboxOption } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { forall, gen } from "../../../scripts/lib/verify-kit";
import * as elements from "../src/elements";
import * as packageRoot from "../src/index";
import { UiButtonElement } from "../src/elements/button";
import { UiSliderElement } from "../src/elements/slider";
import { UiToastElement } from "../src/elements/toast";
import type { UiAccordionElement } from "../src/elements/accordion";
import type { UiCheckboxElement } from "../src/elements/checkbox";
import type { UiCollapsibleElement } from "../src/elements/collapsible";
import type { ComboboxElementApi, UiComboboxElement, UiComboboxRootElement } from "../src/elements/combobox";
import type { UiDrawerElement } from "../src/elements/drawer";
import type { UiRatingElement } from "../src/elements/rating";
import type { UiSegmentedControlElement } from "../src/elements/segmented-control";
import type { UiSelectElement } from "../src/elements/select";
import type { UiSwitchElement } from "../src/elements/switch";
import type { UiTabsElement } from "../src/elements/tabs";
import type { UiToggleElement } from "../src/elements/toggle";

function cleanupDom(): void {
  document.body.innerHTML = "";
  for (const node of document.querySelectorAll("[data-portal]")) node.remove();
}

afterEach(cleanupDom);

const textOfIds = (ids: string | null): string =>
  (ids ?? "")
    .split(" ")
    .filter((id) => id !== "")
    .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
    .join(" ");

function nameOf(element: Element): string {
  return textOfIds(element.getAttribute("aria-labelledby")) || (element.getAttribute("aria-label") ?? "");
}

describe("@bevelo/web historical fix regressions (PBT)", () => {
  it("187b2045/b4faefae: cancel() in onChange/onOpenChange preserves state across Accordion, Collapsible, Tabs, Select, Checkbox, Switch, Toggle", () => {
    forall(
      gen.record({
        initialIdx: gen.int(0, 2),
        targetIdx: gen.int(0, 2),
        cancel: gen.bool(),
      }),
      ({ initialIdx, targetIdx, cancel }) => {
        const items = [
          { value: "a", label: "Alpha", content: ["Alpha body"] },
          { value: "b", label: "Beta", content: ["Beta body"] },
          { value: "c", label: "Gamma", content: ["Gamma body"] },
        ];
        const initialVal = items[initialIdx]!.value;

        // Tabs
        const tabs = document.createElement("bevelo-tabs") as InstanceType<typeof UiTabsElement> & {
          items: unknown;
          changeDetails: boolean;
          onChange?: (value: string, details: ChangeDetails) => void;
        };
        tabs.items = items;
        tabs.defaultValue = initialVal;
        tabs.changeDetails = true;
        tabs.onChange = (_next, details) => {
          if (cancel) details.cancel();
        };
        document.body.append(tabs);
        flush();
        tabs.querySelectorAll<HTMLButtonElement>('[data-part="tab"]')[targetIdx]!.click();
        flush();
        const selectedTab = tabs.querySelector<HTMLElement>('[data-part="tab"][aria-selected="true"]');
        expect(selectedTab?.textContent?.trim()).toBe(cancel ? items[initialIdx]!.label : items[targetIdx]!.label);
        cleanupDom();

        // Accordion
        const acc = document.createElement("bevelo-accordion") as InstanceType<typeof UiAccordionElement> & {
          items: unknown;
          defaultValue: string[];
          changeDetails: boolean;
          onChange?: (value: string[], details: ChangeDetails) => void;
        };
        acc.items = items;
        acc.defaultValue = [initialVal];
        acc.changeDetails = true;
        acc.onChange = (_next, details) => {
          if (cancel) details.cancel();
        };
        document.body.append(acc);
        flush();
        acc.querySelectorAll<HTMLButtonElement>('[data-part="trigger"]')[targetIdx]!.click();
        flush();
        const expanded = [...acc.querySelectorAll<HTMLElement>('[data-part="trigger"]')].map(
          (el) => el.getAttribute("aria-expanded") === "true",
        );
        if (cancel) {
          expect(expanded[initialIdx]).toBe(true);
          if (targetIdx !== initialIdx) expect(expanded[targetIdx]).toBe(false);
        } else if (targetIdx !== initialIdx) {
          expect(expanded[targetIdx]).toBe(true);
        }
        cleanupDom();

        // Collapsible
        const col = document.createElement("bevelo-collapsible") as InstanceType<typeof UiCollapsibleElement> & {
          defaultOpen: boolean;
          changeDetails: boolean;
          onOpenChange?: (open: boolean, details: ChangeDetails) => void;
        };
        const startOpen = initialIdx % 2 === 0;
        col.setAttribute("label", "More");
        col.defaultOpen = startOpen;
        col.changeDetails = true;
        col.onOpenChange = (_next, details) => {
          if (cancel) details.cancel();
        };
        document.body.append(col);
        flush();
        col.querySelector<HTMLButtonElement>('[data-part="trigger"]')!.click();
        flush();
        expect(col.api.isOpen()).toBe(cancel ? startOpen : !startOpen);
        cleanupDom();
      },
      { runs: 15, seed: 0x8101 },
    );

    forall(
      gen.record({
        startOn: gen.bool(),
        cancel: gen.bool(),
      }),
      ({ startOn, cancel }) => {
        // Checkbox
        const cb = document.createElement("bevelo-checkbox") as InstanceType<typeof UiCheckboxElement> & {
          onChange?: (checked: boolean, details: ChangeDetails) => void;
        };
        cb.setAttribute("label", "Accept");
        if (startOn) cb.setAttribute("default-checked", "");
        cb.onChange = (_next, details) => {
          if (cancel) details.cancel();
        };
        document.body.append(cb);
        flush();
        cb.querySelector<HTMLElement>('[role="checkbox"], input[type="checkbox"]')!.click();
        flush();
        const cbEl = cb.querySelector<HTMLElement>('[role="checkbox"], input[type="checkbox"]')!;
        const cbChecked =
          cbEl instanceof HTMLInputElement ? cbEl.checked : cbEl.getAttribute("aria-checked") === "true";
        expect(cbChecked).toBe(cancel ? startOn : !startOn);
        cleanupDom();

        // Switch
        const sw = document.createElement("bevelo-switch") as InstanceType<typeof UiSwitchElement> & {
          onChange?: (checked: boolean, details: ChangeDetails) => void;
        };
        sw.setAttribute("label", "Notify");
        if (startOn) sw.setAttribute("default-checked", "");
        sw.onChange = (_next, details) => {
          if (cancel) details.cancel();
        };
        document.body.append(sw);
        flush();
        sw.querySelector<HTMLElement>('[role="switch"]')!.click();
        flush();
        expect(sw.querySelector('[role="switch"]')?.getAttribute("aria-checked")).toBe(
          String(cancel ? startOn : !startOn),
        );
        cleanupDom();

        // Toggle
        const tg = document.createElement("bevelo-toggle") as InstanceType<typeof UiToggleElement> & {
          onChange?: (pressed: boolean, details: ChangeDetails) => void;
        };
        tg.setAttribute("label", "Bold");
        if (startOn) tg.setAttribute("default-pressed", "");
        tg.onChange = (_next, details) => {
          if (cancel) details.cancel();
        };
        document.body.append(tg);
        flush();
        tg.querySelector<HTMLButtonElement>("button")!.click();
        flush();
        expect(tg.querySelector("button")?.getAttribute("aria-pressed")).toBe(
          String(cancel ? startOn : !startOn),
        );
        cleanupDom();

        // Select
        const sel = document.createElement("bevelo-select") as InstanceType<typeof UiSelectElement> & {
          options: ListboxOption[];
          onChange?: (value: unknown, details: ChangeDetails) => void;
        };
        sel.setAttribute("label", "Pick");
        sel.options = [
          { value: "a", label: "A" },
          { value: "b", label: "B" },
        ];
        sel.setAttribute("default-value", startOn ? "a" : "b");
        sel.onChange = (_next, details) => {
          if (cancel) details.cancel();
        };
        document.body.append(sel);
        flush();
        sel.api.select(startOn ? "b" : "a");
        flush();
        expect(sel.api.getValue()).toBe(cancel ? (startOn ? "a" : "b") : (startOn ? "b" : "a"));
        cleanupDom();
      },
      { runs: 15, seed: 0x8102 },
    );
  });

  it("ec8f55ff: bevelo-field wires aria-labelledby and aria-describedby to nested controls", () => {
    const two = [
      { value: "a", label: "A" },
      { value: "b", label: "B" },
    ];
    forall(
      gen.record({
        kind: gen.pick(["slider", "number-input", "textarea", "listbox", "segmented-control", "radio"] as const),
        label: gen.string("Abcdef0123", 2, 16),
        hint: gen.oneOf(gen.constant(undefined), gen.string("HintText01", 2, 14)),
      }),
      ({ kind, label, hint }) => {
        const field = document.createElement("bevelo-field");
        field.setAttribute("label", label);
        if (hint !== undefined) field.setAttribute("hint", hint);

        const tagMap = {
          slider: "bevelo-slider",
          "number-input": "bevelo-number-input",
          textarea: "bevelo-textarea",
          listbox: "bevelo-listbox",
          "segmented-control": "bevelo-segmented-control",
          radio: "bevelo-radio",
        } as const;
        const control = document.createElement(tagMap[kind]) as HTMLElement & Record<string, unknown>;
        if (kind === "listbox") {
          control.setAttribute("multiple", "");
          control.options = two;
        } else if (kind === "segmented-control" || kind === "radio") {
          control.setAttribute("default-value", "a");
          control.items = two;
        } else if (kind === "slider") {
          control.setAttribute("default-value", "50");
        } else if (kind === "number-input") {
          control.setAttribute("default-value", "1");
        }
        field.append(control);
        document.body.append(field);
        flush();

        const selectorMap = {
          slider: 'input[type="range"]',
          "number-input": '[data-slot="number-input-control"]',
          textarea: "textarea",
          listbox: '[role="listbox"]',
          "segmented-control": '[data-slot="segmented-control"]',
          radio: '[role="radiogroup"]',
        } as const;
        const inner = field.querySelector(selectorMap[kind])!;
        expect(inner).not.toBeNull();
        expect(nameOf(inner)).toBe(label.trim());
        if (hint !== undefined) {
          expect(textOfIds(inner.getAttribute("aria-describedby"))).toBe(hint.trim());
        }
        cleanupDom();
      },
      { runs: 15, seed: 0x8103 },
    );
  });

  it("5ebe2c30: bevelo-drawer defaults to bottom edge and respects explicit side", () => {
    forall(
      gen.record({
        side: gen.pick([undefined, "bottom", "top", "left", "right"] as const),
        label: gen.string("DrawerLabel", 2, 12),
      }),
      ({ side, label }) => {
        const drawer = document.createElement("bevelo-drawer") as InstanceType<typeof UiDrawerElement>;
        drawer.setAttribute("label", label);
        drawer.setAttribute("default-open", "");
        if (side !== undefined) drawer.setAttribute("side", side);
        document.body.append(drawer);
        flush();

        const root = document.querySelector<HTMLElement>('[data-portal="bevelo-drawer"] [role="dialog"]');
        expect(root).not.toBeNull();
        expect(root?.getAttribute("data-side")).toBe(side ?? "bottom");
        cleanupDom();
      },
      { runs: 15, seed: 0x8104 },
    );
  });

  it("91314068: bevelo-segmented-control reports ChangeDetails reason and bevelo-rating clamps to [0, max]", () => {
    forall(
      gen.record({
        initialIdx: gen.int(0, 2),
        targetIdx: gen.int(0, 2),
        max: gen.int(3, 8),
        targetRating: gen.int(-2, 12),
      }),
      ({ initialIdx, targetIdx, max, targetRating }) => {
        const items = [
          { value: "day", label: "Day" },
          { value: "week", label: "Week" },
          { value: "month", label: "Month" },
        ];
        const seg = document.createElement("bevelo-segmented-control") as InstanceType<typeof UiSegmentedControlElement> & {
          items: unknown;
        };
        seg.items = items;
        seg.setAttribute("default-value", items[initialIdx]!.value);
        const events: unknown[] = [];
        seg.addEventListener("bevelo-change", (e) => events.push((e as CustomEvent).detail));
        document.body.append(seg);
        flush();

        seg.querySelectorAll<HTMLElement>('[data-part="control-item"]')[targetIdx]!.click();
        flush();
        const checked = seg.querySelector<HTMLElement>('[data-part="control-item"][aria-checked="true"]');
        expect(checked?.textContent?.trim()).toBe(items[targetIdx]!.label);
        if (targetIdx !== initialIdx) {
          expect(events).toHaveLength(1);
          const detail = events[0] as [string, string];
          expect(detail[0]).toBe(items[targetIdx]!.value);
          expect(typeof detail[1]).toBe("string");
        }
        cleanupDom();

        const rating = document.createElement("bevelo-rating") as InstanceType<typeof UiRatingElement> & {
          max: number;
          api: { setValue(v: number | null): void; getValue(): number };
        };
        rating.max = max;
        document.body.append(rating);
        flush();
        rating.api.setValue(targetRating);
        flush();
        expect(rating.api.getValue()).toBe(Math.max(0, Math.min(max, targetRating)));
        cleanupDom();
      },
      { runs: 15, seed: 0x8105 },
    );
  });

  it("elements/combobox & elements/select: filtering, active highlight, and selection invariants", () => {
    const options: ListboxOption[] = [
      { value: "apple", label: "Apple" },
      { value: "apricot", label: "Apricot" },
      { value: "banana", label: "Banana", disabled: true },
      { value: "cherry", label: "Cherry" },
    ];
    forall(
      gen.record({
        queries: gen.array(gen.pick(["", "ap", "ch", "ban", "zzz"] as const), 1, 5),
        pickValue: gen.pick(["apple", "apricot", "cherry"] as const),
      }),
      ({ queries, pickValue }) => {
        // UiComboboxElement
        const cb = document.createElement("bevelo-combobox") as Omit<InstanceType<typeof UiComboboxElement>, "api"> & {
          options: ListboxOption[];
          api: ComboboxElementApi;
        };
        cb.setAttribute("label", "Fruit");
        cb.options = options;
        document.body.append(cb);
        flush();

        for (const q of queries) {
          cb.api.setQuery(q);
          flush();
          const input = cb.querySelector<HTMLInputElement>("input")!;
          expect(input.getAttribute("aria-expanded")).toBe("true");
        }
        cb.api.setValue(pickValue);
        flush();
        expect(cb.api.getValue()).toBe(pickValue);
        cb.api.setValue(null);
        flush();
        expect(cb.api.getValue()).toBeUndefined();
        cleanupDom();

        // UiComboboxRootElement (composed)
        const root = document.createElement("bevelo-combobox-root") as UiComboboxRootElement;
        root.setAttribute("label", "Fruit");
        root.setAttribute("multiple", "");
        root.setAttribute("max-selected", "2");
        root.innerHTML = `
          <input data-part="input" />
          <div data-part="content">
            <div data-part="list">
              <div data-part="option" data-value="apple"><span data-part="label">Apple</span></div>
              <div data-part="option" data-value="banana" data-disabled><span data-part="label">Banana</span></div>
              <div data-part="option" data-value="cherry"><span data-part="label">Cherry</span></div>
            </div>
          </div>`;
        document.body.append(root);
        flush();
        const rootInput = root.querySelector<HTMLInputElement>('[data-part="input"]')!;
        for (const q of queries) {
          rootInput.value = q;
          rootInput.dispatchEvent(new Event("input", { bubbles: true }));
          flush();
          const visible = [...root.querySelectorAll<HTMLElement>('[data-part="option"]')].filter((el) => !el.hidden);
          if (q === "zzz") expect(visible).toHaveLength(0);
          else if (q === "ap") expect(visible.map((el) => el.dataset.value)).toEqual(["apple"]);
        }
        cleanupDom();

        // UiSelectElement
        const sel = document.createElement("bevelo-select") as InstanceType<typeof UiSelectElement> & {
          options: ListboxOption[];
        };
        sel.setAttribute("label", "Fruit");
        sel.setAttribute("searchable", "");
        sel.options = options;
        document.body.append(sel);
        flush();
        sel.api.open();
        flush();
        const search = document.querySelector<HTMLInputElement>('[data-slot="select-content"] input')!;
        for (const q of queries) {
          search.value = q;
          search.dispatchEvent(new Event("input", { bubbles: true }));
          flush();
          expect(sel.api.isOpen()).toBe(true);
        }
        sel.api.select("banana"); // disabled
        flush();
        expect(sel.api.getValue()).not.toBe("banana");
        sel.api.select(pickValue);
        flush();
        expect(sel.api.getValue()).toBe(pickValue);
        cleanupDom();
      },
      { runs: 12, seed: 0x8106 },
    );
  });
});

describe("historical fix regressions (property-based)", () => {
  it("7695a08a: bevelo-trigger-menu api.focus() lands on the trigger button after any open and close sequence", () => {
    forall(
      gen.array(gen.bool(), 0, 6),
      (steps) => {
        const menu = document.createElement("bevelo-trigger-menu") as unknown as HTMLElement & {
          triggerLabel: string;
          items: unknown;
          api: { open(): void; close(): void; focus(): void; isOpen(): boolean };
        };
        menu.triggerLabel = "Actions";
        menu.items = [{ id: "copy", label: "Copy" }];
        document.body.append(menu);
        flush();
        for (const open of steps) {
          if (open) menu.api.open();
          else menu.api.close();
          flush();
        }
        menu.api.focus();
        expect(document.activeElement).toBe(menu.querySelector("button"));
        cleanupDom();
      },
      { runs: 30, seed: 0x7695 },
    );
  });

  it("74d7b6ac: the root entry exports the combobox root element class", () => {
    expect(typeof packageRoot.UiComboboxRootElement).toBe("function");
  });

  it("e0026fe6: the regenerated bindings list button variant and slider name, and the toast reports its action", () => {
    expect([...UiButtonElement.observedAttributes]).toContain("variant");
    expect([...UiSliderElement.observedAttributes]).toContain("name");
    expect(UiToastElement.events).toEqual({ onDismiss: "bevelo-dismiss", onAction: "bevelo-action" });
  });

  it("ef3187cc: every Ui*Element class in the elements barrel is the same export on the root entry", () => {
    const names = Object.keys(elements).filter((name) => /^Ui.+Element$/u.test(name));
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      expect((packageRoot as Record<string, unknown>)[name]).toBe((elements as Record<string, unknown>)[name]);
    }
  });
});
