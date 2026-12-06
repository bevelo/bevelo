// Property-based regression suite for @bevelo/solid components.
// Enforces change-details cancellation, Field labelling, Drawer edge defaults,
// SegmentedControl/Rating value reporting, and Combobox/Select/Autocomplete invariants.

import { createSignal } from "solid-js";
import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { setLayerRoot } from "@bevelo/core";
import type { AccordionItem, ListboxOption, PrimitiveTabsItem, Schedule } from "@bevelo/core";
import { forall, gen } from "../../../scripts/lib/verify-kit";
import { Accordion } from "../src/accordion";
import { Autocomplete } from "../src/autocomplete";
import { Collapsible } from "../src/collapsible";
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemText,
  ComboboxList,
} from "../src/combobox";
import { Dialog, createDialogController } from "../src/dialog";
import { Drawer } from "../src/drawer";
import { Field, FieldDescription, FieldLabel } from "../src/field";
import { NumberInput } from "../src/number-input";
import { OtpInput } from "../src/otp-input";
import { Rating, createRatingController } from "../src/rating";
import { SegmentedControl, createSegmentedControlController } from "../src/segmented-control";
import { Select, createSelectController } from "../src/select";
import { Slider } from "../src/slider";
import { Tabs } from "../src/tabs";
import { TriggerMenu } from "../src/trigger-menu";
import { Textarea } from "../src/textarea";

const mount = (node: () => JSX.Element): { host: HTMLDivElement; unmount: () => void } => {
  const host = document.createElement("div");
  document.body.append(host);
  const dispose = render(node, host);
  return {
    host,
    unmount: () => {
      dispose();
      host.remove();
    },
  };
};

afterEach(() => {
  document.body.innerHTML = "";
  setLayerRoot(undefined);
});

const labelTextFromIds = (ids: string | null): string =>
  (ids ?? "")
    .split(/\s+/u)
    .filter((id) => id !== "")
    .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
    .join(" ");

