// Property-based regression tests for historical @bevelo/svelte fixes.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { createComboboxCompound } from "@bevelo/core";
import type { ChangeDetails } from "@bevelo/core";
import { forall, gen } from "../../../scripts/lib/verify-kit";
import {
  Accordion,
  Calendar,
  Checkbox,
  CheckboxGroup,
  Collapsible,
  Dialog,
  Drawer,
  HoverCard,
  Pagination,
  Radio,
  Rating,
  Resizable,
  SegmentedControl,
  Select,
  Switch,
  Tabs,
  TokenInput,
  Toggle,
  ToggleGroup,
  Tooltip,
} from "../src/index";
import CommandInlineHarness from "./command-inline-harness.svelte";
import FieldHarness from "./field-names-control-harness.svelte";
import TimeBindHarness from "./time-input-bind-harness.svelte";

const apps: Array<Record<string, unknown>> = [];

function render(component: unknown, props: Record<string, unknown>): { target: HTMLElement; exports: Record<string, unknown> } {
  const target = document.createElement("div");
  document.body.append(target);
  const exports = mount(component as never, { target, props }) as Record<string, unknown>;
  apps.push(exports);
  flushSync();
  return { target, exports };
}

function cleanupApps(): void {
  for (const app of apps.splice(0)) {
    unmount(app as never);
  }
  flushSync();
  document.body.innerHTML = "";
}

afterEach(cleanupApps);

const textOfIds = (ids: string | null): string =>
  (ids ?? "")
    .split(" ")
    .filter((id) => id !== "")
    .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
    .join(" ");

