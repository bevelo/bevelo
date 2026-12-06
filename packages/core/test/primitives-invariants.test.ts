/** @vitest-environment jsdom */
import { describe, expect, it } from "vite-plus/test";
import { exploreModel, forall, gen } from "../../../scripts/lib/verify-kit";
import { alertDialogPrimitive, dialogPrimitive } from "../src/primitives/dialog";
import { drawerPrimitive } from "../src/primitives/drawer";
import { sheetPrimitive } from "../src/primitives/sheet";
import { accordionPrimitive } from "../src/primitives/accordion";
import { collapsiblePrimitive } from "../src/primitives/collapsible";
import { tabsPrimitive } from "../src/primitives/tabs";
import { selectPrimitive } from "../src/primitives/select";
import { comboboxPrimitive } from "../src/primitives/combobox";
import { listboxPrimitive } from "../src/primitives/listbox";
import { menuPrimitive } from "../src/primitives/menu";
import { carouselPrimitive } from "../src/primitives/carousel";
import { paginationPrimitive } from "../src/primitives/pagination";
import { ratingPrimitive } from "../src/primitives/rating";
import { sliderPrimitive } from "../src/primitives/slider";
import type { LayerPhase } from "../src/layer";
import type { ListboxOption } from "../src/primitives/listbox-logic";