describe("@bevelo/solid property-based regressions", () => {
  it("Accordion honors details.cancel() in onChange across single and multiple modes", () => {
    forall(
      gen.record({
        count: gen.int(2, 4),
        multiple: gen.bool(),
        collapsible: gen.bool(),
        targetIdx: gen.int(0, 3),
        shouldCancel: gen.bool(),
      }),
      ({ count, multiple, collapsible, targetIdx, shouldCancel }) => {
        const idx = targetIdx % count;
        const items: AccordionItem[] = Array.from({ length: count }, (_, i) => ({
          value: `item-${i}`,
          label: `Item ${i}`,
          content: [`Body ${i}`],
        }));
        const reasons: string[] = [];
        const { host, unmount } = mount(() => (
          <Accordion
            items={items}
            type={multiple ? "multiple" : "single"}
            collapsible={collapsible}
            defaultValue={["item-0"]}
            changeDetails={true}
            onChange={(_values, details) => {
              reasons.push(details.reason);
              if (shouldCancel) details.cancel();
            }}
          />
        ));
        try {
          const triggers = [...host.querySelectorAll<HTMLElement>('[data-part="trigger"]')];
          const before = triggers.map((t) => t.getAttribute("aria-expanded"));
          triggers[idx]!.click();
          const after = triggers.map((t) => t.getAttribute("aria-expanded"));
          if (shouldCancel) {
            expect(after).toEqual(before);
          } else if (idx !== 0 || collapsible || multiple) {
            expect(after[idx]).toBe(before[idx] === "true" ? "false" : "true");
            expect(reasons.length).toBeGreaterThan(0);
          }
        } finally {
          unmount();
        }
      },
      { runs: 40, seed: 0x101 },
    );
  });

  it("Collapsible honors details.cancel() in onOpenChange for controlled and uncontrolled states", () => {
    forall(
      gen.record({
        defaultOpen: gen.bool(),
        controlled: gen.bool(),
        shouldCancel: gen.bool(),
      }),
      ({ defaultOpen, controlled, shouldCancel }) => {
        const [open, setOpen] = createSignal(defaultOpen);
        let sawReason = "";
        const { host, unmount } = mount(() => (
          <Collapsible
            {...(controlled ? { open: open() } : { defaultOpen })}
            label="Toggle section"
            changeDetails={true}
            onOpenChange={(next, details) => {
              sawReason = details.reason;
              if (shouldCancel) {
                details.cancel();
                return;
              }
              if (controlled) setOpen(next);
            }}
          >
            Panel body
          </Collapsible>
        ));
        try {
          const trigger = host.querySelector<HTMLElement>('[data-part="trigger"]')!;
          const before = trigger.getAttribute("aria-expanded");
          trigger.click();
          const after = trigger.getAttribute("aria-expanded");
          expect(sawReason).toBe("trigger-press");
          if (shouldCancel) {
            expect(after).toBe(before);
          } else {
            expect(after).toBe(before === "true" ? "false" : "true");
          }
        } finally {
          unmount();
        }
      },
      { runs: 40, seed: 0x102 },
    );
  });

  it("Tabs honors details.cancel() in onChange and preserves active panel", () => {
    forall(
      gen.record({
        count: gen.int(2, 4),
        startIdx: gen.int(0, 3),
        targetIdx: gen.int(0, 3),
        shouldCancel: gen.bool(),
      }),
      ({ count, startIdx, targetIdx, shouldCancel }) => {
        const sIdx = startIdx % count;
        const tIdx = targetIdx % count;
        const items: PrimitiveTabsItem[] = Array.from({ length: count }, (_, i) => ({
          value: `t-${i}`,
          label: `Tab ${i}`,
          content: [`Content ${i}`],
        }));
        let lastReason = "";
        const { host, unmount } = mount(() => (
          <Tabs
            items={items}
            defaultValue={`t-${sIdx}`}
            changeDetails={true}
            onChange={(_value, details) => {
              lastReason = details.reason;
              if (shouldCancel) details.cancel();
            }}
          />
        ));
        try {
          const tabs = [...host.querySelectorAll<HTMLElement>('[role="tab"]')];
          tabs[tIdx]!.click();
          const expectedIdx = shouldCancel ? sIdx : tIdx;
          expect(tabs[expectedIdx]!.getAttribute("aria-selected")).toBe("true");
          if (tIdx !== sIdx) {
            expect(lastReason).toBe("item-press");
          }
        } finally {
          unmount();
        }
      },
      { runs: 40, seed: 0x103 },
    );
  });

  it("Dialog honors details.cancel() in onOpenChange", () => {
    forall(
      gen.record({
        defaultOpen: gen.bool(),
        shouldCancel: gen.bool(),
      }),
      ({ defaultOpen, shouldCancel }) => {
        const controller = createDialogController();
        const reasons: string[] = [];
        const { unmount } = mount(() => (
          <Dialog
            defaultOpen={defaultOpen}
            label="Test Dialog"
            controller={controller}
            onOpenChange={(_open, details) => {
              reasons.push(details.reason);
              if (shouldCancel) details.cancel();
            }}
          >
            Dialog content
          </Dialog>
        ));
        try {
          const panel = document.querySelector<HTMLElement>('[role="dialog"]')!;
          const isOpenBefore = panel.getAttribute("data-state") === "open" && !panel.hasAttribute("hidden");
          expect(isOpenBefore).toBe(defaultOpen);
          if (defaultOpen) {
            controller.close();
          } else {
            controller.open();
          }
          const isOpenAfter = panel.getAttribute("data-state") === "open" && !panel.hasAttribute("hidden");
          expect(reasons.length).toBeGreaterThan(0);
          expect(isOpenAfter).toBe(shouldCancel ? defaultOpen : !defaultOpen);
        } finally {
          unmount();
        }
      },
      { runs: 30, seed: 0x104 },
    );
  });

  it("Select honors details.cancel() in onChange and preserves selection", () => {
    forall(
      gen.record({
        count: gen.int(2, 5),
        initialIdx: gen.int(0, 4),
        nextIdx: gen.int(0, 4),
        shouldCancel: gen.bool(),
      }),
      ({ count, initialIdx, nextIdx, shouldCancel }) => {
        const iIdx = initialIdx % count;
        const nIdx = nextIdx % count;
        const options: ListboxOption[] = Array.from({ length: count }, (_, i) => ({
          value: `v-${i}`,
          label: `Label ${i}`,
        }));
        const controller = createSelectController();
        let sawReason = "";
        const { unmount } = mount(() => (
          <Select
            options={options}
            defaultValue={`v-${iIdx}`}
            controller={controller}
            onChange={(_value, details) => {
              sawReason = details.reason;
              if (shouldCancel) details.cancel();
            }}
          />
        ));
        try {
          controller.select(`v-${nIdx}`);
          const expected = shouldCancel ? `v-${iIdx}` : `v-${nIdx}`;
          expect(controller.getValue()).toBe(expected);
          if (iIdx !== nIdx) {
            expect(sawReason).not.toBe("");
          }
        } finally {
          unmount();
        }
      },
      { runs: 40, seed: 0x105 },
    );
  });

  it("Field wires aria-labelledby / for and aria-describedby across arbitrary labels and ids", () => {
    forall(
      gen.record({
        id: gen.string("abcdef0123456789", 3, 8),
        label: gen.string("abcdefghijklmnopqrstuvwxyz ", 3, 14),
        hint: gen.string("abcdefghijklmnopqrstuvwxyz ", 3, 14),
        controlKind: gen.pick(["number", "slider", "textarea", "segmented"] as const),
      }),
      ({ id, label, hint, controlKind }) => {
        const cleanLabel = label.trim() || "Field";
        const cleanHint = hint.trim() || "Hint";
        const fieldId = `f-${id}`;
        const { host, unmount } = mount(() => (
          <Field id={fieldId} parts={true}>
            <FieldLabel>{cleanLabel}</FieldLabel>
            {controlKind === "number" ? (
              <NumberInput defaultValue={1} />
            ) : controlKind === "slider" ? (
              <Slider defaultValue={50} />
            ) : controlKind === "textarea" ? (
              <Textarea />
            ) : (
              <SegmentedControl
                defaultValue="a"
                items={[
                  { value: "a", label: "A" },
                  { value: "b", label: "B" },
                ]}
              />
            )}
            <FieldDescription>{cleanHint}</FieldDescription>
          </Field>
        ));
        try {
          const target =
            controlKind === "number"
              ? host.querySelector('[data-slot="number-input-control"]')
              : controlKind === "slider"
                ? host.querySelector('input[type="range"]')
                : controlKind === "textarea"
                  ? host.querySelector("textarea")
                  : host.querySelector('[role="radiogroup"]');
          expect(target).not.toBeNull();
          const labelledBy = target!.getAttribute("aria-labelledby");
          const ariaLabel = target!.getAttribute("aria-label");
          const forLabel = target!.id
            ? document.querySelector(`label[for="${target!.id}"]`)?.textContent?.trim() ?? ""
            : "";
          const resolvedName = labelTextFromIds(labelledBy) || ariaLabel || forLabel;
          expect(resolvedName).toBe(cleanLabel);
          const describedBy = target!.getAttribute("aria-describedby");
          expect(labelTextFromIds(describedBy)).toBe(cleanHint);
        } finally {
          unmount();
        }
      },
      { runs: 40, seed: 0x106 },
    );
  });

  it("Drawer defaults to bottom edge when side is omitted and honors explicit side", () => {
    forall(
      gen.record({
        explicitSide: gen.pick([undefined, "top", "right", "bottom", "left"] as const),
        label: gen.string("abcdefghijklmnopqrstuvwxyz", 2, 10),
      }),
      ({ explicitSide, label }) => {
        const { unmount } = mount(() => (
          <Drawer open={true} label={label} {...(explicitSide === undefined ? {} : { side: explicitSide })}>
            Drawer body
          </Drawer>
        ));
        try {
          const panel = document.querySelector<HTMLElement>('[data-slot="drawer-content"]');
          expect(panel).not.toBeNull();
          expect(panel!.getAttribute("data-side")).toBe(explicitSide ?? "bottom");
        } finally {
          unmount();
        }
      },
      { runs: 30, seed: 0x107 },
    );
  });

  it("SegmentedControl reports ChangeDetails and honors cancel(); Rating reports value and respects readOnly", () => {
    forall(
      gen.record({
        segCount: gen.int(2, 5),
        segTarget: gen.int(0, 4),
        segCancel: gen.bool(),
        ratingMax: gen.int(3, 6),
        ratingVal: gen.int(1, 6),
        ratingReadOnly: gen.bool(),
      }),
      ({ segCount, segTarget, segCancel, ratingMax, ratingVal, ratingReadOnly }) => {
        const items = Array.from({ length: segCount }, (_, i) => ({
          value: `s-${i}`,
          label: `Seg ${i}`,
        }));
        const segCtrl = createSegmentedControlController();
        let segReason = "";
        const segView = mount(() => (
          <SegmentedControl
            items={items}
            defaultValue="s-0"
            controller={segCtrl}
            onChange={(_value, details) => {
              segReason = details.reason;
              if (segCancel) details.cancel();
            }}
          />
        ));
        try {
          const idx = segTarget % segCount;
          segCtrl.setValue(`s-${idx}`);
          const checked = [...segView.host.querySelectorAll('[role="radio"]')].findIndex(
            (el) => el.getAttribute("aria-checked") === "true",
          );
          expect(checked).toBe(segCancel ? 0 : idx);
          if (idx !== 0) expect(segReason).toBe("imperative");
        } finally {
          segView.unmount();
        }

        const rCtrl = createRatingController();
        const targetRating = ((ratingVal - 1) % ratingMax) + 1;
        let reported = -1;
        const rView = mount(() => (
          <Rating
            max={ratingMax}
            readOnly={ratingReadOnly}
            controller={rCtrl}
            onChange={(value) => {
              reported = value;
            }}
          />
        ));
        try {
          const stars = [...rView.host.querySelectorAll('[data-part="star"]')];
          expect(stars).toHaveLength(ratingMax);
          expect(stars[0]!.tagName.toLowerCase()).toBe(ratingReadOnly ? "span" : "button");
          rCtrl.setValue(targetRating);
          const slider = rView.host.querySelector('[role="slider"]')!;
          if (ratingReadOnly) {
            expect(reported).toBe(-1);
            expect(slider.getAttribute("aria-valuenow")).toBe("0");
          } else {
            expect(reported).toBe(targetRating);
            expect(slider.getAttribute("aria-valuenow")).toBe(String(targetRating));
          }
        } finally {
          rView.unmount();
        }
      },
      { runs: 40, seed: 0x108 },
    );
  });

  it("Combobox compound & Autocomplete maintain filter and selection invariants", () => {
    forall(
      gen.record({
        query: gen.pick(["", "b", "ber", "os", "zzz"] as const),
        pickIdx: gen.int(0, 2),
      }),
      ({ query, pickIdx }) => {
        const items = [
          { value: "berlin", label: "Berlin" },
          { value: "bern", label: "Bern" },
          { value: "oslo", label: "Oslo" },
        ];
        let selected: unknown;
        const combo = mount(() => (
          <Combobox onChange={(v) => (selected = v)}>
            <ComboboxInput />
            <ComboboxContent>
              <ComboboxList>
                {items.map((item) => (
                  <ComboboxItem value={item.value} label={item.label}>
                    <ComboboxItemText />
                  </ComboboxItem>
                ))}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
        ));
        try {
          const input = document.querySelector<HTMLInputElement>('[data-part="input"]')!;
          input.value = query;
          input.dispatchEvent(new Event("input", { bubbles: true }));
          const visible = [...document.querySelectorAll<HTMLElement>('[role="option"][data-value]')];
          const expected = items.filter((item) => item.label.toLowerCase().includes(query));
          expect(visible.map((el) => el.dataset["value"])).toEqual(expected.map((e) => e.value));
          if (visible.length > 0) {
            const chosen = visible[pickIdx % visible.length]!;
            chosen.click();
            expect(selected).toBe(chosen.dataset["value"]);
          }
        } finally {
          combo.unmount();
        }

        const auto = mount(() => (
          <Autocomplete options={["Berlin", "Bern", "Oslo"]} defaultOpen={true} />
        ));
        try {
          const input = auto.host.querySelector<HTMLInputElement>('[data-part="input"]')!;
          input.value = query;
          input.dispatchEvent(new Event("input", { bubbles: true }));
          const visible = [...auto.host.querySelectorAll<HTMLElement>('[role="option"]')];
          const expected = ["Berlin", "Bern", "Oslo"].filter((s) => s.toLowerCase().includes(query));
          expect(visible).toHaveLength(expected.length);
        } finally {
          auto.unmount();
        }
      },
      { runs: 30, seed: 0x109 },
    );
  });

  it("OtpInput falls back to default label when label is omitted", () => {
    forall(
      gen.int(4, 8),
      (length) => {
        const { host, unmount } = mount(() => <OtpInput length={length} />);
        try {
          const group = host.querySelector('[role="group"]')!;
          expect(group.getAttribute("aria-label")).toBe("Verification code");
          expect(host.querySelectorAll("input")).toHaveLength(length);
        } finally {
          unmount();
        }
      },
      { runs: 20, seed: 0x10a },
    );
  });
});

