// Property-based regression suite for @bevelo/vue components.
// Enforces change-details cancellation, Field labelling & children descriptions,
// Drawer edge defaults, SegmentedControl/Rating v-model & ChangeDetails, OtpInput
// default label, Resizable layout forwarding, and Combobox/Select/Autocomplete invariants.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { Comment, Fragment, defineComponent, h, nextTick, ref } from "vue";
import { setLayerRoot } from "@bevelo/core";
import type {
  AccordionItem,
  ChangeDetails,
  ListboxOption,
  PrimitiveTabsItem,
  ResizableController,
} from "@bevelo/core";
import { createRng, forall, gen } from "../../../scripts/lib/verify-kit";
import { Accordion } from "../src/accordion";
import { Autocomplete } from "../src/autocomplete";
import { Button } from "../src/button";
import { Carousel } from "../src/carousel";
import { Collapsible } from "../src/collapsible";
import type { CollapsibleApi } from "../src/collapsible";
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemText,
  ComboboxList,
} from "../src/combobox";
import { Dialog } from "../src/dialog";
import { Drawer } from "../src/drawer";
import { Field } from "../src/field";
import { NumberInput } from "../src/number-input";
import { OtpInput } from "../src/otp-input";
import { Rating } from "../src/rating";
import { Resizable } from "../src/resizable";
import { SegmentedControl } from "../src/segmented-control";
import type { SegmentedControlApi } from "../src/segmented-control";
import { Select } from "../src/select";
import type { SelectApi } from "../src/select";
import { Slider } from "../src/slider";
import { Tabs } from "../src/tabs";
import { Textarea } from "../src/textarea";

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