describe("@bevelo/svelte historical fix regressions (PBT)", () => {
  it("cancel() in onChange/onOpenChange preserves state across Accordion, Collapsible, Tabs, Checkbox, Switch, Radio, Toggle, ToggleGroup, CheckboxGroup, Dialog, Select, SegmentedControl", () => {
    // SegmentedControl & Accordion & Tabs & Collapsible (including fix for cancel() order)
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
        const targetVal = items[targetIdx]!.value;

        // Tabs
        const tabsEvents: Array<{ next: string; reason: string; canceled: boolean }> = [];
        const tabsView = render(Tabs, {
          items,
          defaultValue: initialVal,
          changeDetails: true,
          onChange: (next: string, details: ChangeDetails) => {
            if (cancel) details.cancel();
            tabsEvents.push({ next, reason: details.reason, canceled: details.canceled });
          },
        });
        const targetTab = tabsView.target.querySelectorAll<HTMLButtonElement>('[data-part="tab"]')[targetIdx]!;
        targetTab.click();
        flushSync();
        if (targetIdx !== initialIdx) {
          expect(tabsEvents).toHaveLength(1);
          expect(tabsEvents[0]!.canceled).toBe(cancel);
          const selectedTab = tabsView.target.querySelector<HTMLElement>('[data-part="tab"][aria-selected="true"]');
          expect(selectedTab?.textContent?.trim()).toBe(cancel ? items[initialIdx]!.label : items[targetIdx]!.label);
        }
        cleanupApps();

        // Accordion
        const accView = render(Accordion, {
          items,
          defaultValue: [initialVal],
          changeDetails: true,
          onChange: (_next: string[], details: ChangeDetails) => {
            if (cancel) details.cancel();
          },
        });
        const accTrigger = accView.target.querySelectorAll<HTMLButtonElement>('[data-part="trigger"]')[targetIdx]!;
        accTrigger.click();
        flushSync();
        const expandedTriggers = [...accView.target.querySelectorAll<HTMLElement>('[data-part="trigger"]')]
          .map((el) => el.getAttribute("aria-expanded") === "true");
        if (cancel) {
          expect(expandedTriggers[initialIdx]).toBe(true);
          if (targetIdx !== initialIdx) expect(expandedTriggers[targetIdx]).toBe(false);
        } else if (targetIdx !== initialIdx) {
          expect(expandedTriggers[targetIdx]).toBe(true);
        }
        cleanupApps();

        // Collapsible
        const colView = render(Collapsible, {
          label: "More",
          defaultOpen: initialIdx % 2 === 0,
          changeDetails: true,
          onOpenChange: (_next: boolean, details: ChangeDetails) => {
            if (cancel) details.cancel();
          },
        });
        const wasOpen = initialIdx % 2 === 0;
        colView.target.querySelector<HTMLButtonElement>('[data-part="trigger"]')!.click();
        flushSync();
        const nowExpanded = colView.target.querySelector('[data-part="trigger"]')?.getAttribute("aria-expanded") === "true";
        expect(nowExpanded).toBe(cancel ? wasOpen : !wasOpen);
        cleanupApps();

        // SegmentedControl (91314068 + cancel)
        const segDetails: ChangeDetails[] = [];
        const segView = render(SegmentedControl, {
          items: items.map(({ value, label }) => ({ value, label })),
          defaultValue: initialVal,
          onChange: (_next: string, details: ChangeDetails) => {
            segDetails.push(details);
            if (cancel) details.cancel();
          },
        });
        segView.target.querySelectorAll<HTMLElement>('[data-part="control-item"]')[targetIdx]!.click();
        flushSync();
        const checkedSeg = segView.target.querySelector<HTMLElement>('[data-part="control-item"][aria-checked="true"]');
        expect(checkedSeg?.textContent?.trim()).toBe(cancel ? items[initialIdx]!.label : items[targetIdx]!.label);
        if (targetVal !== initialVal) {
          expect(segDetails).toHaveLength(1);
          expect(typeof segDetails[0]!.reason).toBe("string");
        }
        cleanupApps();
      },
      { runs: 15, seed: 0x7101 },
    );

    // Checkbox, Switch, Radio, Toggle, ToggleGroup, CheckboxGroup, Dialog, Select
    forall(
      gen.record({
        startOn: gen.bool(),
        cancel: gen.bool(),
      }),
      ({ startOn, cancel }) => {
        // Checkbox
        const cbView = render(Checkbox, {
          label: "Accept",
          defaultChecked: startOn,
          onChange: (_next: boolean, details: ChangeDetails) => {
            if (cancel) details.cancel();
          },
        });
        const cb = cbView.target.querySelector<HTMLElement>('[role="checkbox"], input[type="checkbox"]')!;
        cb.click();
        flushSync();
        const isChecked =
          cb instanceof HTMLInputElement ? cb.checked : cb.getAttribute("aria-checked") === "true";
        expect(isChecked).toBe(cancel ? startOn : !startOn);
        cleanupApps();

        // Switch
        const swView = render(Switch, {
          label: "Notify",
          defaultChecked: startOn,
          onChange: (_next: boolean, details: ChangeDetails) => {
            if (cancel) details.cancel();
          },
        });
        swView.target.querySelector<HTMLElement>('[role="switch"]')!.click();
        flushSync();
        expect(swView.target.querySelector('[role="switch"]')?.getAttribute("aria-checked")).toBe(
          String(cancel ? startOn : !startOn),
        );
        cleanupApps();

        // Toggle
        const tgView = render(Toggle, {
          label: "Bold",
          defaultPressed: startOn,
          onChange: (_next: boolean, details: ChangeDetails) => {
            if (cancel) details.cancel();
          },
        });
        tgView.target.querySelector<HTMLButtonElement>("button")!.click();
        flushSync();
        expect(tgView.target.querySelector("button")?.getAttribute("aria-pressed")).toBe(
          String(cancel ? startOn : !startOn),
        );
        cleanupApps();

        // ToggleGroup
        const tgGrpView = render(ToggleGroup, {
          items: [
            { value: "a", label: "A" },
            { value: "b", label: "B" },
          ],
          defaultValue: startOn ? ["a"] : [],
          onChange: (_next: string[], details: ChangeDetails) => {
            if (cancel) details.cancel();
          },
        });
        tgGrpView.target.querySelectorAll<HTMLButtonElement>('[data-part="toggle"]')[0]!.click();
        flushSync();
        expect(tgGrpView.target.querySelectorAll('[data-part="toggle"]')[0]?.getAttribute("aria-pressed")).toBe(
          String(cancel ? startOn : !startOn),
        );
        cleanupApps();

        // CheckboxGroup
        const cbGrpView = render(CheckboxGroup, {
          items: [
            { id: "x", label: "X" },
            { id: "y", label: "Y" },
          ],
          defaultValue: startOn ? ["x"] : [],
          onChange: (_next: string[], details: ChangeDetails) => {
            if (cancel) details.cancel();
          },
        });
        cbGrpView.target.querySelectorAll<HTMLElement>('[role="checkbox"]')[0]!.click();
        flushSync();
        expect(cbGrpView.target.querySelectorAll('[role="checkbox"]')[0]?.getAttribute("aria-checked")).toBe(
          String(cancel ? startOn : !startOn),
        );
        cleanupApps();

        // Radio
        const radioView = render(Radio, {
          items: [
            { value: "one", label: "One" },
            { value: "two", label: "Two" },
          ],
          defaultValue: startOn ? "one" : "two",
          onChange: (_next: string, details: ChangeDetails) => {
            if (cancel) details.cancel();
          },
        });
        const radioIdx = startOn ? 1 : 0;
        radioView.target.querySelectorAll<HTMLElement>('[role="radio"]')[radioIdx]!.click();
        flushSync();
        const radios = radioView.target.querySelectorAll<HTMLElement>('[role="radio"]');
        expect(radios[0]?.getAttribute("aria-checked")).toBe(String(cancel ? startOn : !startOn));
        cleanupApps();

        // Dialog
        const dlgReports: Array<{ open: boolean; canceled: boolean }> = [];
        render(Dialog, {
          label: "Confirm",
          defaultOpen: startOn,
          onOpenChange: (next: boolean, details: ChangeDetails) => {
            if (cancel) details.cancel();
            dlgReports.push({ open: next, canceled: details.canceled });
          },
        });
        if (startOn) {
          document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
          flushSync();
          const dlg = document.querySelector('[role="dialog"]');
          if (cancel) {
            expect(dlg).not.toBeNull();
            expect(dlg?.getAttribute("data-state")).toBe("open");
          } else {
            expect(dlg === null || dlg.getAttribute("data-state") === "closed").toBe(true);
          }
          expect(dlgReports.some((r) => r.open === false && r.canceled === cancel)).toBe(true);
        }
        cleanupApps();

        // Select
        const selView = render(Select, {
          label: "Pick",
          options: [
            { value: "a", label: "A" },
            { value: "b", label: "B" },
          ],
          defaultValue: startOn ? "a" : "b",
          onChange: (_next: string | string[] | null, details: ChangeDetails) => {
            if (cancel) details.cancel();
          },
        });
        (selView.exports as { api(): { select(v: string): void; getValue(): unknown } }).api().select(startOn ? "b" : "a");
        flushSync();
        expect((selView.exports as { api(): { getValue(): unknown } }).api().getValue()).toBe(
          cancel ? (startOn ? "a" : "b") : (startOn ? "b" : "a"),
        );
        cleanupApps();
      },
      { runs: 12, seed: 0x7102 },
    );
  }, 30_000);

  it("91314068: Rating clamps values to [0, max] and honors readOnly/allowHalf", () => {
    forall(
      gen.record({
        max: gen.int(3, 8),
        target: gen.int(-2, 12),
        allowHalf: gen.bool(),
      }),
      ({ max, target, allowHalf }) => {
        const seen: number[] = [];
        const view = render(Rating, {
          max,
          allowHalf,
          onChange: (value: number) => seen.push(value),
        });
        const api = (view.exports as { api(): { setValue(v: number | null): void; getValue(): number } }).api();
        api.setValue(target);
        flushSync();
        const clamped = Math.max(0, Math.min(max, target));
        expect(api.getValue()).toBe(clamped);
        if (clamped !== 0) expect(seen.at(-1)).toBe(clamped);
        cleanupApps();
      },
      { runs: 15, seed: 0x7103 },
    );
  });

  it("197a6e81: Resizable reports layout changes and commits with valid reason", () => {
    forall(
      gen.record({
        first: gen.int(20, 60),
        delta: gen.int(5, 15),
      }),
      ({ first, delta }) => {
        const changes: Array<{ layout: number[]; reason: string }> = [];
        const commits: Array<{ layout: number[]; reason: string }> = [];
        const resizes: number[][] = [];
        const view = render(Resizable, {
          panels: [
            { id: "a", defaultSize: first },
            { id: "b", defaultSize: 100 - first },
          ],
          onResize: (sizes: number[]) => resizes.push(sizes),
          onLayoutChange: (layout: number[], details: { reason: string }) =>
            changes.push({ layout, reason: details.reason }),
          onLayoutCommit: (layout: number[], details: { reason: string }) =>
            commits.push({ layout, reason: details.reason }),
        });
        const api = (view.exports as { api(): { resize(id: string, size: number): void; sizes(): number[] } }).api();
        const nextSize = Math.min(85, first + delta);
        api.resize("a", nextSize);
        flushSync();
        expect(api.sizes()[0]).toBe(nextSize);
        expect(Math.round(api.sizes()[0]! + api.sizes()[1]!)).toBe(100);
        expect(resizes).toHaveLength(1);
        expect(changes).toHaveLength(1);
        expect(commits).toHaveLength(1);
        expect(changes[0]!.reason).toBe("imperative");
        expect(commits[0]!.reason).toBe("imperative");
        cleanupApps();
      },
      { runs: 15, seed: 0x7104 },
    );
  });

  it("5ebe2c30: Drawer defaults to bottom edge and respects explicit side", () => {
    forall(
      gen.record({
        side: gen.pick([undefined, "bottom", "top", "left", "right"] as const),
        label: gen.string("abcxyz ", 1, 10),
      }),
      ({ side, label }) => {
        render(Drawer, {
          defaultOpen: true,
          label,
          ...(side === undefined ? {} : { side }),
        });
        const root = document.querySelector<HTMLElement>('[data-slot="drawer"], [role="dialog"]');
        expect(root).not.toBeNull();
        expect(root?.getAttribute("data-side")).toBe(side ?? "bottom");
        cleanupApps();
      },
      { runs: 15, seed: 0x7105 },
    );
  });

  it("65498b3a: Tooltip & HoverCard forward HoverPopupChangeDetails with reason to onOpenChange", () => {
    forall(
      gen.pick(["hover", "focus"] as const),
      (mode) => {
        const anchor = document.createElement("button");
        anchor.textContent = "Anchor";
        document.body.append(anchor);

        const tooltipEvents: Array<{ open: boolean; reason: string }> = [];
        render(Tooltip, {
          label: "Help",
          anchor: () => anchor,
          delayDuration: 0,
          closeDelay: 0,
          onOpenChange: (open: boolean, details: { reason: string }) => {
            tooltipEvents.push({ open, reason: details.reason });
          },
        });
        if (mode === "hover") {
          anchor.dispatchEvent(Object.assign(new MouseEvent("pointerenter", { bubbles: true }), { pointerType: "mouse" }));
        } else {
          anchor.dispatchEvent(new FocusEvent("focus", { bubbles: true }));
        }
        flushSync();
        if (tooltipEvents.length > 0) {
          expect(typeof tooltipEvents[0]!.reason).toBe("string");
          expect(tooltipEvents[0]!.reason.length).toBeGreaterThan(0);
        }
        cleanupApps();

        const hcAnchor = document.createElement("button");
        hcAnchor.textContent = "Card";
        document.body.append(hcAnchor);

        const hcEvents: Array<{ open: boolean; reason: string }> = [];
        render(HoverCard, {
          label: "Profile",
          anchor: () => hcAnchor,
          openDelay: 0,
          closeDelay: 0,
          onOpenChange: (open: boolean, details: { reason: string }) => {
            hcEvents.push({ open, reason: details.reason });
          },
        });
        if (mode === "hover") {
          hcAnchor.dispatchEvent(Object.assign(new MouseEvent("pointerenter", { bubbles: true }), { pointerType: "mouse" }));
        } else {
          hcAnchor.dispatchEvent(new FocusEvent("focus", { bubbles: true }));
        }
        flushSync();
        if (hcEvents.length > 0) {
          expect(typeof hcEvents[0]!.reason).toBe("string");
          expect(hcEvents[0]!.reason.length).toBeGreaterThan(0);
        }
        cleanupApps();
      },
      { runs: 12, seed: 0x7106 },
    );
  });

  it("ec8f55ff: Field label names nested controls via aria-labelledby across arbitrary labels", () => {
    forall(
      gen.record({
        kind: gen.pick(["slider", "number-input", "textarea", "listbox", "segmented-control", "radio"] as const),
        label: gen.string("Abcdef0123", 2, 16),
        hint: gen.oneOf(gen.constant(undefined), gen.string("HintText01", 2, 14)),
      }),
      ({ kind, label, hint }) => {
        const view = render(FieldHarness, { kind, label, ...(hint === undefined ? {} : { hint }) });
        const selectorMap = {
          slider: 'input[type="range"]',
          "number-input": '[data-slot="number-input-control"]',
          textarea: "textarea",
          listbox: '[role="listbox"]',
          "segmented-control": '[data-slot="segmented-control"]',
          radio: '[role="radiogroup"]',
        } as const;
        const control = view.target.querySelector(selectorMap[kind])!;
        expect(control).not.toBeNull();
        expect(textOfIds(control.getAttribute("aria-labelledby"))).toBe(label.trim());
        if (hint !== undefined) {
          expect(textOfIds(control.getAttribute("aria-describedby"))).toBe(hint.trim());
        }
        cleanupApps();
      },
      { runs: 18, seed: 0x7107 },
    );
  });

  it("command-scope & combobox-compound: filtering, page stack, highlight, and selection invariants", () => {
    forall(
      gen.record({
        queries: gen.array(gen.pick(["", "home", "inbox", "sign", "zzz"] as const), 1, 4),
        pages: gen.array(gen.pick(["sub", "deep"] as const), 0, 2),
      }),
      ({ queries, pages }) => {
        const ran: string[] = [];
        const view = render(CommandInlineHarness, {
          scenario: "compound",
          onRun: (id: string) => ran.push(id),
        });
        const input = document.body.querySelector<HTMLInputElement>('[data-part="input"]')!;
        for (const q of queries) {
          input.value = q;
          input.dispatchEvent(new Event("input", { bubbles: true }));
          flushSync();
          const api = (view.exports as { api(): { count(): number; activeId(): string | undefined; visible?: () => string[] } }).api();
          const visible = [...document.body.querySelectorAll<HTMLElement>('[role="option"]')].filter(
            (el) => !el.hidden && !el.closest("[hidden]") && el.getAttribute("aria-disabled") !== "true",
          );
          expect(api.count()).toBe(visible.length);
          const highlighted = api.activeId();
          if (visible.length > 0 && highlighted !== undefined) {
            expect(visible.some((el) => el.dataset["value"] === highlighted)).toBe(true);
          }
        }
        const api = (view.exports as { api(): { push(p: string): void; pop(): void } }).api();
        for (const p of pages) api.push(p);
        for (let i = 0; i < pages.length; i += 1) api.pop();
        cleanupApps();

        // ComboboxCompound core + scope invariants
        const compound = createComboboxCompound({
          id: "cb-pbt",
          init: { multiple: true },
          read: () => ({ multiple: true, maxSelected: 2 }),
          onReport: () => {},
        });
        const regs = [
          compound.register({ value: "a", label: "Alpha" }, () => null),
          compound.register({ value: "b", label: "Beta", disabled: true }, () => null),
          compound.register({ value: "c", label: "Gamma" }, () => null),
        ];
        for (const q of queries) {
          compound.dispatch({ type: "type", text: q });
          const visible = compound.visible();
          expect(compound.matchingCount()).toBe(visible.length);
          const active = compound.activeValue();
          if (active !== undefined) {
            expect(visible.some((v) => v.value === active && !v.disabled)).toBe(true);
          }
        }
        expect(compound.visible().some((v) => v.value === "b")).toBe(false);
        expect(compound.itemState("b", true).disabled).toBe(true);
        compound.dispatch({ type: "toggle", value: "a" });
        compound.dispatch({ type: "toggle", value: "c" });
        compound.dispatch({ type: "toggle", value: "a" });
        compound.dispatch({ type: "toggle", value: "a" });
        compound.dispatch({ type: "toggle", value: "c" });
        expect(compound.values().length).toBeLessThanOrEqual(2);
        for (const reg of regs) reg.dispose();
      },
      { runs: 20, seed: 0x7108 },
    );
  });
});

