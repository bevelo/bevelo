// Bounded state-space model checking (exploreModel) and implicit invariants for @bevelo/web custom elements.

import { flush } from "@bevelo/core";
import type { ChangeDetails, ListboxOption } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { exploreModel } from "../../../scripts/lib/verify-kit";
import "../src/elements";
import type { ComboboxElementApi, UiComboboxElement, UiComboboxRootElement } from "../src/elements/combobox";
import type { UiDialogElement } from "../src/elements/dialog";
import type { UiSelectElement } from "../src/elements/select";
import type { UiTabsElement } from "../src/elements/tabs";

function cleanupDom(): void {
  document.body.innerHTML = "";
  for (const node of document.querySelectorAll("[data-portal]")) node.remove();
}

afterEach(cleanupDom);

describe("@bevelo/web bounded model checking & invariants", () => {
  it("exploreModel: UiDialogElement open/close/Escape/disconnect/reconnect lifecycle", () => {
    type Action = "open" | "close" | "escape" | "disconnect" | "reconnect";
    interface DlgState {
      connected: boolean;
      open: boolean;
      portalCount: number;
      dialogCount: number;
    }

    const replay = (trace: readonly Action[]): DlgState => {
      cleanupDom();
      const dlg = document.createElement("bevelo-dialog") as InstanceType<typeof UiDialogElement>;
      dlg.setAttribute("label", "Settings");
      document.body.append(dlg);
      flush();
      let connected = true;

      for (const action of trace) {
        if (action === "disconnect") {
          if (connected) {
            dlg.remove();
            flush();
            connected = false;
          }
        } else if (action === "reconnect") {
          if (!connected) {
            document.body.append(dlg);
            flush();
            connected = true;
          }
        } else if (connected) {
          if (action === "open") dlg.api.open("imperative");
          else if (action === "close") dlg.api.close("close-press");
          else if (action === "escape") {
            document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
          }
          flush();
        }
      }

      const state: DlgState = {
        connected,
        open: connected ? dlg.api.isOpen() : false,
        portalCount: document.querySelectorAll('[data-portal="bevelo-dialog"]').length,
        dialogCount: document.querySelectorAll('[role="dialog"]').length,
      };
      cleanupDom();
      return state;
    };

    const result = exploreModel<{ trace: readonly Action[]; state: DlgState }, Action>({
      maxDepth: 4,
      maxStates: 60,
      initial: () => ({ trace: [], state: replay([]) }),
      key: (n) => `${n.state.connected}:${n.state.open}:${n.state.portalCount}:${n.state.dialogCount}`,
      actions: (n) =>
        n.state.connected ? ["open", "close", "escape", "disconnect"] : ["reconnect"],
      step: (n, action) => {
        const trace = [...n.trace, action];
        return { trace, state: replay(trace) };
      },
      invariants: [
        {
          name: "disconnected dialog removes all portals and dialog nodes",
          check: ({ state }) =>
            state.connected || (state.portalCount === 0 && state.dialogCount === 0),
        },
        {
          name: "at most one portal and dialog node exists when connected",
          check: ({ state }) => state.portalCount <= 1 && state.dialogCount <= 1,
        },
        {
          name: "open state implies visible dialog node",
          check: ({ state }) => !state.open || state.dialogCount === 1,
        },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.statesExplored).toBeGreaterThanOrEqual(3);
  });

  it("exploreModel: UiTabsElement selection, disabled skip, cancel() veto, and disconnect cleanup", () => {
    const items = [
      { value: "one", label: "One", content: ["1"] },
      { value: "two", label: "Two", content: ["2"], disabled: true },
      { value: "three", label: "Three", content: ["3"] },
    ];
    type Action = "click:0" | "click:1" | "click:2" | "toggleCancel" | "disconnect" | "reconnect";
    interface TabsState {
      connected: boolean;
      selected: string | undefined;
      cancelNext: boolean;
      selectedCount: number;
      visiblePanels: number;
    }

    const replay = (trace: readonly Action[]): TabsState => {
      cleanupDom();
      let cancelNext = false;
      let connected = true;
      const tabs = document.createElement("bevelo-tabs") as InstanceType<typeof UiTabsElement> & {
        items: unknown;
        changeDetails: boolean;
        onChange?: (value: string, details: ChangeDetails) => void;
      };
      tabs.items = items;
      tabs.defaultValue = "one";
      tabs.changeDetails = true;
      tabs.onChange = (_next, details) => {
        if (cancelNext) details.cancel();
      };
      document.body.append(tabs);
      flush();

      for (const action of trace) {
        if (action === "toggleCancel") {
          cancelNext = !cancelNext;
        } else if (action === "disconnect") {
          if (connected) {
            tabs.remove();
            flush();
            connected = false;
          }
        } else if (action === "reconnect") {
          if (!connected) {
            document.body.append(tabs);
            flush();
            connected = true;
          }
        } else if (connected) {
          const idx = action === "click:0" ? 0 : action === "click:1" ? 1 : 2;
          tabs.querySelectorAll<HTMLButtonElement>('[data-part="tab"]')[idx]?.click();
          flush();
        }
      }

      const selectedTabs = [...tabs.querySelectorAll<HTMLElement>('[data-part="tab"]')].filter(
        (el) => el.getAttribute("aria-selected") === "true",
      );
      const visiblePanels = [...tabs.querySelectorAll<HTMLElement>('[data-part="panel"]')].filter(
        (el) => !el.hidden,
      );
      const res: TabsState = {
        connected,
        selected: selectedTabs[0]?.textContent?.trim().toLowerCase(),
        cancelNext,
        selectedCount: selectedTabs.length,
        visiblePanels: visiblePanels.length,
      };
      cleanupDom();
      return res;
    };

    const result = exploreModel<{ trace: readonly Action[]; state: TabsState }, Action>({
      maxDepth: 4,
      maxStates: 80,
      initial: () => ({ trace: [], state: replay([]) }),
      key: (n) =>
        `${n.state.connected}:${n.state.selected}:${n.state.cancelNext}:${n.state.selectedCount}:${n.state.visiblePanels}`,
      actions: (n) =>
        n.state.connected
          ? ["click:0", "click:1", "click:2", "toggleCancel", "disconnect"]
          : ["reconnect", "toggleCancel"],
      step: (n, action) => {
        const trace = [...n.trace, action];
        return { trace, state: replay(trace) };
      },
      invariants: [
        {
          name: "connected tabs have exactly 1 selected tab and 1 visible panel",
          check: ({ state }) =>
            !state.connected || (state.selectedCount === 1 && state.visiblePanels === 1),
        },
        {
          name: "disabled tab two is never selected",
          check: ({ state }) => state.selected !== "two",
        },
        {
          name: "cancel() preserves selected tab",
          check: (next, prev, action) => {
            if (prev?.state.connected && prev.state.cancelNext && (action === "click:0" || action === "click:2")) {
              return next.state.selected === prev.state.selected || "UiTabsElement mutated despite cancel()";
            }
            return true;
          },
        },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.statesExplored).toBeGreaterThan(5);
  });

  it("exploreModel: UiSelectElement open/choose/clear/cancel/disconnect invariants", () => {
    const options: ListboxOption[] = [
      { value: "a", label: "Alpha" },
      { value: "b", label: "Beta", disabled: true },
      { value: "c", label: "Gamma" },
    ];
    type Action = "open" | "close" | "choose:a" | "choose:b" | "choose:c" | "clear" | "toggleCancel" | "disconnect";
    interface SelState {
      connected: boolean;
      open: boolean;
      value: string | string[] | undefined;
      cancelNext: boolean;
      portalCount: number;
    }

    const replay = (trace: readonly Action[]): SelState => {
      cleanupDom();
      let cancelNext = false;
      let connected = true;
      const sel = document.createElement("bevelo-select") as InstanceType<typeof UiSelectElement> & {
        options: ListboxOption[];
        onChange?: (value: unknown, details: ChangeDetails) => void;
      };
      sel.setAttribute("label", "Pick");
      sel.options = options;
      sel.setAttribute("default-value", "a");
      sel.onChange = (_next, details) => {
        if (cancelNext) details.cancel();
      };
      document.body.append(sel);
      flush();

      for (const action of trace) {
        if (action === "toggleCancel") {
          cancelNext = !cancelNext;
        } else if (action === "disconnect") {
          if (connected) {
            sel.remove();
            flush();
            connected = false;
          }
        } else if (connected) {
          if (action === "open") sel.api.open();
          else if (action === "close") sel.api.close();
          else if (action === "choose:a") sel.api.select("a");
          else if (action === "choose:b") sel.api.select("b");
          else if (action === "choose:c") sel.api.select("c");
          else if (action === "clear") sel.api.clear();
          flush();
        }
      }

      const res: SelState = {
        connected,
        open: connected ? sel.api.isOpen() : false,
        value: connected ? sel.api.getValue() : undefined,
        cancelNext,
        portalCount: document.querySelectorAll('[data-portal="bevelo-select"]').length,
      };
      cleanupDom();
      return res;
    };

    const result = exploreModel<{ trace: readonly Action[]; state: SelState }, Action>({
      maxDepth: 4,
      maxStates: 80,
      initial: () => ({ trace: [], state: replay([]) }),
      key: (n) => `${n.state.connected}:${n.state.open}:${String(n.state.value)}:${n.state.cancelNext}`,
      actions: (n) =>
        n.state.connected
          ? ["open", "close", "choose:a", "choose:b", "choose:c", "clear", "toggleCancel", "disconnect"]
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
          name: "cancel() preserves select value",
          check: (next, prev, action) => {
            if (prev?.state.connected && prev.state.cancelNext && action === "choose:c") {
              return next.state.value === prev.state.value || "UiSelectElement changed despite cancel()";
            }
            return true;
          },
        },
        {
          name: "disconnect removes portalled select nodes",
          check: ({ state }) => state.connected || state.portalCount === 0,
        },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.statesExplored).toBeGreaterThan(5);
  });

  it("exploreModel: UiComboboxElement & UiComboboxRootElement filter/select/disconnect coherence", () => {
    const options: ListboxOption[] = [
      { value: "a", label: "Alpha" },
      { value: "b", label: "Beta", disabled: true },
      { value: "c", label: "Alps" },
    ];
    type Action = "type:al" | "type:empty" | "choose:a" | "choose:c" | "clear" | "disconnect" | "reconnect";
    interface CbState {
      connected: boolean;
      value: string | undefined;
      query: string;
      portalCount: number;
    }

    const replay = (trace: readonly Action[]): CbState => {
      cleanupDom();
      const cb = document.createElement("bevelo-combobox") as Omit<InstanceType<typeof UiComboboxElement>, "api"> & {
        options: ListboxOption[];
        api: ComboboxElementApi;
      };
      cb.setAttribute("label", "Place");
      cb.options = options;
      document.body.append(cb);
      flush();
      let connected = true;

      for (const action of trace) {
        if (action === "disconnect") {
          if (connected) {
            cb.remove();
            flush();
            connected = false;
          }
        } else if (action === "reconnect") {
          if (!connected) {
            document.body.append(cb);
            flush();
            connected = true;
          }
        } else if (connected) {
          if (action === "type:al") cb.api.setQuery("al");
          else if (action === "type:empty") cb.api.setQuery("");
          else if (action === "choose:a") cb.api.setValue("a");
          else if (action === "choose:c") cb.api.setValue("c");
          else if (action === "clear") cb.api.setValue(null);
          flush();
        }
      }

      const res: CbState = {
        connected,
        value: connected ? cb.api.getValue() : undefined,
        query: connected ? cb.querySelector<HTMLInputElement>('[data-part="input"]')?.value ?? "" : "",
        portalCount: document.querySelectorAll('[data-portal="bevelo-combobox"]').length,
      };
      cleanupDom();
      return res;
    };

    const result = exploreModel<{ trace: readonly Action[]; state: CbState }, Action>({
      maxDepth: 4,
      maxStates: 80,
      initial: () => ({ trace: [], state: replay([]) }),
      key: (n) => `${n.state.connected}:${String(n.state.value)}:${n.state.query}:${n.state.portalCount}`,
      actions: (n) =>
        n.state.connected
          ? ["type:al", "type:empty", "choose:a", "choose:c", "clear", "disconnect"]
          : ["reconnect"],
      step: (n, action) => {
        const trace = [...n.trace, action];
        return { trace, state: replay(trace) };
      },
      invariants: [
        {
          name: "disconnect cleans up combobox portal container",
          check: ({ state }) => state.connected || state.portalCount === 0,
        },
        {
          name: "at most 1 combobox portal exists when connected",
          check: ({ state }) => state.portalCount <= 1,
        },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.statesExplored).toBeGreaterThan(5);

    // Also verify UiComboboxRootElement disconnect + reconnect cleans up rows without errors
    const root = document.createElement("bevelo-combobox-root") as UiComboboxRootElement;
    root.innerHTML = `<input data-part="input" /><div data-part="content"><div data-part="list"><div data-part="option" data-value="x">X</div></div></div>`;
    document.body.append(root);
    flush();
    expect(root.querySelectorAll('[data-part="option"]')).toHaveLength(1);
    root.api.setValue("x");
    flush();
    expect(root.api.getValue()).toBe("x");
    root.remove();
    expect(() => root.api).toThrow();
    document.body.append(root);
    flush();
    root.api.setValue("x");
    flush();
    expect(root.api.getValue()).toBe("x");
    cleanupDom();
  });
});