describe("@bevelo/vue property-based regressions", () => {
  it("Accordion honors details.cancel() in onChange across single and multiple modes", async () => {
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
        const reported: string[][] = [];
        const reasons: string[] = [];
        const wrapper = mount(Accordion, {
          props: {
            items,
            type: multiple ? "multiple" : "single",
            collapsible,
            defaultValue: ["item-0"],
            changeDetails: true,
            onChange: (values: string[], details: ChangeDetails<string>) => {
              reasons.push(details.reason);
              if (shouldCancel) {
                details.cancel();
                return;
              }
              reported.push(values);
            },
          },
          attachTo: document.body,
        });
        try {
          const triggers = [...(wrapper.element as HTMLElement).querySelectorAll<HTMLElement>('[data-part="trigger"]')];
          triggers[idx]!.click();
          if (shouldCancel) {
            expect(reported).toEqual([]);
          } else if (idx !== 0 || collapsible || multiple) {
            expect(reasons.length).toBeGreaterThan(0);
            expect(reported.length).toBe(1);
          }
        } finally {
          wrapper.unmount();
        }
      },
      { runs: 40, seed: 0x201 },
    );

    // Verify DOM reflection after nextTick on canceled vs uncanceled clicks
    const rng = createRng(0x201b);
    for (let i = 0; i < 10; i += 1) {
      const shouldCancel = rng.bool();
      const wrapper = mount(Accordion, {
        props: {
          items: [
            { value: "a", label: "A" },
            { value: "b", label: "B" },
          ],
          defaultValue: ["a"],
          changeDetails: true,
          onChange: (_v: string[], details: ChangeDetails<string>) => {
            if (shouldCancel) details.cancel();
          },
        },
        attachTo: document.body,
      });
      const triggers = [...(wrapper.element as HTMLElement).querySelectorAll<HTMLElement>('[data-part="trigger"]')];
      triggers[1]!.click();
      await nextTick();
      expect(triggers[1]!.getAttribute("aria-expanded")).toBe(shouldCancel ? "false" : "true");
      wrapper.unmount();
    }
  });

  it("Collapsible honors details.cancel() in onOpenChange and updates DOM", async () => {
    forall(
      gen.record({
        defaultOpen: gen.bool(),
        shouldCancel: gen.bool(),
      }),
      ({ defaultOpen, shouldCancel }) => {
        let sawReason = "";
        const wrapper = mount(Collapsible, {
          props: {
            defaultOpen,
            label: "Section",
            changeDetails: true,
            onOpenChange: (_open: boolean, details: ChangeDetails<string>) => {
              sawReason = details.reason;
              if (shouldCancel) details.cancel();
            },
          },
          attachTo: document.body,
        });
        try {
          const api = (wrapper.vm as unknown as { api: CollapsibleApi }).api;
          const trigger = (wrapper.element as HTMLElement).querySelector<HTMLElement>('[data-part="trigger"]')!;
          trigger.click();
          expect(sawReason).toBe("trigger-press");
          // If canceled, toggling again keeps initial open state
          if (shouldCancel) {
            api.toggle();
            expect(sawReason).toBe("trigger-press");
          }
        } finally {
          wrapper.unmount();
        }
      },
      { runs: 30, seed: 0x202 },
    );

    for (const shouldCancel of [true, false]) {
      const wrapper = mount(Collapsible, {
        props: {
          defaultOpen: false,
          label: "Section",
          changeDetails: true,
          onOpenChange: (_open: boolean, details: ChangeDetails<string>) => {
            if (shouldCancel) details.cancel();
          },
        },
        attachTo: document.body,
      });
      const trigger = (wrapper.element as HTMLElement).querySelector<HTMLElement>('[data-part="trigger"]')!;
      trigger.click();
      await nextTick();
      expect(trigger.getAttribute("aria-expanded")).toBe(shouldCancel ? "false" : "true");
      wrapper.unmount();
    }
  });

  it("Tabs honors details.cancel() in onChange and preserves active tab", async () => {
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
        const accepted: string[] = [];
        let reason = "";
        const wrapper = mount(Tabs, {
          props: {
            items,
            defaultValue: `t-${sIdx}`,
            changeDetails: true,
            onChange: (value: string, details: ChangeDetails<string>) => {
              reason = details.reason;
              if (shouldCancel) {
                details.cancel();
                return;
              }
              accepted.push(value);
            },
          },
          attachTo: document.body,
        });
        try {
          const tabs = [...(wrapper.element as HTMLElement).querySelectorAll<HTMLElement>('[role="tab"]')];
          tabs[tIdx]!.click();
          if (tIdx !== sIdx) {
            expect(reason).toBe("item-press");
            expect(accepted).toEqual(shouldCancel ? [] : [`t-${tIdx}`]);
          }
        } finally {
          wrapper.unmount();
        }
      },
      { runs: 40, seed: 0x203 },
    );

    for (const shouldCancel of [true, false]) {
      const wrapper = mount(Tabs, {
        props: {
          items: [
            { value: "a", label: "A", content: ["Body A"] },
            { value: "b", label: "B", content: ["Body B"] },
          ],
          defaultValue: "a",
          changeDetails: true,
          onChange: (_v: string, details: ChangeDetails<string>) => {
            if (shouldCancel) details.cancel();
          },
        },
        attachTo: document.body,
      });
      const tabs = [...(wrapper.element as HTMLElement).querySelectorAll<HTMLElement>('[role="tab"]')];
      tabs[1]!.click();
      await nextTick();
      expect(tabs[shouldCancel ? 0 : 1]!.getAttribute("aria-selected")).toBe("true");
      expect((wrapper.element as HTMLElement).querySelectorAll('[role="tabpanel"]')).toHaveLength(2);
      wrapper.unmount();
    }
  });

  it("Dialog honors details.cancel() in onOpenChange", async () => {
    for (const defaultOpen of [false, true]) {
      for (const shouldCancel of [true, false]) {
        const reasons: string[] = [];
        const wrapper = mount(Dialog, {
          props: {
            defaultOpen,
            label: "Dialog",
            onOpenChange: (_open: boolean, details: { reason: string; cancel: () => void }) => {
              reasons.push(details.reason);
              if (shouldCancel) details.cancel();
            },
          },
          attachTo: document.body,
        });
        await nextTick();
        await nextTick();
        const api = (wrapper.vm as unknown as { api: { open(): void; close(): void; isOpen(): boolean } }).api;
        if (defaultOpen) api.close();
        else api.open();
        await nextTick();
        expect(reasons.length).toBeGreaterThan(0);
        expect(api.isOpen()).toBe(shouldCancel ? defaultOpen : !defaultOpen);
        wrapper.unmount();
      }
    }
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
        const wrapper = mount(Select, {
          props: {
            options,
            defaultValue: `v-${iIdx}`,
            onChange: (_value: unknown, details: ChangeDetails<string>) => {
              if (shouldCancel) details.cancel();
            },
          },
          attachTo: document.body,
        });
        try {
          const api = (wrapper.vm as unknown as { api: SelectApi }).api;
          api.select(`v-${nIdx}`);
          expect(api.getValue()).toBe(shouldCancel ? `v-${iIdx}` : `v-${nIdx}`);
        } finally {
          wrapper.unmount();
        }
      },
      { runs: 40, seed: 0x205 },
    );
  });

  it("Field wires aria-labelledby / aria-describedby and renders description children", () => {
    forall(
      gen.record({
        id: gen.string("abcdef0123456789", 3, 8),
        label: gen.string("abcdefghijklmnopqrstuvwxyz", 3, 12),
        hint: gen.string("abcdefghijklmnopqrstuvwxyz", 3, 12),
        controlKind: gen.pick(["number", "slider", "textarea", "segmented"] as const),
      }),
      ({ id, label, hint, controlKind }) => {
        const fieldId = `vf-${id}`;
        const wrapper = mount(Field, {
          props: { id: fieldId, label, hint },
          slots: {
            default: () =>
              controlKind === "number"
                ? h(NumberInput, { defaultValue: 1 })
                : controlKind === "slider"
                  ? h(Slider, { defaultValue: 50 })
                  : controlKind === "textarea"
                    ? h(Textarea)
                    : h(SegmentedControl, {
                        defaultValue: "a",
                        items: [
                          { value: "a", label: "A" },
                          { value: "b", label: "B" },
                        ],
                      }),
          },
          attachTo: document.body,
        });
        try {
          const host = wrapper.element as HTMLElement;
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
          expect(labelTextFromIds(labelledBy) || ariaLabel || forLabel).toBe(label);
          expect(labelTextFromIds(target!.getAttribute("aria-describedby"))).toBe(hint);
        } finally {
          wrapper.unmount();
        }
      },
      { runs: 40, seed: 0x206 },
    );

    // Description-list children render as the field's control (d3b2f917)
    const descField = mount(Field, {
      props: {
        id: "desc-field",
        label: "Username",
        children: [{ tag: "input", attrs: { type: "text", id: "desc-field-control" } }],
      },
      attachTo: document.body,
    });
    const input = (descField.element as HTMLElement).querySelector("input");
    expect(input).not.toBeNull();
    expect((descField.element as HTMLElement).querySelector("label")?.textContent).toBe("Username");
    descField.unmount();
  });

  it("Drawer defaults to bottom edge when side is omitted", async () => {
    for (const explicitSide of [undefined, "top", "right", "bottom", "left"] as const) {
      const wrapper = mount(Drawer, {
        props: {
          open: true,
          label: "Panel",
          ...(explicitSide === undefined ? {} : { side: explicitSide }),
        },
        attachTo: document.body,
      });
      await nextTick();
      await nextTick();
      const panel = document.body.querySelector<HTMLElement>('[data-slot="drawer-content"]');
      expect(panel).not.toBeNull();
      expect(panel!.getAttribute("data-side")).toBe(explicitSide ?? "bottom");
      wrapper.unmount();
    }
  });

  it("SegmentedControl honors ChangeDetails/cancel() and Rating v-model reaches primitive", async () => {
    forall(
      gen.record({
        segCount: gen.int(2, 5),
        segTarget: gen.int(0, 4),
        segCancel: gen.bool(),
      }),
      ({ segCount, segTarget, segCancel }) => {
        const items = Array.from({ length: segCount }, (_, i) => ({
          value: `s-${i}`,
          label: `Seg ${i}`,
        }));
        const accepted: string[] = [];
        let reason = "";
        const wrapper = mount(SegmentedControl, {
          props: {
            items,
            defaultValue: "s-0",
            onChange: (value: string, details: ChangeDetails<string>) => {
              reason = details.reason;
              if (segCancel) {
                details.cancel();
                return;
              }
              accepted.push(value);
            },
          },
          attachTo: document.body,
        });
        try {
          const api = (wrapper.vm as unknown as { api: SegmentedControlApi }).api;
          const idx = segTarget % segCount;
          api.setValue(`s-${idx}`);
          if (idx !== 0) {
            expect(reason).toBe("imperative");
            expect(accepted).toEqual(segCancel ? [] : [`s-${idx}`]);
          }
        } finally {
          wrapper.unmount();
        }
      },
      { runs: 30, seed: 0x208 },
    );

    // Rating v-model updates when value changes via user click
    for (const initial of [1, 2, 3]) {
      const rating = ref(initial);
      const Host = defineComponent({
        setup: () => () =>
          h(Rating, {
            modelValue: rating.value,
            "onUpdate:modelValue": (v: number) => {
              rating.value = v;
            },
          }),
      });
      const wrapper = mount(Host, { attachTo: document.body });
      const stars = [...(wrapper.element as HTMLElement).querySelectorAll<HTMLElement>('[data-part="star"]')];
      const target = initial === 4 ? 2 : 4;
      stars[target - 1]!.click();
      await nextTick();
      expect(rating.value).toBe(target);
      expect((wrapper.element as HTMLElement).getAttribute("aria-valuenow")).toBe(String(target));
      wrapper.unmount();
    }
  });

  it("Combobox compound & Autocomplete maintain filtering and selection invariants", async () => {
    const items = [
      { value: "berlin", label: "Berlin" },
      { value: "bern", label: "Bern" },
      { value: "oslo", label: "Oslo" },
    ];
    for (const query of ["", "b", "ber", "os", "zzz"]) {
      let selected: unknown;
      const combo = mount(
        defineComponent({
          setup: () => () =>
            h(
              Combobox,
              { onChange: (v: unknown) => (selected = v) },
              {
                default: () => [
                  h(ComboboxInput),
                  h(ComboboxContent, null, () => [
                    h(ComboboxList, null, () =>
                      items.map((item) =>
                        h(ComboboxItem, { key: item.value, value: item.value, label: item.label }, () => [
                          h(ComboboxItemText),
                        ]),
                      ),
                    ),
                  ]),
                ],
              },
            ),
        }),
        { attachTo: document.body },
      );
      await nextTick();
      const input = document.querySelector<HTMLInputElement>('[data-part="input"]')!;
      input.value = query;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await nextTick();
      const visible = [...document.querySelectorAll<HTMLElement>('[role="option"][data-value]')];
      const expected = items.filter((item) => item.label.toLowerCase().includes(query));
      expect(visible.map((el) => el.dataset["value"])).toEqual(expected.map((e) => e.value));
      if (visible.length > 0) {
        visible[0]!.click();
        await nextTick();
        expect(selected).toBe(visible[0]!.dataset["value"]);
      }
      combo.unmount();

      const auto = mount(Autocomplete, {
        props: { options: ["Berlin", "Bern", "Oslo"], defaultOpen: true },
        attachTo: document.body,
      });
      await nextTick();
      const autoInput = (auto.element as HTMLElement).querySelector<HTMLInputElement>('[data-part="input"]')!;
      autoInput.value = query;
      autoInput.dispatchEvent(new Event("input", { bubbles: true }));
      await nextTick();
      const autoVisible = [...(auto.element as HTMLElement).querySelectorAll<HTMLElement>('[role="option"]')];
      expect(autoVisible).toHaveLength(expected.length);
      auto.unmount();
    }
  });

  it("OtpInput falls back to core default label and Resizable forwards layoutChange once", () => {
    forall(
      gen.int(4, 8),
      (length) => {
        const wrapper = mount(OtpInput, { props: { length }, attachTo: document.body });
        try {
          const root = wrapper.element as HTMLElement;
          expect(root.getAttribute("aria-label")).toBe("Verification code");
          expect(root.querySelectorAll("input")).toHaveLength(length);
        } finally {
          wrapper.unmount();
        }
      },
      { runs: 20, seed: 0x20a },
    );

    forall(
      gen.int(20, 75),
      (size) => {
        const changes: unknown[] = [];
        const wrapper = mount(Resizable, {
          props: {
            panels: [
              { id: "a", defaultSize: 50 },
              { id: "b", defaultSize: 50 },
            ],
            label: "Split",
            onLayoutChange: (sizes: number[]) => changes.push(sizes),
          },
          attachTo: document.body,
        });
        try {
          const api = (wrapper.vm as unknown as { api: ResizableController }).api;
          api.resize("a", size);
          expect(changes).toHaveLength(size === 50 ? 0 : 1);
          if (size !== 50) {
            expect(api.sizes()[0]).toBe(size);
          }
        } finally {
          wrapper.unmount();
        }
      },
      { runs: 25, seed: 0x20b },
    );
  });
});

