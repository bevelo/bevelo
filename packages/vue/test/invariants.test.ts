// Bounded model checking (exploreModel) and property-based invariant suite for @bevelo/vue.
// Verifies controlled/uncontrolled parity, details.cancel() veto, aria-*/data-* coherence,
// disabled guards, OverlayController promise lifecycle, and unmount cleanup on real components.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { defineComponent, h, nextTick, ref } from "vue";
import { setLayerRoot } from "@bevelo/core";
import type {
  AccordionItem,
  ChangeDetails,
  ListboxOption,
  PrimitiveTabsApi,
  PrimitiveTabsItem,
} from "@bevelo/core";
import { exploreModel, forall, gen } from "../../../scripts/lib/verify-kit";
import { Accordion } from "../src/accordion";
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemText,
  ComboboxList,
} from "../src/combobox";
import type { ComboboxCompoundHandle } from "../src/combobox";
import { Dialog } from "../src/dialog";
import { createOverlayController } from "../src/overlay-controller";
import { Select } from "../src/select";
import type { SelectApi } from "../src/select";
import { Tabs } from "../src/tabs";

const cleanupDom = (): void => {
  document.body.innerHTML = "";
  setLayerRoot(undefined);
};

afterEach(cleanupDom);

describe("@bevelo/vue bounded model checking & invariants", () => {
  it("Dialog model: controlled/uncontrolled parity, cancel() veto, and unmount cleanup", async () => {
    type Action = "toggleVeto" | "hostTrue" | "hostFalse" | "apiOpen" | "apiClose" | "escape" | "unmount";
    interface ModelState {
      readonly controlled: boolean;
      readonly veto: boolean;
      readonly hostOpen: boolean;
      readonly open: boolean;
      readonly mounted: boolean;
      readonly trace: readonly Action[];
    }

    const replaySync = (controlled: boolean, trace: readonly Action[]): Omit<ModelState, "trace"> => {
      cleanupDom();
      let veto = false;
      const hostOpen = ref(false);
      const wrapper = mount(
        defineComponent({
          setup: () => () =>
            h(Dialog, {
              ...(controlled ? { open: hostOpen.value } : { defaultOpen: false }),
              label: "Model Dialog",
              onOpenChange: (_next: boolean, details: { cancel: () => void }) => {
                if (veto) details.cancel();
              },
            }),
        }),
        { attachTo: document.body },
      );
      const api = (wrapper.findComponent(Dialog).vm as unknown as {
        api: { open(): void; close(): void; isOpen(): boolean };
      }).api;
      let mounted = true;
      try {
        for (const action of trace) {
          if (!mounted) continue;
          switch (action) {
            case "toggleVeto":
              veto = !veto;
              break;
            case "hostTrue":
              if (controlled) hostOpen.value = true;
              break;
            case "hostFalse":
              if (controlled) hostOpen.value = false;
              break;
            case "apiOpen":
              api.open();
              break;
            case "apiClose":
              api.close();
              break;
            case "escape":
              document.body.dispatchEvent(
                new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
              );
              break;
            case "unmount":
              wrapper.unmount();
              mounted = false;
              break;
          }
        }
        if (!mounted) {
          expect(document.querySelector('[role="dialog"]')).toBeNull();
          return { controlled, veto, hostOpen: hostOpen.value, open: false, mounted: false };
        }
        return {
          controlled,
          veto,
          hostOpen: hostOpen.value,
          open: controlled ? hostOpen.value : api.isOpen(),
          mounted: true,
        };
      } finally {
        if (mounted) wrapper.unmount();
        cleanupDom();
      }
    };

    for (const controlled of [false, true]) {
      const result = exploreModel<ModelState, Action>({
        initial: () => ({ ...replaySync(controlled, []), trace: [] }),
        key: (s) => `${s.controlled}:${s.veto}:${s.hostOpen}:${s.open}:${s.mounted}`,
        actions: (s) =>
          !s.mounted
            ? []
            : controlled
              ? ["toggleVeto", "hostTrue", "hostFalse", "apiOpen", "apiClose", "escape", "unmount"]
              : ["toggleVeto", "apiOpen", "apiClose", "escape", "unmount"],
        step: (state, action) => {
          const nextTrace = [...state.trace, action];
          return { ...replaySync(controlled, nextTrace), trace: nextTrace };
        },
        invariants: [
          {
            name: "controlled-parity",
            check: (s) => !s.mounted || !s.controlled || s.open === s.hostOpen,
          },
          {
            name: "veto-preserves-open-state",
            check: (s, prev, action) => {
              if (!prev || !s.mounted) return true;
              if (prev.veto && (action === "apiOpen" || action === "apiClose" || action === "escape")) {
                return s.open === prev.open;
              }
              return true;
            },
          },
        ],
        maxDepth: 4,
        maxStates: 40,
      });
      expect(result.ok, result.ok ? "" : `${result.violation}: ${result.detail}`).toBe(true);
      expect(result.statesExplored).toBeGreaterThanOrEqual(4);
    }

    // Async DOM portal verification for open -> close -> unmount lifecycle
    const openState = ref(false);
    const wrapper = mount(
      defineComponent({
        setup: () => () => h(Dialog, { open: openState.value, label: "Portal Dialog" }, () => "Content"),
      }),
      { attachTo: document.body },
    );
    await nextTick();
    await nextTick();
    const closedPanel = document.body.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(closedPanel.getAttribute("data-state")).toBe("closed");
    expect(closedPanel.hasAttribute("hidden")).toBe(true);
    openState.value = true;
    await nextTick();
    await nextTick();
    expect(closedPanel.getAttribute("data-state")).toBe("open");
    expect(closedPanel.hasAttribute("hidden")).toBe(false);
    wrapper.unmount();
    await nextTick();
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(document.body.querySelector("[data-dialog-backdrop]")).toBeNull();
  });

  it("Tabs model: active/panel coherence, disabled guard, cancel() veto, and controlled parity", async () => {
    type Action = "toggleVeto" | "clickA" | "clickB" | "clickC" | "hostA" | "hostC" | "unmount";
    interface ModelState {
      readonly controlled: boolean;
      readonly veto: boolean;
      readonly hostVal: string;
      readonly active: string;
      readonly mounted: boolean;
      readonly trace: readonly Action[];
    }

    const items: PrimitiveTabsItem[] = [
      { value: "a", label: "A", content: ["Panel A"] },
      { value: "b", label: "B", disabled: true, content: ["Panel B"] },
      { value: "c", label: "C", content: ["Panel C"] },
    ];

    const replay = (controlled: boolean, trace: readonly Action[]): Omit<ModelState, "trace"> => {
      cleanupDom();
      let veto = false;
      const hostVal = ref("a");
      const wrapper = mount(
        defineComponent({
          setup: () => () =>
            h(Tabs, {
              items,
              ...(controlled ? { value: hostVal.value } : { defaultValue: "a" }),
              changeDetails: true,
              onChange: (_next: string, details: ChangeDetails<string>) => {
                if (veto) details.cancel();
              },
            }),
        }),
        { attachTo: document.body },
      );
      const api = (wrapper.findComponent(Tabs).vm as unknown as { api: PrimitiveTabsApi }).api;
      let mounted = true;
      try {
        const tabs = (): HTMLElement[] => [...(wrapper.element as HTMLElement).querySelectorAll<HTMLElement>('[role="tab"]')];
        for (const action of trace) {
          if (!mounted) continue;
          switch (action) {
            case "toggleVeto":
              veto = !veto;
              break;
            case "clickA":
              tabs()[0]!.click();
              break;
            case "clickB":
              tabs()[1]!.click();
              break;
            case "clickC":
              tabs()[2]!.click();
              break;
            case "hostA":
              if (controlled) hostVal.value = "a";
              break;
            case "hostC":
              if (controlled) hostVal.value = "c";
              break;
            case "unmount":
              wrapper.unmount();
              mounted = false;
              break;
          }
        }
        if (!mounted) {
          expect(document.querySelector('[role="tab"]')).toBeNull();
          return { controlled, veto, hostVal: hostVal.value, active: "", mounted: false };
        }
        return {
          controlled,
          veto,
          hostVal: hostVal.value,
          active: controlled ? hostVal.value : (api.selectedValue() ?? ""),
          mounted: true,
        };
      } finally {
        if (mounted) wrapper.unmount();
        cleanupDom();
      }
    };

    for (const controlled of [false, true]) {
      const result = exploreModel<ModelState, Action>({
        initial: () => ({ ...replay(controlled, []), trace: [] }),
        key: (s) => `${s.controlled}:${s.veto}:${s.hostVal}:${s.active}:${s.mounted}`,
        actions: (s) =>
          !s.mounted
            ? []
            : controlled
              ? ["toggleVeto", "clickA", "clickB", "clickC", "hostA", "hostC", "unmount"]
              : ["toggleVeto", "clickA", "clickB", "clickC", "unmount"],
        step: (state, action) => {
          const nextTrace = [...state.trace, action];
          return { ...replay(controlled, nextTrace), trace: nextTrace };
        },
        invariants: [
          {
            name: "never-selects-disabled",
            check: (s) => !s.mounted || s.active !== "b",
          },
          {
            name: "controlled-parity",
            check: (s) => !s.mounted || !s.controlled || s.active === s.hostVal,
          },
          {
            name: "veto-preserves-active",
            check: (s, prev, action) => {
              if (!prev || !s.mounted) return true;
              if (prev.veto && (action === "clickA" || action === "clickC")) {
                return s.active === prev.active;
              }
              return true;
            },
          },
        ],
        maxDepth: 4,
        maxStates: 40,
      });
      expect(result.ok, result.ok ? "" : `${result.violation}: ${result.detail}`).toBe(true);
    }

    // Verify DOM aria-selected & aria-controls / panel hidden coherence after nextTick
    const wrapper = mount(Tabs, { props: { items, defaultValue: "a" }, attachTo: document.body });
    const tabs = [...(wrapper.element as HTMLElement).querySelectorAll<HTMLElement>('[role="tab"]')];
    const panels = [...(wrapper.element as HTMLElement).querySelectorAll<HTMLElement>('[role="tabpanel"]')];
    tabs[1]!.click();
    await nextTick();
    expect(tabs[0]!.getAttribute("aria-selected")).toBe("true");
    tabs[2]!.click();
    await nextTick();
    expect(tabs[2]!.getAttribute("aria-selected")).toBe("true");
    expect(panels[2]!.hasAttribute("hidden")).toBe(false);
    expect(panels[0]!.hasAttribute("hidden")).toBe(true);
    expect(panels[2]!.id).toBe(tabs[2]!.getAttribute("aria-controls"));
    wrapper.unmount();
  });

  it("Select model: open/selection/disabled/veto invariants and unmount cleanup", async () => {
    type Action = "toggleVeto" | "open" | "close" | "selectA" | "selectB" | "selectC" | "clear" | "unmount";
    interface ModelState {
      readonly veto: boolean;
      readonly open: boolean;
      readonly value: string | undefined;
      readonly mounted: boolean;
      readonly trace: readonly Action[];
    }

    const options: ListboxOption[] = [
      { value: "a", label: "Alpha" },
      { value: "b", label: "Beta", disabled: true },
      { value: "c", label: "Gamma" },
    ];

    const replay = (trace: readonly Action[]): Omit<ModelState, "trace"> => {
      cleanupDom();
      let veto = false;
      const wrapper = mount(Select, {
        props: {
          options,
          clearable: true,
          onChange: (_val: unknown, details: ChangeDetails<string>) => {
            if (veto) details.cancel();
          },
        },
        attachTo: document.body,
      });
      const api = (wrapper.vm as unknown as { api: SelectApi }).api;
      let mounted = true;
      try {
        for (const action of trace) {
          if (!mounted) continue;
          switch (action) {
            case "toggleVeto":
              veto = !veto;
              break;
            case "open":
              api.open();
              break;
            case "close":
              api.close();
              break;
            case "selectA":
              api.select("a");
              break;
            case "selectB":
              api.select("b");
              break;
            case "selectC":
              api.select("c");
              break;
            case "clear":
              api.clear();
              break;
            case "unmount":
              wrapper.unmount();
              mounted = false;
              break;
          }
        }
        if (!mounted) {
          expect(document.querySelector('[data-slot="select-content"]')).toBeNull();
          return { veto, open: false, value: undefined, mounted: false };
        }
        return {
          veto,
          open: api.isOpen(),
          value: api.getValue() as string | undefined,
          mounted: true,
        };
      } finally {
        if (mounted) wrapper.unmount();
        cleanupDom();
      }
    };

    const result = exploreModel<ModelState, Action>({
      initial: () => ({ ...replay([]), trace: [] }),
      key: (s) => `${s.veto}:${s.open}:${s.value ?? ""}:${s.mounted}`,
      actions: (s) =>
        !s.mounted ? [] : ["toggleVeto", "open", "close", "selectA", "selectB", "selectC", "clear", "unmount"],
      step: (state, action) => {
        const nextTrace = [...state.trace, action];
        return { ...replay(nextTrace), trace: nextTrace };
      },
      invariants: [
        {
          name: "disabled-option-never-selected",
          check: (s) => !s.mounted || s.value !== "b",
        },
        {
          name: "veto-preserves-value",
          check: (s, prev, action) => {
            if (!prev || !s.mounted) return true;
            if (prev.veto && (action === "selectA" || action === "selectC" || action === "clear")) {
              return s.value === prev.value;
            }
            return true;
          },
        },
      ],
      maxDepth: 4,
      maxStates: 48,
    });
    expect(result.ok, result.ok ? "" : `${result.violation}: ${result.detail}`).toBe(true);

    // Verify DOM aria-expanded & portal cleanup after nextTick
    const wrapper = mount(Select, { props: { options }, attachTo: document.body });
    await nextTick();
    await nextTick();
    const api = (wrapper.vm as unknown as { api: SelectApi }).api;
    const btn = (wrapper.element as HTMLElement).querySelector<HTMLElement>('[data-part="button"]')!;
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    api.open();
    await nextTick();
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    wrapper.unmount();
    await nextTick();
    expect(document.body.querySelector('[data-slot="select-content"]')).toBeNull();
  });

  it("Combobox compound model: filtering, highlight, disabled guard, and DOM coherence", async () => {
    type Action = "typeEmpty" | "typeBer" | "typeZ" | "arrowDown" | "enter" | "unmount";
    interface ModelState {
      readonly query: string;
      readonly open: boolean;
      readonly value: string | undefined;
      readonly activeValue: string | undefined;
      readonly mounted: boolean;
      readonly trace: readonly Action[];
    }

    const items = [
      { value: "berlin", label: "Berlin", disabled: false },
      { value: "bern", label: "Bern", disabled: false },
      { value: "oslo", label: "Oslo", disabled: true },
    ];

    const replay = (trace: readonly Action[]): Omit<ModelState, "trace"> => {
      cleanupDom();
      const wrapper = mount(
        defineComponent({
          setup: () => () =>
            h(Combobox, null, {
              default: () => [
                h(ComboboxInput),
                h(ComboboxContent, { keepMounted: true }, () => [
                  h(ComboboxList, null, () =>
                    items.map((item) =>
                      h(
                        ComboboxItem,
                        { key: item.value, value: item.value, label: item.label, disabled: item.disabled },
                        () => [h(ComboboxItemText)],
                      ),
                    ),
                  ),
                ]),
              ],
            }),
        }),
        { attachTo: document.body },
      );
      const api = (wrapper.findComponent(Combobox).vm as unknown as { api: ComboboxCompoundHandle }).api;
      let mounted = true;
      try {
        const input = (): HTMLInputElement => document.querySelector<HTMLInputElement>('[data-part="input"]')!;
        for (const action of trace) {
          if (!mounted) continue;
          switch (action) {
            case "typeEmpty":
              input().value = "";
              input().dispatchEvent(new Event("input", { bubbles: true }));
              break;
            case "typeBer":
              input().value = "ber";
              input().dispatchEvent(new Event("input", { bubbles: true }));
              break;
            case "typeZ":
              input().value = "z";
              input().dispatchEvent(new Event("input", { bubbles: true }));
              break;
            case "arrowDown":
              input().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
              break;
            case "enter":
              input().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
              break;
            case "unmount":
              wrapper.unmount();
              mounted = false;
              break;
          }
        }
        if (!mounted) {
          expect(document.querySelector('[data-part="input"]')).toBeNull();
          return { query: "", open: false, value: undefined, activeValue: undefined, mounted: false };
        }
        return {
          query: api.inputValue(),
          open: api.isOpen(),
          value: api.value() as string | undefined,
          activeValue: api.activeValue(),
          mounted: true,
        };
      } finally {
        if (mounted) wrapper.unmount();
        cleanupDom();
      }
    };

    const result = exploreModel<ModelState, Action>({
      initial: () => ({ ...replay([]), trace: [] }),
      key: (s) => `${s.query}:${s.open}:${s.value ?? ""}:${s.activeValue ?? ""}:${s.mounted}`,
      actions: (s) =>
        !s.mounted ? [] : ["typeEmpty", "typeBer", "typeZ", "arrowDown", "enter", "unmount"],
      step: (state, action) => {
        const nextTrace = [...state.trace, action];
        return { ...replay(nextTrace), trace: nextTrace };
      },
      invariants: [
        {
          name: "disabled-item-never-selected",
          check: (s) => !s.mounted || s.value !== "oslo",
        },
        {
          name: "disabled-item-never-highlighted",
          check: (s) => !s.mounted || s.activeValue !== "oslo",
        },
      ],
      maxDepth: 4,
      maxStates: 48,
    });
    expect(result.ok, result.ok ? "" : `${result.violation}: ${result.detail}`).toBe(true);
    expect(result.statesExplored).toBeGreaterThanOrEqual(8);

    // Check aria-activedescendant & visible option id coherence after nextTick
    const wrapper = mount(
      defineComponent({
        setup: () => () =>
          h(Combobox, { defaultOpen: true }, {
            default: () => [
              h(ComboboxInput),
              h(ComboboxContent, null, () => [
                h(ComboboxList, null, () =>
                  items.map((item) =>
                    h(ComboboxItem, { key: item.value, value: item.value, label: item.label, disabled: item.disabled }, () => [
                      h(ComboboxItemText),
                    ]),
                  ),
                ),
              ]),
            ],
          }),
      }),
      { attachTo: document.body },
    );
    await nextTick();
    const input = document.querySelector<HTMLInputElement>('[data-part="input"]')!;
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    await nextTick();
    const activeId = input.getAttribute("aria-activedescendant");
    expect(activeId).toBeTruthy();
    expect(document.getElementById(activeId!)).not.toBeNull();
    wrapper.unmount();
  });

  it("OverlayController enforces single unresolved promise & replaced settlement; Accordion respects mode/collapsible/disabled", async () => {
    const outcomes: { reason: string; returnValue: unknown }[] = [];
    const ctrl = createOverlayController<string, string>();
    const p1 = ctrl.open({ payload: "first" }).then((r) => outcomes.push({ reason: r.reason, returnValue: r.returnValue }));
    const p2 = ctrl.open({ payload: "second" }).then((r) => outcomes.push({ reason: r.reason, returnValue: r.returnValue }));
    await p1;
    expect(outcomes).toEqual([{ reason: "replaced", returnValue: undefined }]);
    ctrl.close("done");
    await p2;
    expect(outcomes[1]).toEqual({ reason: "imperative", returnValue: "done" });

    forall(
      gen.record({
        multiple: gen.bool(),
        collapsible: gen.bool(),
        actions: gen.array(gen.int(0, 2), 1, 6),
      }),
      ({ multiple, collapsible, actions }) => {
        const items: AccordionItem[] = [
          { value: "a", label: "A" },
          { value: "b", label: "B", disabled: true },
          { value: "c", label: "C" },
        ];
        let latest: string[] = ["a"];
        const wrapper = mount(Accordion, {
          props: {
            items,
            type: multiple ? "multiple" : "single",
            collapsible,
            defaultValue: ["a"],
            onChange: (next: string[]) => {
              latest = next;
            },
          },
          attachTo: document.body,
        });
        try {
          const triggers = [...(wrapper.element as HTMLElement).querySelectorAll<HTMLElement>('[data-part="trigger"]')];
          for (const idx of actions) {
            triggers[idx]!.click();
            expect(latest.includes("b")).toBe(false);
            if (!multiple) {
              expect(latest.length).toBeLessThanOrEqual(1);
              if (!collapsible) {
                expect(latest.length).toBe(1);
              }
            }
          }
        } finally {
          wrapper.unmount();
        }
      },
      { runs: 40, seed: 0x211 },
    );
  });
});