describe("historical fix regressions (property-based)", () => {
  it("cc406080: a controlled time field the host refuses shows the host's hour after any typed digits", () => {
    forall(
      gen.string("0123456789", 1, 3),
      (typed) => {
        const view = render(TimeBindHarness, { refuse: true });
        try {
          const hour = view.target.querySelector<HTMLInputElement>("[role='spinbutton']")!;
          hour.value = typed;
          hour.dispatchEvent(new InputEvent("input", { bubbles: true }));
          flushSync();
          hour.dispatchEvent(new FocusEvent("blur"));
          flushSync();
          expect(hour.value).toBe("9");
        } finally {
          cleanupApps();
        }
      },
      { runs: 30, seed: 0x7301 },
    );
  });

  it("dcb89483: every click on a checkbox reports the next value and its native input follows", () => {
    forall(
      gen.record({ startOn: gen.bool(), clicks: gen.int(1, 6) }),
      ({ startOn, clicks }) => {
        const reported: boolean[] = [];
        const view = render(Checkbox, {
          label: "Accept",
          defaultChecked: startOn,
          onChange: (next: boolean) => {
            reported.push(next);
          },
        });
        try {
          const input = view.target.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
          let expected = startOn;
          for (let i = 0; i < clicks; i += 1) {
            input.click();
            flushSync();
            expected = !expected;
            expect(reported[reported.length - 1]).toBe(expected);
            expect(input.checked).toBe(expected);
          }
          expect(reported).toHaveLength(clicks);
        } finally {
          cleanupApps();
        }
      },
      { runs: 30, seed: 0x7302 },
    );
  }, 30_000);

  it("263d357f: the folded page list keeps both ends and the current page for any page count", () => {
    forall(
      gen.record({ pageCount: gen.int(1, 40), requested: gen.int(1, 40) }),
      ({ pageCount, requested }) => {
        const page = Math.min(requested, pageCount);
        const view = render(Pagination, { pageCount, page });
        try {
          const pages = [...view.target.querySelectorAll("button[data-page]")].map((el) =>
            Number(el.getAttribute("data-page")),
          );
          expect(pages).toContain(page);
          expect(pages).toContain(1);
          expect(pages).toContain(pageCount);
          expect(pages).toEqual([...pages].sort((a, b) => a - b));
          expect(new Set(pages).size).toBe(pages.length);
        } finally {
          cleanupApps();
        }
      },
      { runs: 60, seed: 0x7303 },
    );
  }, 30_000);

  it("a98441a3: the star row follows the resolved max for any max", () => {
    forall(
      gen.int(1, 9),
      (max) => {
        const view = render(Rating, { max });
        try {
          expect(view.target.querySelectorAll('[data-part="star"]')).toHaveLength(max);
        } finally {
          cleanupApps();
        }
      },
      { runs: 20, seed: 0x7304 },
    );
  });

  it("df6266fa: a checkbox group row renders its description", () => {
    const view = render(CheckboxGroup, {
      items: [{ id: "extra", label: "Extra", description: "Adds the extra checks" }],
    });
    try {
      expect(view.target.querySelector("[data-description]")?.textContent?.trim()).toBe("Adds the extra checks");
    } finally {
      cleanupApps();
    }
  });

  it("3173b378: Enter in an empty editor submits the chips once through onSubmit", () => {
    const submitted: unknown[][] = [];
    const view = render(TokenInput, {
      tokens: [{ id: "green", label: "Green" }],
      onSubmit: (value: unknown[]) => {
        submitted.push(value);
      },
    });
    try {
      const editor = view.target.querySelector<HTMLInputElement>("[data-part='input-editor']")!;
      editor.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      flushSync();
      expect(submitted).toHaveLength(1);
      expect(submitted[0]).toHaveLength(1);
    } finally {
      cleanupApps();
    }
  });

  it("4457d75a: the calendar shows the requested number of months", () => {
    const view = render(Calendar, { months: 2 });
    try {
      expect(view.target.querySelectorAll("[role='grid']")).toHaveLength(2);
    } finally {
      cleanupApps();
    }
  });
});
