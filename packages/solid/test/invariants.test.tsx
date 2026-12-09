// Bounded model checking (exploreModel) and property-based invariant suite for @bevelo/solid.
// Verifies controlled/uncontrolled parity, details.cancel() veto, aria-*/data-* coherence,
// disabled guards, OverlayController promise lifecycle, and unmount cleanup on real components.

import { createSignal } from "solid-js";
import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { setLayerRoot } from "@bevelo/core";
import type { AccordionItem, ListboxOption, PrimitiveTabsItem } from "@bevelo/core";
import { exploreModel, forall, gen } from "../../../scripts/lib/verify-kit";
import { Accordion, createAccordionController } from "../src/accordion";
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemText,
  ComboboxList,
} from "../src/combobox";
import { Dialog, createDialogController } from "../src/dialog";
import { createOverlayController } from "../src/overlay-controller";
import { Select, createSelectController } from "../src/select";
import { Tabs } from "../src/tabs";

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

const cleanupDom = (): void => {
  document.body.innerHTML = "";
  setLayerRoot(undefined);
};

afterEach(cleanupDom);

describe("@bevelo/solid bounded model checking & invariants", () => {
  it("Dialog model: controlled/uncontrolled parity, cancel() veto, ARIA coherence, and unmount cleanup", () => {
    type Action = "toggleVeto" | "hostTrue" | "hostFalse" | "apiOpen" | "apiClose" | "escape" | "unmount";
    interface ModelState {
      readonly controlled: boolean;
      readonly veto: boolean;
      readonly hostOpen: boolean;
      readonly open: boolean;
      readonly mounted: boolean;
      readonly trace: readonly Action[];
    }

    const replay = (controlled: boolean, trace: readonly Action[]): Omit<ModelState, "trace"> => {
      cleanupDom();
      let veto = false;
      const [hostOpen, setHostOpen] = createSignal(false);
      const controller = createDialogController();
      const { unmount } = mount(() => (
        <Dialog
          {...(controlled ? { open: hostOpen() } : { defaultOpen: false })}
          label="Model Dialog"
          controller={controller}
          onOpenChange={(next, details) => {
            if (veto) {
              details.cancel();
              return;
            }
            if (controlled) {
              // Host accepts programmatic open/close only through explicit host actions;
              // user/api requests mirror controlled refusal unless synced by host action.
              void next;
            }
          }}
        >
          Body
        </Dialog>
      ));
      let mounted = true;
      try {
        for (const action of trace) {
          if (!mounted) continue;
          switch (action) {
            case "toggleVeto":
              veto = !veto;
              break;
            case "hostTrue":
              if (controlled) setHostOpen(true);
              break;
            case "hostFalse":
              if (controlled) setHostOpen(false);
              break;
            case "apiOpen":
              controller.open();
              break;
            case "apiClose":
              controller.close();
              break;
            case "escape":
              document.body.dispatchEvent(
                new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
              );
              break;
            case "unmount":
              unmount();
              mounted = false;
              break;
          }
        }

        if (!mounted) {
          expect(document.querySelector('[role="dialog"]')).toBeNull();
          expect(document.querySelector("[data-dialog-backdrop]")).toBeNull();
          return { controlled, veto, hostOpen: hostOpen(), open: false, mounted: false };
        }

        const panel = document.querySelector<HTMLElement>('[role="dialog"]');
        expect(panel).not.toBeNull();
        const isOpen = panel!.getAttribute("data-state") === "open" && !panel!.hasAttribute("hidden");
        expect(panel!.getAttribute("aria-modal")).toBe("true");
        if (controlled) {
          expect(isOpen).toBe(hostOpen());
        }
        return { controlled, veto, hostOpen: hostOpen(), open: isOpen, mounted: true };
      } finally {
        if (mounted) unmount();
        cleanupDom();
      }
    };

    for (const controlled of [false, true]) {
      const result = exploreModel<ModelState, Action>({
        initial: () => ({ ...replay(controlled, []), trace: [] }),
        key: (s) => `${s.controlled}:${s.veto}:${s.hostOpen}:${s.open}:${s.mounted}`,
        actions: (s) =>
          !s.mounted
            ? []
            : controlled
              ? ["toggleVeto", "hostTrue", "hostFalse", "apiOpen", "apiClose", "escape", "unmount"]
              : ["toggleVeto", "apiOpen", "apiClose", "escape", "unmount"],
        step: (_state, action) => {
          const nextTrace = [..._state.trace, action];
          return { ...replay(controlled, nextTrace), trace: nextTrace };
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
    }
  });

  it("Tabs model: active/panel coherence, disabled guard, cancel() veto, and controlled parity", () => {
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
      const [hostVal, setHostVal] = createSignal("a");
      const { host, unmount } = mount(() => (
        <Tabs
          items={items}
          {...(controlled ? { value: hostVal() } : { defaultValue: "a" })}
          changeDetails={true}
          onChange={(_next, details) => {
            if (veto) details.cancel();
          }}
        />
      ));
      let mounted = true;
      try {
        const tabs = (): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('[role="tab"]')];
        const panels = (): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('[role="tabpanel"]')];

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
              if (controlled) setHostVal("a");
              break;
            case "hostC":
              if (controlled) setHostVal("c");
              break;
            case "unmount":
              unmount();
              mounted = false;
              break;
          }
        }

        if (!mounted) {
          expect(host.querySelectorAll('[role="tab"]')).toHaveLength(0);
          return { controlled, veto, hostVal: hostVal(), active: "", mounted: false };
        }

        const selectedTabs = tabs().filter((t) => t.getAttribute("aria-selected") === "true");
        expect(selectedTabs).toHaveLength(1);
        const activeTab = selectedTabs[0]!;
        expect(activeTab.getAttribute("aria-disabled")).not.toBe("true");
        const activeValue = items[tabs().indexOf(activeTab)]?.value ?? "";
        const visiblePanels = panels().filter((p) => !p.hasAttribute("hidden"));
        expect(visiblePanels).toHaveLength(1);
        expect(visiblePanels[0]!.id).toBe(activeTab.getAttribute("aria-controls"));
        return { controlled, veto, hostVal: hostVal(), active: activeValue, mounted: true };
      } finally {
        if (mounted) unmount();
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
  });

  it("Select model: open/selection/disabled/veto invariants and portal cleanup", () => {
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
      const controller = createSelectController();
      const { host, unmount } = mount(() => (
        <Select
          options={options}
          clearable={true}
          controller={controller}
          onChange={(_val, details) => {
            if (veto) details.cancel();
          }}
        />
      ));
      let mounted = true;
      try {
        for (const action of trace) {
          if (!mounted) continue;
          switch (action) {
            case "toggleVeto":
              veto = !veto;
              break;
            case "open":
              controller.open();
              break;
            case "close":
              controller.close();
              break;
            case "selectA":
              controller.select("a");
              break;
            case "selectB":
              controller.select("b");
              break;
            case "selectC":
              controller.select("c");
              break;
            case "clear":
              controller.clear();
              break;
            case "unmount":
              unmount();
              mounted = false;
              break;
          }
        }

        if (!mounted) {
          expect(document.querySelector('[data-slot="select-content"]')).toBeNull();
          return { veto, open: false, value: undefined, mounted: false };
        }

        const trigger = host.querySelector<HTMLElement>('[data-part="button"]')!;
        const isOpen = controller.isOpen();
        expect(trigger.getAttribute("aria-expanded")).toBe(isOpen ? "true" : "false");
        const val = controller.getValue() as string | undefined;
        return { veto, open: isOpen, value: val, mounted: true };
      } finally {
        if (mounted) unmount();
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
  }, 60_000);

  it("Combobox compound model: filtering, aria-activedescendant coherence, disabled guard, and unmount", () => {
    type Action = "typeEmpty" | "typeBer" | "typeZ" | "arrowDown" | "enter" | "clear" | "unmount";
    interface ModelState {
      readonly query: string;
      readonly open: boolean;
      readonly value: string | undefined;
      readonly visibleCount: number;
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
      let selected: string | undefined;
      const { unmount } = mount(() => (
        <Combobox onChange={(v) => (selected = v as string | undefined)}>
          <ComboboxInput />
          <ComboboxContent keepMounted={true}>
            <ComboboxList>
              {items.map((item) => (
                <ComboboxItem value={item.value} label={item.label} disabled={item.disabled}>
                  <ComboboxItemText />
                </ComboboxItem>
              ))}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      ));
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
            case "clear":
              document.querySelector<HTMLButtonElement>('[data-part="clear"]')?.click();
              break;
            case "unmount":
              unmount();
              mounted = false;
              break;
          }
        }

        if (!mounted) {
          expect(document.querySelector('[data-part="input"]')).toBeNull();
          return { query: "", open: false, value: undefined, visibleCount: 0, mounted: false };
        }

        const inp = input();
        const visible = [...document.querySelectorAll<HTMLElement>('[role="option"][data-value]')];
        const open = inp.getAttribute("aria-expanded") === "true";
        const activeId = inp.getAttribute("aria-activedescendant");
        if (activeId !== null && activeId !== "") {
          const activeEl = visible.find((el) => el.id === activeId);
          expect(activeEl).toBeDefined();
        }
        return {
          query: inp.value,
          open,
          value: selected,
          visibleCount: visible.length,
          mounted: true,
        };
      } finally {
        if (mounted) unmount();
        cleanupDom();
      }
    };

    const result = exploreModel<ModelState, Action>({
      initial: () => ({ ...replay([]), trace: [] }),
      key: (s) => `${s.query}:${s.open}:${s.value ?? ""}:${s.visibleCount}:${s.mounted}`,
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
          name: "z-query-yields-zero-options",
          check: (s) => !s.mounted || s.query !== "z" || s.visibleCount === 0,
        },
      ],
      maxDepth: 4,
      maxStates: 48,
    });
    expect(result.ok, result.ok ? "" : `${result.violation}: ${result.detail}`).toBe(true);
  });

  it("OverlayController enforces single unresolved promise & replaced settlement; Accordion respects mode/collapsible/disabled", async () => {
    const outcomes: { reason: string; returnValue: unknown }[] = [];
    await (async () => {
      const ctrl = createOverlayController<string, string>();
      const p1 = ctrl.open({ payload: "first" }).then((r) => outcomes.push({ reason: r.reason, returnValue: r.returnValue }));
      const p2 = ctrl.open({ payload: "second" }).then((r) => outcomes.push({ reason: r.reason, returnValue: r.returnValue }));
      await p1;
      expect(outcomes).toEqual([{ reason: "replaced", returnValue: undefined }]);
      ctrl.close("done");
      await p2;
      expect(outcomes[1]).toEqual({ reason: "imperative", returnValue: "done" });
    })();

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
        const ctrl = createAccordionController();
        const { host, unmount } = mount(() => (
          <Accordion
            items={items}
            type={multiple ? "multiple" : "single"}
            collapsible={collapsible}
            defaultValue={["a"]}
            controller={ctrl}
          />
        ));
        try {
          const triggers = [...host.querySelectorAll<HTMLElement>('[data-part="trigger"]')];
          for (const idx of actions) {
            triggers[idx]!.click();
            const expanded = triggers.map((t) => t.getAttribute("aria-expanded") === "true");
            expect(expanded[1]).toBe(false);
            if (!multiple) {
              expect(expanded.filter(Boolean).length).toBeLessThanOrEqual(1);
              if (!collapsible) {
                expect(expanded.filter(Boolean).length).toBe(1);
              }
            }
          }
        } finally {
          unmount();
        }
      },
      { runs: 40, seed: 0x111 },
    );
  });
});