describe("historical fix regressions (property-based)", () => {
  it("6b83e1dc: a one-argument onSelect receives the chosen id alone, a two-argument one also gets the details", () => {
    const idle: Schedule = () => ({ cancel() {} });
    const items = [
      { id: "alpha", label: "Alpha" },
      { id: "beta", label: "Beta" },
      { id: "gamma", label: "Gamma" },
    ];
    forall(
      gen.record({
        id: gen.pick(["alpha", "beta", "gamma"] as const),
        arity: gen.pick([1, 2] as const),
      }),
      ({ id, arity }) => {
        const seen: unknown[][] = [];
        const one = function (value: string): void {
          seen.push(Array.from(arguments) as unknown[]);
          void value;
        };
        const two = function (value: string, details: unknown): void {
          seen.push(Array.from(arguments) as unknown[]);
          void value;
          void details;
        };
        const onSelect = arity === 1 ? one : two;
        const { host, unmount } = mount(() => (
          <TriggerMenu triggerLabel="Actions" items={items} schedule={idle} onSelect={onSelect} />
        ));
        try {
          host.querySelector<HTMLButtonElement>("button")!.click();
          document.querySelector<HTMLElement>(`[data-menu-key="${id}"]`)!.click();
          expect(seen).toHaveLength(1);
          expect(seen[0]).toHaveLength(arity);
          expect(seen[0]?.[0]).toBe(id);
          if (arity === 2) {
            expect(seen[0]?.[1]).toEqual({ arguments: {}, insert: expect.any(Function) });
          }
        } finally {
          unmount();
        }
      },
      { runs: 20, seed: 0x6b83 },
    );
  });
});