describe("core primitives bounded model checking and invariants", () => {
  it("1a. dialogPrimitive / alertDialogPrimitive overlay state machine", () => {
    type Action =
      | "open"
      | "close"
      | "toggle"
      | "dismiss-escape"
      | "dismiss-outside"
      | "phase-exiting"
      | "phase-idle"
      | "backdrop-exiting"
      | "backdrop-idle"
      | "toggle-dismissible"
      | "toggle-controlled"
      | "toggle-cancel";

    interface State {
      readonly dismissible: boolean;
      readonly controlled: boolean;
      readonly controlledOpen: boolean;
      readonly cancelVeto: boolean;
      readonly open: boolean;
      readonly panelPhase: LayerPhase;
      readonly backdropPhase: LayerPhase;
      readonly rootState: string;
      readonly rootHidden: unknown;
      readonly rootInert: unknown;
      readonly backdropHidden: unknown;
      readonly lastDismissOk: boolean | undefined;
      readonly lastAction: Action | undefined;
      readonly trace: readonly Action[];
    }

    const ALL_ACTIONS: readonly Action[] = [
      "open",
      "close",
      "toggle",
      "dismiss-escape",
      "dismiss-outside",
      "phase-exiting",
      "phase-idle",
      "backdrop-exiting",
      "backdrop-idle",
      "toggle-dismissible",
      "toggle-controlled",
      "toggle-cancel",
    ];

    const evalDialog = (kind: "dialog" | "alert", trace: readonly Action[]): State => {
      let dismissible = true;
      let controlled = false;
      let controlledOpen = false;
      let cancelVeto = false;
      const factory = kind === "alert" ? alertDialogPrimitive : dialogPrimitive;
      const inst = factory({
        defaultOpen: false,
        modal: true,
        dismissible,
        onOpenChange: (_next, details) => {
          if (cancelVeto) details.cancel();
        },
      });
      let lastDismissOk: boolean | undefined;
      let lastAction: Action | undefined;

      for (const act of trace) {
        lastAction = act;
        lastDismissOk = undefined;
        if (act === "open") inst.api.open();
        else if (act === "close") inst.api.close();
        else if (act === "toggle") inst.api.toggle();
        else if (act === "dismiss-escape") lastDismissOk = inst.api.dismiss("escape-key");
        else if (act === "dismiss-outside") lastDismissOk = inst.api.dismiss("outside-press");
        else if (act === "phase-exiting") inst.api.setPanelPhase("exiting");
        else if (act === "phase-idle") inst.api.setPanelPhase("idle");
        else if (act === "backdrop-exiting") inst.api.setBackdropPhase("exiting");
        else if (act === "backdrop-idle") inst.api.setBackdropPhase("idle");
        else if (act === "toggle-dismissible") {
          dismissible = !dismissible;
          inst.update({ dismissible });
        } else if (act === "toggle-controlled" && !controlled) {
          controlled = true;
          controlledOpen = inst.api.isOpen();
          inst.update({ open: controlledOpen });
        } else if (act === "toggle-cancel") {
          cancelVeto = !cancelVeto;
        }
      }

      const st = inst.get();
      const root = inst.part("root");
      const backdrop = inst.part("backdrop");
      const result: State = {
        dismissible,
        controlled,
        controlledOpen,
        cancelVeto,
        open: st.open,
        panelPhase: st.panelPhase,
        backdropPhase: st.backdropPhase,
        rootState: String(root?.attrs["data-state"] ?? ""),
        rootHidden: root?.attrs["hidden"],
        rootInert: root?.attrs["inert"],
        backdropHidden: backdrop?.attrs["hidden"],
        lastDismissOk,
        lastAction,
        trace,
      };
      inst.dispose();
      return result;
    };

    for (const kind of ["dialog", "alert"] as const) {
      const res = exploreModel<State, Action>({
        initial: () => evalDialog(kind, []),
        key: (s) =>
          `${s.open}|${s.panelPhase}|${s.backdropPhase}|${s.dismissible}|${s.controlled}|${s.controlledOpen}|${s.cancelVeto}`,
        actions: () => ALL_ACTIONS,
        step: (s, act) => evalDialog(kind, [...s.trace, act]),
        maxDepth: 5,
        maxStates: 1500,
        invariants: [
          {
            name: "dismissible=false refuses dismiss()",
            check: (s, prev, act) => {
              if (prev && !prev.dismissible && (act === "dismiss-escape" || act === "dismiss-outside")) {
                return s.lastDismissOk === false && s.open === prev.open;
              }
              return true;
            },
          },
          {
            name: "alertDialog always rejects outside-press",
            check: (s, prev, act) => {
              if (kind === "alert" && prev && act === "dismiss-outside") {
                return s.lastDismissOk === false && s.open === prev.open;
              }
              return true;
            },
          },
          {
            name: "controlled open never mutates when host refuses",
            check: (s, prev, act) => {
              if (
                prev &&
                prev.controlled &&
                act !== "toggle-controlled"
              ) {
                return s.open === prev.controlledOpen;
              }
              return true;
            },
          },
          {
            name: "panel/backdrop attributes match open & phase",
            check: (s) => {
              const expectShowing = s.open || s.panelPhase === "exiting";
              const expectBackdrop = s.open || s.backdropPhase === "exiting";
              return (
                s.rootState === (s.open ? "open" : "closed") &&
                s.rootHidden === (expectShowing ? undefined : true) &&
                s.rootInert === (s.panelPhase === "exiting" ? "" : undefined) &&
                s.backdropHidden === (expectBackdrop ? undefined : true)
              );
            },
          },
        ],
      });
      expect(res.ok, res.ok ? "" : `${kind} failed (${res.violation}): ${res.detail}`).toBe(true);
    }
  });

  it("1b. drawerPrimitive / sheetPrimitive dismissal and closeWith state machine", () => {
    type Action =
      | "open"
      | "closeWith"
      | "dismiss-escape"
      | "dismiss-swipe"
      | "phase-exiting"
      | "phase-idle"
      | "toggle-dismissible"
      | "toggle-controlled";

    interface State {
      readonly dismissible: boolean;
      readonly controlled: boolean;
      readonly controlledOpen: boolean;
      readonly open: boolean;
      readonly phase: LayerPhase;
      readonly rootHidden: unknown;
      readonly lastDismissOk: boolean | undefined;
      readonly trace: readonly Action[];
    }

    const ALL_ACTIONS: readonly Action[] = [
      "open",
      "closeWith",
      "dismiss-escape",
      "dismiss-swipe",
      "phase-exiting",
      "phase-idle",
      "toggle-dismissible",
      "toggle-controlled",
    ];

      const evalPanel = (kind: "drawer" | "sheet", trace: readonly Action[]): State => {
      let dismissible = true;
      let controlled = false;
      let controlledOpen = false;
      const inst =
        kind === "drawer"
          ? drawerPrimitive({ defaultOpen: false, modal: true, dismissible })
          : sheetPrimitive({ defaultOpen: false, modal: true, dismissible });
      let lastDismissOk: boolean | undefined;
      for (const act of trace) {
        lastDismissOk = undefined;
        if (act === "open") inst.api.open();
        else if (act === "closeWith") inst.api.closeWith("close-press");
        else if (act === "dismiss-escape") lastDismissOk = inst.api.dismiss("escape-key");
        else if (act === "dismiss-swipe") {
          lastDismissOk =
            kind === "drawer"
              ? (inst as ReturnType<typeof drawerPrimitive>).api.dismiss("swipe")
              : (inst as ReturnType<typeof sheetPrimitive>).api.dismiss("drag");
        } else if (act === "phase-exiting") inst.api.setPhase("exiting");
        else if (act === "phase-idle") inst.api.setPhase("idle");
        else if (act === "toggle-dismissible") {
          dismissible = !dismissible;
          inst.update({ dismissible });
        } else if (act === "toggle-controlled" && !controlled) {
          controlled = true;
          controlledOpen = inst.api.isOpen();
          inst.update({ open: controlledOpen });
        }
      }
      const st = inst.get();
      const root = inst.part("root");
      const out: State = {
        dismissible,
        controlled,
        controlledOpen,
        open: inst.api.isOpen(),
        phase: st.phase,
        rootHidden: root?.attrs["hidden"],
        lastDismissOk,
        trace,
      };
      inst.dispose();
      return out;
    };

    for (const kind of ["drawer", "sheet"] as const) {
      const res = exploreModel<State, Action>({
        initial: () => evalPanel(kind, []),
        key: (s) => `${s.open}|${s.phase}|${s.dismissible}|${s.controlled}|${s.controlledOpen}`,
        actions: () => ALL_ACTIONS,
        step: (s, act) => evalPanel(kind, [...s.trace, act]),
        maxDepth: 5,
        maxStates: 1500,
        invariants: [
          {
            name: "dismissible=false refuses dismiss() while closeWith closes uncontrolled",
            check: (s, prev, act) => {
              if (!prev) return true;
              if (!prev.dismissible && (act === "dismiss-escape" || act === "dismiss-swipe")) {
                return s.lastDismissOk === false && s.open === prev.open;
              }
              if (act === "closeWith" && !prev.controlled) {
                return s.open === false;
              }
              return true;
            },
          },
          {
            name: "controlled open never mutates",
            check: (s, prev, act) => {
              if (prev && prev.controlled && act !== "toggle-controlled") {
                return s.open === prev.controlledOpen;
              }
              return true;
            },
          },
          {
            name: "root hidden coherent with open and phase",
            check: (s) => {
              const showing = s.open || s.phase === "exiting";
              return s.rootHidden === (showing ? undefined : true);
            },
          },
        ],
      });
      expect(res.ok, res.ok ? "" : `${kind} failed (${res.violation}): ${res.detail}`).toBe(true);
    }
  });

  it("2. accordion / collapsible / tabs bounded state machine", () => {
    type AccAction =
      | "toggle-a"
      | "toggle-b"
      | "toggle-dis"
      | "step-1"
      | "step--1"
      | "switch-type"
      | "switch-collapsible"
      | "toggle-cancel";

    interface AccState {
      readonly type: "single" | "multiple";
      readonly collapsible: boolean;
      readonly cancelVeto: boolean;
      readonly open: readonly string[];
      readonly focus: string;
      readonly trace: readonly AccAction[];
    }

    const ACC_ACTIONS: readonly AccAction[] = [
      "toggle-a",
      "toggle-b",
      "toggle-dis",
      "step-1",
      "step--1",
      "switch-type",
      "switch-collapsible",
      "toggle-cancel",
    ];

    const evalAcc = (trace: readonly AccAction[]): AccState => {
      let type: "single" | "multiple" = "single";
      let collapsible = false;
      let cancelVeto = false;
      const inst = accordionPrimitive({
        type,
        collapsible,
        defaultValue: ["a"],
        changeDetails: true,
        items: [
          { value: "a", label: "A" },
          { value: "dis", label: "Disabled", disabled: true },
          { value: "b", label: "B" },
        ],
        onChange: (_vals, details) => {
          if (cancelVeto) details.cancel();
        },
      });
      for (const act of trace) {
        if (act === "toggle-a") inst.api.toggle("a");
        else if (act === "toggle-b") inst.api.toggle("b");
        else if (act === "toggle-dis") inst.api.toggle("dis");
        else if (act === "step-1") inst.api.stepFocus(1);
        else if (act === "step--1") inst.api.stepFocus(-1);
        else if (act === "switch-type") {
          type = type === "single" ? "multiple" : "single";
          inst.update({ type });
        } else if (act === "switch-collapsible") {
          collapsible = !collapsible;
          inst.update({ collapsible });
        } else if (act === "toggle-cancel") {
          cancelVeto = !cancelVeto;
        }
      }
      const res: AccState = {
        type,
        collapsible,
        cancelVeto,
        open: inst.api.openValues(),
        focus: inst.api.focusValue(),
        trace,
      };
      inst.dispose();
      return res;
    };

    const accRes = exploreModel<AccState, AccAction>({
      initial: () => evalAcc([]),
      key: (s) => `${s.type}|${s.collapsible}|${s.cancelVeto}|${s.open.join(",")}|${s.focus}`,
      actions: () => ACC_ACTIONS,
      step: (s, act) => evalAcc([...s.trace, act]),
      maxDepth: 5,
      maxStates: 2000,
      invariants: [
        {
          name: "single-mode never has > 1 open panel",
          check: (s) => (s.type === "single" ? s.open.length <= 1 : true),
        },
        {
          name: "collapsible=false in single mode never collapses last open item",
          check: (s, prev, act) => {
            if (
              prev &&
              prev.type === "single" &&
              !prev.collapsible &&
              prev.open.length === 1 &&
              act !== "switch-type" &&
              act !== "switch-collapsible"
            ) {
              return s.open.length === 1;
            }
            return true;
          },
        },
        {
          name: "disabled item never opens or takes focus",
          check: (s) => !s.open.includes("dis") && s.focus !== "dis",
        },
        {
          name: "cancel() preserves open set",
          check: (s, prev, act) => {
            if (prev && prev.cancelVeto && (act === "toggle-a" || act === "toggle-b")) {
              return s.open.join(",") === prev.open.join(",");
            }
            return true;
          },
        },
      ],
    });
    expect(accRes.ok, accRes.ok ? "" : `accordion failed (${accRes.violation}): ${accRes.detail}`).toBe(true);

    // Collapsible & Tabs state machine
    type TabAction = "sel-a" | "sel-b" | "sel-dis" | "toggle-col" | "toggle-col-dis" | "toggle-cancel";
    interface TabColState {
      readonly tabSelected: string | undefined;
      readonly tabFocus: string;
      readonly colOpen: boolean;
      readonly colDisabled: boolean;
      readonly cancelVeto: boolean;
      readonly trace: readonly TabAction[];
    }
    const TAB_ACTIONS: readonly TabAction[] = [
      "sel-a",
      "sel-b",
      "sel-dis",
      "toggle-col",
      "toggle-col-dis",
      "toggle-cancel",
    ];
    const evalTabCol = (trace: readonly TabAction[]): TabColState => {
      let colDisabled = false;
      let cancelVeto = false;
      const tabs = tabsPrimitive({
        defaultValue: "a",
        changeDetails: true,
        items: [
          { value: "a", label: "A" },
          { value: "dis", label: "Dis", disabled: true },
          { value: "b", label: "B" },
        ],
        onChange: (_v, d) => {
          if (cancelVeto) d.cancel();
        },
      });
      const col = collapsiblePrimitive({
        defaultOpen: false,
        disabled: colDisabled,
        changeDetails: true,
        onOpenChange: (_o, d) => {
          if (cancelVeto) d.cancel();
        },
      });
      for (const act of trace) {
        if (act === "sel-a") tabs.api.select("a");
        else if (act === "sel-b") tabs.api.select("b");
        else if (act === "sel-dis") tabs.api.select("dis");
        else if (act === "toggle-col") col.api.toggle();
        else if (act === "toggle-col-dis") {
          colDisabled = !colDisabled;
          col.update({ disabled: colDisabled });
        } else if (act === "toggle-cancel") {
          cancelVeto = !cancelVeto;
        }
      }
      const res: TabColState = {
        tabSelected: tabs.api.selectedValue(),
        tabFocus: tabs.api.focusValue(),
        colOpen: col.api.isOpen(),
        colDisabled,
        cancelVeto,
        trace,
      };
      tabs.dispose();
      col.dispose();
      return res;
    };

    const tabRes = exploreModel<TabColState, TabAction>({
      initial: () => evalTabCol([]),
      key: (s) => `${s.tabSelected}|${s.tabFocus}|${s.colOpen}|${s.colDisabled}|${s.cancelVeto}`,
      actions: () => TAB_ACTIONS,
      step: (s, act) => evalTabCol([...s.trace, act]),
      maxDepth: 5,
      maxStates: 1500,
      invariants: [
        {
          name: "disabled tab never selected or focused",
          check: (s) => s.tabSelected !== "dis" && s.tabFocus !== "dis",
        },
        {
          name: "disabled collapsible refuses toggle",
          check: (s, prev, act) => {
            if (prev && prev.colDisabled && act === "toggle-col") {
              return s.colOpen === prev.colOpen;
            }
            return true;
          },
        },
        {
          name: "cancel() preserves tab & collapsible state",
          check: (s, prev, act) => {
            if (prev && prev.cancelVeto && (act === "sel-a" || act === "sel-b")) {
              return s.tabSelected === prev.tabSelected;
            }
            if (prev && prev.cancelVeto && act === "toggle-col") {
              return s.colOpen === prev.colOpen;
            }
            return true;
          },
        },
      ],
    });
    expect(tabRes.ok, tabRes.ok ? "" : `tabs/col failed (${tabRes.violation}): ${tabRes.detail}`).toBe(true);
  });

  it("3. select / combobox / listbox / menu bounded state machine", () => {
    type Action =
      | "open"
      | "close"
      | "query-a"
      | "query-z"
      | "query-clear"
      | "move-next"
      | "move-prev"
      | "select-a"
      | "select-dis"
      | "select-c"
      | "toggle-readonly"
      | "toggle-disabled"
      | "menu-sub"
      | "menu-close";

    interface State {
      readonly readOnly: boolean;
      readonly disabled: boolean;
      readonly selectOpen: boolean;
      readonly selectVal: string | undefined;
      readonly selectQuery: string;
      readonly selectActive: string | undefined;
      readonly selectActiveVisible: boolean;
      readonly cbOpen: boolean;
      readonly cbVal: string | undefined;
      readonly cbActiveDisabled: boolean;
      readonly cbActiveVisible: boolean;
      readonly lbVal: string | undefined;
      readonly lbActiveDisabled: boolean;
      readonly menuPath: readonly string[];
      readonly trace: readonly Action[];
    }

    const ALL_ACTIONS: readonly Action[] = [
      "open",
      "close",
      "query-a",
      "query-z",
      "query-clear",
      "move-next",
      "move-prev",
      "select-a",
      "select-dis",
      "select-c",
      "toggle-readonly",
      "toggle-disabled",
      "menu-sub",
      "menu-close",
    ];

    const OPTIONS: readonly ListboxOption[] = [
      { value: "a", label: "Alpha" },
      { value: "dis", label: "Disabled", disabled: true },
      { value: "c", label: "Gamma" },
    ];

    const evalList = (trace: readonly Action[]): State => {
      let readOnly = false;
      let disabled = false;
      const sel = selectPrimitive({
        defaultValue: "a",
        searchable: true,
        options: OPTIONS,
        readOnly,
        disabled,
      });
      const cb = comboboxPrimitive({
        defaultValue: "a",
        options: OPTIONS,
        disabled,
      });
      const lb = listboxPrimitive({
        defaultValue: "a",
        options: OPTIONS,
        readOnly,
        disabled,
      });
      const menu = menuPrimitive({
        defaultOpen: true,
        items: [
          { id: "file", label: "File", kind: "submenu", children: [{ id: "save", label: "Save" }] },
          { id: "dis", label: "Disabled", disabled: true },
        ],
      });

      for (const act of trace) {
        if (act === "open") {
          sel.api.open();
          cb.api.open();
        } else if (act === "close") {
          sel.api.close();
          cb.api.close();
        } else if (act === "query-a") {
          sel.api.setQuery("alp");
          cb.api.typeText("alp");
        } else if (act === "query-z") {
          sel.api.setQuery("zzz");
          cb.api.typeText("zzz");
        } else if (act === "query-clear") {
          sel.api.setQuery("");
          cb.api.typeText("");
        } else if (act === "move-next") {
          sel.api.moveActive(1);
          cb.api.moveActive(1);
          lb.api.keyDown(new KeyboardEvent("keydown", { key: "ArrowDown" }));
        } else if (act === "move-prev") {
          sel.api.moveActive(-1);
          cb.api.moveActive(-1);
          lb.api.keyDown(new KeyboardEvent("keydown", { key: "ArrowUp" }));
        } else if (act === "select-a") {
          sel.api.select("a");
          cb.api.choose("a");
          lb.api.press("a");
        } else if (act === "select-dis") {
          sel.api.select("dis");
          cb.api.choose("dis");
          lb.api.press("dis");
        } else if (act === "select-c") {
          sel.api.select("c");
          cb.api.choose("c");
          lb.api.press("c");
        } else if (act === "toggle-readonly") {
          readOnly = !readOnly;
          sel.update({ readOnly });
          lb.update({ readOnly });
        } else if (act === "toggle-disabled") {
          disabled = !disabled;
          sel.update({ disabled });
          cb.update({ disabled });
          lb.update({ disabled });
        } else if (act === "menu-sub") {
          menu.api.activateItem("file");
          menu.api.activateItem("dis");
        } else if (act === "menu-close") {
          menu.api.close();
        }
      }

      const selState = sel.get();
      const selVisible = sel.api.visible().map((e) => e.option.value);
      const cbState = cb.get();
      const cbVisible = cb.api.visible().map((e) => e.option.value);
      const cbActiveOpt = OPTIONS.find((o) => o.value === cbState.active);
      const lbActiveOpt = OPTIONS.find((o) => o.value === lb.get().active);
      const out: State = {
        readOnly,
        disabled,
        selectOpen: sel.api.isOpen(),
        selectVal: sel.api.value(),
        selectQuery: selState.query,
        selectActive: selState.active,
        selectActiveVisible:
          selState.active === undefined || selVisible.includes(selState.active),
        cbOpen: cb.api.isOpen(),
        cbVal: cb.api.value(),
        cbActiveDisabled: cbActiveOpt?.disabled === true,
        cbActiveVisible:
          cbState.active === undefined || cbVisible.includes(cbState.active),
        lbVal: lb.api.value(),
        lbActiveDisabled: lbActiveOpt?.disabled === true,
        menuPath: menu.get().openPath,
        trace,
      };
      sel.dispose();
      cb.dispose();
      lb.dispose();
      menu.dispose();
      return out;
    };

    const res = exploreModel<State, Action>({
      initial: () => evalList([]),
      key: (s) =>
        `${s.readOnly}|${s.disabled}|${s.selectOpen}|${String(s.selectVal)}|${s.selectQuery}|${s.selectActive}|${s.cbOpen}|${s.cbVal}|${String(s.lbVal)}|${s.menuPath.join("/")}`,
      actions: () => ALL_ACTIONS,
      step: (s, act) => evalList([...s.trace, act]),
      maxDepth: 4,
      maxStates: 2000,
      invariants: [
        {
          name: "disabled option never selected or active, and active stays in filtered rows",
          check: (s) =>
            s.selectVal !== "dis" &&
            s.selectActive !== "dis" &&
            s.selectActiveVisible &&
            s.cbVal !== "dis" &&
            !s.cbActiveDisabled &&
            s.cbActiveVisible &&
            s.lbVal !== "dis" &&
            !s.lbActiveDisabled,
        },
        {
          name: "closing select clears transient query",
          check: (s, prev, act) => {
            if (prev && act === "close") {
              return s.selectQuery === "";
            }
            return true;
          },
        },
        {
          name: "readOnly blocks select and listbox value changes",
          check: (s, prev, act) => {
            if (prev && prev.readOnly && (act === "select-a" || act === "select-c")) {
              return s.selectVal === prev.selectVal && s.lbVal === prev.lbVal;
            }
            return true;
          },
        },
        {
          name: "disabled refuses open on select and combobox",
          check: (s, prev, act) => {
            if (prev && prev.disabled && act === "open") {
              return !s.selectOpen && !s.cbOpen;
            }
            return true;
          },
        },
        {
          name: "closing menu empties openPath",
          check: (s, prev, act) => {
            if (prev && act === "menu-close") {
              return s.menuPath.length === 0;
            }
            return true;
          },
        },
      ],
    });
    expect(res.ok, res.ok ? "" : `list/menu failed (${res.violation}): ${res.detail}`).toBe(true);
  }, 30_000);

  it("4. carousel / pagination / rating / slider bounds & clamping machine", () => {
    type Action =
      | "step-up"
      | "step-down"
      | "jump-low"
      | "jump-high"
      | "toggle-loop"
      | "toggle-readonly";

    interface State {
      readonly loop: boolean;
      readonly readOnly: boolean;
      readonly carouselIdx: number;
      readonly page: number;
      readonly rating: number;
      readonly slider: readonly number[];
      readonly trace: readonly Action[];
    }

    const ACTIONS: readonly Action[] = [
      "step-up",
      "step-down",
      "jump-low",
      "jump-high",
      "toggle-loop",
      "toggle-readonly",
    ];

    const evalRange = (trace: readonly Action[]): State => {
      let loop = false;
      let readOnly = false;
      const car = carouselPrimitive({ slideCount: 4, defaultIndex: 0, loop });
      const pag = paginationPrimitive({ pageCount: 5, defaultPage: 1 });
      const rat = ratingPrimitive({ value: 2, max: 5, allowHalf: true, readOnly });
      const sld = sliderPrimitive({
        min: 0,
        max: 100,
        step: 5,
        minStepsBetweenThumbs: 2,
        defaultValue: [20, 60],
        readOnly,
      });

      for (const act of trace) {
        if (act === "step-up") {
          car.api.next();
          pag.api.goTo(pag.api.page + 1, "next-press");
          rat.api.setValue(rat.api.value + 0.5);
          sld.api.keyDown(0, { key: "ArrowRight" });
        } else if (act === "step-down") {
          car.api.previous();
          pag.api.goTo(pag.api.page - 1, "previous-press");
          rat.api.setValue(rat.api.value - 0.5);
          sld.api.keyDown(1, { key: "ArrowLeft" });
        } else if (act === "jump-low") {
          car.api.go(-10);
          pag.api.goTo(-10, "first-press");
          rat.api.setValue(-5);
          sld.api.setValue([-50, 5]);
        } else if (act === "jump-high") {
          car.api.go(99);
          pag.api.goTo(99, "last-press");
          rat.api.setValue(99);
          sld.api.setValue([95, 200]);
        } else if (act === "toggle-loop") {
          loop = !loop;
          car.update({ loop });
        } else if (act === "toggle-readonly") {
          readOnly = !readOnly;
          rat.update({ readOnly });
          sld.update({ readOnly });
        }
      }

      const out: State = {
        loop,
        readOnly,
        carouselIdx: car.api.index(),
        page: pag.api.page,
        rating: rat.api.value,
        slider: sld.api.value as number[],
        trace,
      };
      car.dispose();
      pag.dispose();
      rat.dispose();
      sld.dispose();
      return out;
    };

    const res = exploreModel<State, Action>({
      initial: () => evalRange([]),
      key: (s) =>
        `${s.loop}|${s.readOnly}|${s.carouselIdx}|${s.page}|${s.rating}|${s.slider.join(",")}`,
      actions: () => ACTIONS,
      step: (s, act) => evalRange([...s.trace, act]),
      maxDepth: 5,
      maxStates: 2000,
      invariants: [
        {
          name: "carousel index always in [0, 3]",
          check: (s) => s.carouselIdx >= 0 && s.carouselIdx <= 3,
        },
        {
          name: "pagination page always in [1, 5]",
          check: (s) => s.page >= 1 && s.page <= 5,
        },
        {
          name: "rating always in [0, 5] on 0.5 grid",
          check: (s) => s.rating >= 0 && s.rating <= 5 && Math.round(s.rating * 2) === s.rating * 2,
        },
        {
          name: "slider thumbs sorted, bounded in [0, 100], and >= 10 apart",
          check: (s) =>
            s.slider.length === 2 &&
            s.slider[0]! >= 0 &&
            s.slider[1]! <= 100 &&
            s.slider[1]! - s.slider[0]! >= 10,
        },
        {
          name: "readOnly blocks rating and slider value changes",
          check: (s, prev, act) => {
            if (
              prev &&
              prev.readOnly &&
              (act === "step-up" || act === "step-down" || act === "jump-low" || act === "jump-high")
            ) {
              return (
                s.rating === prev.rating &&
                s.slider[0] === prev.slider[0] &&
                s.slider[1] === prev.slider[1]
              );
            }
            return true;
          },
        },
      ],
    });
    expect(res.ok, res.ok ? "" : `bounds/clamping failed (${res.violation}): ${res.detail}`).toBe(true);
  });

  it("5. randomized forall sequences over slider and rating preserve invariants", () => {
    forall(
      gen.record({
        ops: gen.array(gen.pick(["up0", "down0", "up1", "down1", "home0", "end1"] as const), 1, 20),
        gapSteps: gen.int(0, 3),
      }),
      ({ ops, gapSteps }) => {
        const sld = sliderPrimitive({
          min: 0,
          max: 100,
          step: 5,
          minStepsBetweenThumbs: gapSteps,
          defaultValue: [25, 75],
        });
        for (const op of ops) {
          if (op === "up0") sld.api.keyDown(0, { key: "ArrowRight" });
          else if (op === "down0") sld.api.keyDown(0, { key: "ArrowLeft" });
          else if (op === "up1") sld.api.keyDown(1, { key: "ArrowRight" });
          else if (op === "down1") sld.api.keyDown(1, { key: "ArrowLeft" });
          else if (op === "home0") sld.api.keyDown(0, { key: "Home" });
          else if (op === "end1") sld.api.keyDown(1, { key: "End" });

          const val = sld.api.value as number[];
          expect(val[0]!).toBeGreaterThanOrEqual(0);
          expect(val[1]!).toBeLessThanOrEqual(100);
          expect(val[1]! - val[0]!).toBeGreaterThanOrEqual(gapSteps * 5);
        }
        sld.dispose();
      },
    );
  });
});