describe("historical fix regressions (property-based)", () => {
  it("abc88768: every v-for item is one carousel slide for any item count, and a comment adds none", () => {
    forall(
      gen.record({
        count: gen.int(0, 6),
        comments: gen.int(0, 2),
      }),
      ({ count, comments }) => {
        const names = Array.from({ length: count }, (_, i) => `Slide ${i}`);
        const Host = defineComponent({
          render: () =>
            h(Carousel, { label: "Gallery" }, {
              default: () => [
                h(Fragment, null, names.map((name) => h("div", { key: name }, name))),
                ...Array.from({ length: comments }, () => h(Comment, null, "v-if")),
              ],
            }),
        });
        const wrapper = mount(Host, { attachTo: document.body });
        try {
          expect(wrapper.findAll('[data-part="slide"]').map((slide) => slide.text())).toEqual(names);
        } finally {
          wrapper.unmount();
        }
      },
      { runs: 20, seed: 0xabc88 },
    );
  });

  it("0dc840b0: a Rating v-model value is the value the stars report, for any value from 0 to 5", () => {
    forall(
      gen.int(0, 5),
      (value) => {
        const Host = defineComponent({
          setup: () => () => h(Rating, { modelValue: value, max: 5 }),
        });
        const wrapper = mount(Host, { attachTo: document.body });
        try {
          const root = wrapper.element as HTMLElement;
          const slider = root.matches("[role='slider']") ? root : root.querySelector("[role='slider']");
          expect(slider?.getAttribute("aria-valuenow")).toBe(String(value));
        } finally {
          wrapper.unmount();
        }
      },
      { runs: 20, seed: 0x0dc84 },
    );
  });

  it("5a6f4520: a press handler's returned promise holds Button pending, across repeated presses", async () => {
    const mounted: { root: HTMLElement; unmount: () => void; calls: number }[] = [];
    forall(
      gen.int(1, 3),
      (presses) => {
        const calls: number[] = [];
        const handler = (): Promise<never> => {
          calls.push(calls.length + 1);
          return new Promise<never>(() => {});
        };
        const wrapper = mount(Button, {
          props: { label: "Save", onClick: handler },
          attachTo: document.body,
        });
        const root = wrapper.element as HTMLElement;
        for (let i = 0; i < presses; i += 1) root.click();
        mounted.push({ root, unmount: () => wrapper.unmount(), calls: calls.length });
      },
      { runs: 20, seed: 0x5a6f4 },
    );
    await nextTick();
    for (const entry of mounted) {
      expect(entry.calls).toBe(1);
      expect(entry.root.getAttribute("data-state")).toBe("pending");
      entry.unmount();
    }
  });
});
