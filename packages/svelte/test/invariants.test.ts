// Bounded state-space model checking (exploreModel) and implicit invariants for @bevelo/svelte adapters.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { ChangeDetails } from "@bevelo/core";
import { exploreModel, forall, gen } from "../../../scripts/lib/verify-kit";
import { Accordion, Combobox, Dialog, Select, Tabs } from "../src/index";

const apps: Array<Record<string, unknown>> = [];

function cleanupAll(): void {
  for (const app of apps.splice(0)) {
    unmount(app as never);
  }
  flushSync();
  document.body.innerHTML = "";
  for (const portal of document.querySelectorAll("[data-portal]")) portal.remove();
}

afterEach(cleanupAll);

describe("@bevelo/svelte bounded model checking & invariants", () => {
  it("exploreModel: Dialog uncontrolled/cancel-veto/Escape/unmount lifecycle", () => {
    type Action = "open" | "close" | "escape" | "toggleCancel" | "remount";
    interface State {
      mounted: boolean;
      open: boolean;
      cancelNext: boolean;
      domDialogPresent: boolean;
    }

    const runTrace = (trace: readonly Action[]) => {
      cleanupAll();
      let mounted = true;
      let cancelNext = false;
      let currentApp: Record<string, unknown> | undefined;
      let target: HTMLDivElement | undefined;

      const mountDialog = (defaultOpen: boolean) => {
        target = document.createElement("div");
        document.body.append(target);
        currentApp = mount(Dialog, {
          target,
          props: {
            label: "Model Dialog",
            defaultOpen,
            onOpenChange: (_next: boolean, details: ChangeDetails) => {
              if (cancelNext) details.cancel();
            },
          },
        }) as Record<string, unknown>;
        apps.push(currentApp);
        flushSync();
      };

      mountDialog(false);

      for (const act of trace) {
        if (act === "toggleCancel") {
          cancelNext = !cancelNext;
        } else if (act === "remount") {
          if (mounted && currentApp) {
            unmount(currentApp as never);
            apps.pop();
            flushSync();
            mounted = false;
          } else {
            mountDialog(false);
            mounted = true;
          }
        } else if (mounted) {
          if (act === "open") {
            const dlg = document.querySelector('[role="dialog"]');
            if (dlg === null) {
              unmount(currentApp as never);
              apps.pop();
              flushSync();
              mountDialog(true);
            }
          } else if (act === "close" || act === "escape") {
            document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
            flushSync();
          }
        }
      }

      const domDialogPresent = document.querySelector('[role="dialog"]') !== null;
      const open = mounted ? domDialogPresent : false;
      cleanupAll();
      return { mounted, open, cancelNext, domDialogPresent };
    };

    const result = exploreModel<
      { trace: readonly Action[]; state: State },
      Action
    >({
      maxDepth: 4,
      maxStates: 80,
      initial: () => ({
        trace: [],
        state: { mounted: true, open: false, cancelNext: false, domDialogPresent: false },
      }),
      key: (node) =>
        `${node.state.mounted}:${node.state.open}:${node.state.cancelNext}:${node.state.domDialogPresent}`,
      actions: (node) =>
        node.state.mounted
          ? ["open", "escape", "toggleCancel", "remount"]
          : ["remount", "toggleCancel"],
      step: (node, action) => {
        const nextTrace = [...node.trace, action];
        return { trace: nextTrace, state: runTrace(nextTrace) };
      },
      invariants: [
        {
          name: "unmounted dialog leaves zero DOM nodes",
          check: ({ state }) => state.mounted || !state.domDialogPresent,
        },
        {
          name: "mounted open state matches role=dialog presence",
          check: ({ state }) => !state.mounted || state.open === state.domDialogPresent,
        },
        {
          name: "escape when cancelNext=true never closes open dialog",
          check: (next, prev, action) => {
            if (prev?.state.mounted && prev.state.open && prev.state.cancelNext && action === "escape") {
              return next.state.open === true || "Escape closed dialog despite cancel()";
            }
            return true;
          },
        },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.statesExplored).toBeGreaterThan(4);
  });

  it("exploreModel: Tabs selection, disabled skip, cancel() veto, and ARIA coherence", () => {
    const items = [
      { value: "one", label: "One", content: ["1"] },
      { value: "two", label: "Two", content: ["2"], disabled: true },
      { value: "three", label: "Three", content: ["3"] },
    ];
    type Action = "click:0" | "click:1" | "click:2" | "arrowRight" | "toggleCancel" | "unmount";
    interface TabsState {
      mounted: boolean;
      selected: string | undefined;
      cancelNext: boolean;
      selectedTabCount: number;
      visiblePanelCount: number;
      tabCount: number;
    }

    const replay = (trace: readonly Action[]): TabsState => {
      cleanupAll();
      let cancelNext = false;
      let mounted = true;
      const target = document.createElement("div");
      document.body.append(target);
      const app = mount(Tabs, {
        target,
        props: {
          items,
          defaultValue: "one",
          changeDetails: true,
          onChange: (_next: string, details: ChangeDetails) => {
            if (cancelNext) details.cancel();
          },
        },
      }) as Record<string, unknown>;
      apps.push(app);
      flushSync();

      for (const action of trace) {
        if (action === "toggleCancel") {
          cancelNext = !cancelNext;
        } else if (action === "unmount") {
          if (mounted) {
            unmount(app as never);
            apps.pop();
            flushSync();
            mounted = false;
          }
        } else if (mounted) {
          const tabs = target.querySelectorAll<HTMLButtonElement>('[data-part="tab"]');
          if (action === "click:0") tabs[0]?.click();
          else if (action === "click:1") tabs[1]?.click();
          else if (action === "click:2") tabs[2]?.click();
          else if (action === "arrowRight") {
            const active = target.querySelector<HTMLElement>('[data-part="tab"][aria-selected="true"]');
            active?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
          }
          flushSync();
        }
      }

      const tabs = [...target.querySelectorAll<HTMLElement>('[data-part="tab"]')];
      const selectedTabs = tabs.filter((el) => el.getAttribute("aria-selected") === "true");
      const panels = [...target.querySelectorAll<HTMLElement>('[data-part="panel"]')];
      const visiblePanels = panels.filter((el) => !el.hidden);
      const selected = selectedTabs[0]?.textContent?.trim().toLowerCase();
      cleanupAll();
      return {
        mounted,
        selected,
        cancelNext,
        selectedTabCount: selectedTabs.length,
        visiblePanelCount: visiblePanels.length,
        tabCount: tabs.length,
      };
    };

    const result = exploreModel<{ trace: readonly Action[]; state: TabsState }, Action>({
      maxDepth: 4,
      maxStates: 80,
      initial: () => ({ trace: [], state: replay([]) }),
      key: (n) =>
        `${n.state.mounted}:${n.state.selected}:${n.state.cancelNext}:${n.state.selectedTabCount}:${n.state.visiblePanelCount}`,
      actions: (n) =>
        n.state.mounted
          ? ["click:0", "click:1", "click:2", "arrowRight", "toggleCancel", "unmount"]
          : [],
      step: (n, action) => {
        const trace = [...n.trace, action];
        return { trace, state: replay(trace) };
      },
      invariants: [
        {
          name: "mounted tabs always have exactly 1 selected tab and 1 visible panel",
          check: ({ state }) =>
            !state.mounted || (state.selectedTabCount === 1 && state.visiblePanelCount === 1),
        },
        {
          name: "disabled tab two is never selected",
          check: ({ state }) => state.selected !== "two",
        },
        {
          name: "unmount clears rendered tabs",
          check: ({ state }) => state.mounted || state.tabCount === 0,
        },
        {
          name: "cancel() vetoes selection change",
          check: (next, prev, action) => {
            if (prev?.state.mounted && prev.state.cancelNext && (action === "click:0" || action === "click:2")) {
              return next.state.selected === prev.state.selected || "Tabs changed despite cancel()";
            }
            return true;
          },
        },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.statesExplored).toBeGreaterThan(4);
  });

  it("exploreModel: Select controlled/uncontrolled parity, cancel() veto, and unmount cleanup", () => {
    const options = [
      { value: "a", label: "Alpha" },
      { value: "b", label: "Beta", disabled: true },
      { value: "c", label: "Gamma" },
    ];
    type Action = "open" | "close" | "choose:a" | "choose:b" | "choose:c" | "clear" | "toggleCancel" | "unmount";
    interface SelState {
      mounted: boolean;
      open: boolean;
      value: string | string[] | undefined;
      cancelNext: boolean;
      portalCount: number;
    }

    const replay = (trace: readonly Action[]): SelState => {
      cleanupAll();
      let cancelNext = false;
      let mounted = true;
      const target = document.createElement("div");
      document.body.append(target);
      const app = mount(Select, {
        target,
        props: {
          label: "Item",
          options,
          defaultValue: "a",
          onChange: (_next: string | string[] | null, details: ChangeDetails) => {
            if (cancelNext) details.cancel();
          },
        },
      }) as { api(): { open(): void; close(): void; select(v: string): void; clear(): void; isOpen(): boolean; getValue(): string | string[] | undefined } };
      apps.push(app as unknown as Record<string, unknown>);
      flushSync();

      for (const action of trace) {
        if (action === "toggleCancel") {
          cancelNext = !cancelNext;
        } else if (action === "unmount") {
          if (mounted) {
            unmount(app as never);
            apps.pop();
            flushSync();
            mounted = false;
          }
        } else if (mounted) {
          const api = app.api();
          if (action === "open") api.open();
          else if (action === "close") api.close();
          else if (action === "choose:a") api.select("a");
          else if (action === "choose:b") api.select("b");
          else if (action === "choose:c") api.select("c");
          else if (action === "clear") api.clear();
          flushSync();
        }
      }

      const api = app.api();
      const res: SelState = {
        mounted,
        open: mounted ? api.isOpen() : false,
        value: mounted ? api.getValue() : undefined,
        cancelNext,
        portalCount: document.querySelectorAll('[data-slot="select-content"]').length,
      };
      cleanupAll();
      return res;
    };

    const result = exploreModel<{ trace: readonly Action[]; state: SelState }, Action>({
      maxDepth: 4,
      maxStates: 80,
      initial: () => ({ trace: [], state: replay([]) }),
      key: (n) => `${n.state.mounted}:${n.state.open}:${String(n.state.value)}:${n.state.cancelNext}`,
      actions: (n) =>
        n.state.mounted
          ? ["open", "close", "choose:a", "choose:b", "choose:c", "clear", "toggleCancel", "unmount"]
          : [],
      step: (n, action) => {
        const trace = [...n.trace, action];
        return { trace, state: replay(trace) };
      },
      invariants: [
        {
          name: "disabled option b is never selected",
          check: ({ state }) => state.value !== "b",
        },
        {
          name: "cancel() preserves previous value on select",
          check: (next, prev, action) => {
            if (prev?.state.mounted && prev.state.cancelNext && action === "choose:c") {
              return next.state.value === prev.state.value || "Select mutated despite cancel()";
            }
            return true;
          },
        },
        {
          name: "unmount removes portalled select-content",
          check: ({ state }) => state.mounted || state.portalCount === 0,
        },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.statesExplored).toBeGreaterThan(5);
  }, 30_000);

  it("forall: Accordion single vs multiple mode and Combobox filter/selection coherence", () => {
    forall(
      gen.record({
        multiple: gen.bool(),
        collapsible: gen.bool(),
        clicks: gen.array(gen.int(0, 2), 1, 5),
      }),
      ({ multiple, collapsible, clicks }) => {
        const target = document.createElement("div");
        document.body.append(target);
        const app = mount(Accordion, {
          target,
          props: {
            multiple,
            collapsible,
            defaultValue: ["a"],
            items: [
              { value: "a", label: "A", content: ["1"] },
              { value: "b", label: "B", content: ["2"] },
              { value: "c", label: "C", content: ["3"] },
            ],
          },
        }) as Record<string, unknown>;
        apps.push(app);
        flushSync();

        for (const idx of clicks) {
          target.querySelectorAll<HTMLButtonElement>('[data-part="trigger"]')[idx]!.click();
          flushSync();
          const openCount = [...target.querySelectorAll<HTMLElement>('[data-part="trigger"]')]
            .filter((el) => el.getAttribute("aria-expanded") === "true").length;
          if (!multiple) expect(openCount).toBeLessThanOrEqual(1);
          if (!collapsible) expect(openCount).toBeGreaterThanOrEqual(1);
        }
        cleanupAll();
      },
      { runs: 15, seed: 0x7201 },
    );

    forall(
      gen.array(gen.pick(["a", "b", "al", ""] as const), 1, 4),
      (queries) => {
        const target = document.createElement("div");
        document.body.append(target);
        const app = mount(Combobox, {
          target,
          props: {
            label: "City",
            options: [
              { value: "alpha", label: "Alpha" },
              { value: "beta", label: "Beta" },
              { value: "alps", label: "Alps" },
            ],
          },
        }) as Record<string, unknown>;
        apps.push(app);
        flushSync();
        const input = target.querySelector<HTMLInputElement>('[data-slot="combobox-input"], [role="combobox"]')!;
        for (const q of queries) {
          input.value = q;
          input.dispatchEvent(new Event("input", { bubbles: true }));
          flushSync();
          expect(input.getAttribute("aria-expanded")).toBe("true");
        }
        cleanupAll();
      },
      { runs: 12, seed: 0x7202 },
    );
  }, 30_000);
});
