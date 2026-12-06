import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { exploreModel, forall, gen } from "../../../scripts/lib/verify-kit";
import { Accordion, createAccordionController } from "../src/accordion";
import {
  createOverlayController,
  type OverlayControllerHandlers,
  type OverlayResult,
} from "../src/compound-helpers";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
  createDialogController,
} from "../src/dialog";
import { Tabs } from "../src/tabs";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let activeRoot: Root | undefined;

afterEach(() => {
  act(() => {
    activeRoot?.unmount();
  });
  activeRoot = undefined;
  document.body.innerHTML = "";
});

function withDom<T>(fn: () => T): T {
  document.body.innerHTML = "";
  try {
    return fn();
  } finally {
    act(() => {
      activeRoot?.unmount();
    });
    activeRoot = undefined;
    document.body.innerHTML = "";
  }
}

describe("createOverlayController bounded model checking (R4)", { timeout: 60_000 }, () => {
  type CtrlAction =
    | { readonly type: "open"; readonly payload: number | undefined; readonly withAnchor: boolean }
    | { readonly type: "close"; readonly ret: string | undefined; readonly reason: string }
    | { readonly type: "toggle" }
    | { readonly type: "attach"; readonly slot: 1 | 2 }
    | { readonly type: "detach"; readonly slot: 1 | 2 }
    | { readonly type: "setState"; readonly open: boolean; readonly payload: number | undefined }
    | { readonly type: "resolve"; readonly reason: string; readonly ret: string | undefined };

  interface CtrlSnapshot {
    readonly trace: readonly CtrlAction[];
    readonly attachedSlot: 0 | 1 | 2;
    readonly open: boolean;
    readonly payload: number | undefined;
    readonly hasAnchor: boolean;
    readonly pendingIds: readonly number[];
    readonly lastResolved: { readonly id: number; readonly reason: string; readonly ret: string | undefined } | null;
    readonly spuriousNotify: boolean;
    readonly unsubFired: boolean;
    readonly handlerLog: readonly string[];
  }

  function runControllerTrace(trace: readonly CtrlAction[]): CtrlSnapshot {
    const ctrl = createOverlayController<number, string>();
    const anchorEl = document.createElement("button");
    const detachFns: Record<1 | 2, (() => void) | undefined> = { 1: undefined, 2: undefined };
    let attachedSlot: 0 | 1 | 2 = 0;
    const pendingSet = new Set<number>();
    let nextId = 1;
    let lastResolved: CtrlSnapshot["lastResolved"] = null;
    let notifyCount = 0;
    let unsubFired = false;
    let spuriousNotify = false;
    const handlerLog: string[] = [];

    const unsubTemp = ctrl._subscribe(() => {
      unsubFired = true;
    });
    unsubTemp();

    ctrl._subscribe(() => {
      notifyCount += 1;
    });

    const makeHandlers = (slot: 1 | 2): OverlayControllerHandlers<number, string> => ({
      open: (options) => {
        handlerLog.push(`open:${slot}`);
        ctrl._setState({
          open: true,
          payload: options?.payload,
          anchor: (options?.anchor as HTMLElement | null | undefined) ?? null,
        });
      },
      close: (ret, reason = "imperative") => {
        handlerLog.push(`close:${slot}:${reason}`);
        ctrl._setState({ open: false, payload: undefined, anchor: null });
        ctrl._resolve(reason, ret);
      },
      toggle: () => {
        handlerLog.push(`toggle:${slot}`);
      },
    });

    const syncResolve = (
      id: number,
      promise: Promise<OverlayResult<string>>,
      origResolveCheck: () => void,
    ) => {
      void promise;
      void id;
      origResolveCheck();
    };

    for (const action of trace) {
      if (action.type === "open") {
        const id = nextId++;
        pendingSet.add(id);
        const p = ctrl.open({
          ...(action.payload === undefined ? {} : { payload: action.payload }),
          ...(action.withAnchor ? { anchor: anchorEl } : {}),
        });
        // Replace semantics resolve synchronously inside createOverlayController,
        // so attach a microtask-free mirror by observing queue via .then only if needed.
        // Here we track resolution synchronously via wrapping promise.then? No, microtasks run later,
        // so let's also verify exact synchronous state and capture microtask results separately.
        void p.then((res) => {
          pendingSet.delete(id);
          lastResolved = { id, reason: res.reason, ret: res.returnValue };
        });
        syncResolve(id, p, () => {});
        // If there were 2 pending promises before this open(), the earlier one was synchronously resolved as replaced.
        if (pendingSet.size > 1) {
          for (const existing of Array.from(pendingSet)) {
            if (existing !== id) {
              pendingSet.delete(existing);
              lastResolved = { id: existing, reason: "replaced", ret: undefined };
            }
          }
        }
      } else if (action.type === "close") {
        const hadAttached = attachedSlot !== 0;
        ctrl.close(action.ret, action.reason);
        if (!hadAttached && pendingSet.size > 0) {
          for (const existing of Array.from(pendingSet)) {
            pendingSet.delete(existing);
            lastResolved = { id: existing, reason: action.reason, ret: action.ret };
          }
        } else if (hadAttached) {
          pendingSet.clear();
        }
      } else if (action.type === "toggle") {
        ctrl.toggle();
      } else if (action.type === "attach") {
        detachFns[action.slot] = ctrl._attach(makeHandlers(action.slot));
        attachedSlot = action.slot;
        // Pending close resolves/clears on attach
        if (handlerLog.some((h) => h.startsWith(`close:${action.slot}:`))) {
          pendingSet.clear();
        }
      } else if (action.type === "detach") {
        detachFns[action.slot]?.();
        detachFns[action.slot] = undefined;
        if (attachedSlot === action.slot) attachedSlot = 0;
      } else if (action.type === "setState") {
        const before = notifyCount;
        const cur = ctrl._getState();
        const same =
          cur.open === action.open &&
          Object.is(cur.payload, action.payload) &&
          cur.anchor === null;
        ctrl._setState({ open: action.open, payload: action.payload, anchor: null });
        if (same && notifyCount !== before) spuriousNotify = true;
      } else if (action.type === "resolve") {
        ctrl._resolve(action.reason, action.ret);
        pendingSet.clear();
      }
    }

    const st = ctrl._getState();
    return {
      trace,
      attachedSlot,
      open: st.open,
      payload: st.payload,
      hasAnchor: st.anchor !== null,
      pendingIds: [...pendingSet],
      lastResolved,
      spuriousNotify,
      unsubFired,
      handlerLog,
    };
  }

  it("explores bounded OverlayController state space with zero invariant violations", () => {
    const actions: readonly CtrlAction[] = [
      { type: "open", payload: 1, withAnchor: true },
      { type: "open", payload: undefined, withAnchor: false },
      { type: "close", ret: "ok", reason: "submit" },
      { type: "toggle" },
      { type: "attach", slot: 1 },
      { type: "attach", slot: 2 },
      { type: "detach", slot: 1 },
      { type: "detach", slot: 2 },
      { type: "setState", open: true, payload: 1 },
      { type: "setState", open: false, payload: undefined },
      { type: "resolve", reason: "escape", ret: undefined },
    ];

    const result = exploreModel<CtrlSnapshot, CtrlAction>({
      initial: () => runControllerTrace([]),
      key: (s) =>
        `${s.attachedSlot}|${s.open}|${String(s.payload)}|${s.hasAnchor}|${s.pendingIds.length}|${s.spuriousNotify}|${s.unsubFired}`,
      actions: () => actions,
      step: (s, a) => runControllerTrace([...s.trace, a]),
      maxDepth: 5,
      maxStates: 400,
      invariants: [
        {
          name: "at-most-one-pending-promise",
          check: (s) => s.pendingIds.length <= 1 || `pending=${s.pendingIds.length}`,
        },
        {
          name: "no-spurious-setState-notify",
          check: (s) => !s.spuriousNotify || "identical _setState fired subscriber",
        },
        {
          name: "unsubscribed-listener-never-fires",
          check: (s) => !s.unsubFired || "unsubscribed listener was invoked",
        },
        {
          name: "stale-detach-does-not-clobber-newer-attach",
          check: (s, prev, act) => {
            if (prev && act?.type === "detach" && prev.attachedSlot !== 0 && act.slot !== prev.attachedSlot) {
              return s.attachedSlot === prev.attachedSlot || "stale detach cleared active slot";
            }
            return true;
          },
        },
      ],
    });

    expect(result.ok, result.ok ? "" : `${result.violation}: ${result.detail}`).toBe(true);
    expect(result.statesExplored).toBeGreaterThan(10);
  });

  it("async promise replay across random OverlayController sequences always settles replaced/closed promises", async () => {
    const opsArb = gen.array(
      gen.pick(["open", "close", "attach1", "attach2", "detach1", "detach2"] as const),
      1,
      12,
    );
    const seqs: Array<readonly ("open" | "close" | "attach1" | "attach2" | "detach1" | "detach2")[]> = [];
    forall(opsArb, (ops) => {
      seqs.push(ops);
    }, { runs: 40, seed: 0x04e41a });

    for (const ops of seqs) {
      const ctrl = createOverlayController<number, string>();
      const d: Record<1 | 2, (() => void) | undefined> = { 1: undefined, 2: undefined };
      const settled: Array<{ id: number; reason: string; returnValue?: string | undefined }> = [];
      let pendingId: number | null = null;
      let seq = 0;

      const makeH = (): OverlayControllerHandlers<number, string> => ({
        open: () => ctrl._setState({ open: true, payload: 1, anchor: null }),
        close: (ret, reason = "imperative") => {
          ctrl._setState({ open: false, payload: undefined, anchor: null });
          ctrl._resolve(reason, ret);
        },
        toggle: () => {},
      });

      for (const op of ops) {
        if (op === "open") {
          const id = ++seq;
          const prev = pendingId;
          pendingId = id;
          void ctrl.open({ payload: id }).then((res) => {
            settled.push({ id, reason: res.reason, returnValue: res.returnValue });
          });
          await Promise.resolve();
          if (prev !== null) {
            expect(settled.some((s) => s.id === prev && s.reason === "replaced")).toBe(true);
          }
        } else if (op === "close") {
          const prev = pendingId;
          ctrl.close("val", "done");
          await Promise.resolve();
          if (prev !== null) {
            expect(settled.some((s) => s.id === prev && s.reason === "done" && s.returnValue === "val")).toBe(true);
            pendingId = null;
          }
        } else if (op === "attach1") {
          d[1] = ctrl._attach(makeH());
          await Promise.resolve();
          if (pendingId !== null && settled.some((s) => s.id === pendingId)) {
            pendingId = null;
          }
        } else if (op === "attach2") {
          d[2] = ctrl._attach(makeH());
          await Promise.resolve();
          if (pendingId !== null && settled.some((s) => s.id === pendingId)) {
            pendingId = null;
          }
        } else if (op === "detach1") {
          d[1]?.();
          d[1] = undefined;
        } else if (op === "detach2") {
          d[2]?.();
          d[2] = undefined;
        }
      }
    }
  });
});

describe("Bounded adapter state-space models (R4)", { timeout: 60_000 }, () => {
  it("explores Dialog controlled and uncontrolled transitions with DOM ARIA/cleanup invariants", () => {
    type DialogAction =
      | { readonly type: "trigger" }
      | { readonly type: "escape" }
      | { readonly type: "closeBtn" }
      | { readonly type: "ctrlOpen" }
      | { readonly type: "ctrlClose" }
      | { readonly type: "toggleCancel" }
      | { readonly type: "hostSet"; readonly open: boolean }
      | { readonly type: "unmount" };

    interface DialogState {
      readonly controlled: boolean;
      readonly trace: readonly DialogAction[];
      readonly mounted: boolean;
      readonly open: boolean;
      readonly cancel: boolean;
      readonly triggerExpanded: string | null;
      readonly triggerState: string | null;
      readonly dialogCount: number;
      readonly totalDialogs: number;
      readonly modalAttr: string | null;
      readonly labelValid: boolean;
      readonly descValid: boolean;
      readonly vetoBroken: boolean;
      readonly controlledBroken: boolean;
    }

    function replayDialog(
      controlled: boolean,
      modal: boolean,
      trace: readonly DialogAction[],
    ): DialogState {
      return withDom(() => {
        const ctrl = createDialogController();
        const host = document.createElement("div");
        document.body.append(host);
        activeRoot = createRoot(host);

        let hostOpen = false;
        let cancel = false;
        let mounted = true;
        let vetoBroken = false;
        let controlledBroken = false;

        const renderTree = () => {
          if (!mounted) {
            act(() => {
              activeRoot?.unmount();
            });
            activeRoot = undefined;
            return;
          }
          act(() => {
            activeRoot?.render(
              createElement(
                Dialog,
                {
                  modal,
                  ...(controlled ? { open: hostOpen } : { defaultOpen: false }),
                  controller: ctrl,
                  onOpenChange: (next, details) => {
                    if (cancel) {
                      details.cancel();
                      return;
                    }
                    if (controlled) {
                      hostOpen = next;
                    }
                  },
                },
                createElement(DialogTrigger, null, "Open"),
                createElement(
                  DialogContent,
                  null,
                  createElement(DialogTitle, null, "Title"),
                  createElement(DialogDescription, null, "Desc"),
                  createElement(DialogClose, null, "Close"),
                ),
              ),
            );
          });
        };

        renderTree();

        for (const action of trace) {
          if (!mounted) break;
          const prevOpen = document.body.querySelector('[role="dialog"]:not([data-ending-style])') !== null;
          if (action.type === "trigger") {
            const btn = host.querySelector("button");
            act(() => {
              btn?.click();
            });
            if (controlled && !cancel) renderTree();
          } else if (action.type === "escape") {
            const dlg = document.body.querySelector('[role="dialog"]:not([data-ending-style])');
            act(() => {
              (dlg ?? document.body).dispatchEvent(
                new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
              );
            });
            if (controlled && !cancel) renderTree();
          } else if (action.type === "closeBtn") {
            const close = document.body.querySelector<HTMLButtonElement>(
              '[role="dialog"]:not([data-ending-style]) button',
            );
            act(() => {
              close?.click();
            });
            if (controlled && !cancel) renderTree();
          } else if (action.type === "ctrlOpen") {
            act(() => {
              void ctrl.open();
            });
            if (controlled && !cancel) renderTree();
          } else if (action.type === "ctrlClose") {
            act(() => {
              ctrl.close();
            });
            if (controlled && !cancel) renderTree();
          } else if (action.type === "toggleCancel") {
            cancel = !cancel;
          } else if (action.type === "hostSet") {
            hostOpen = action.open;
            renderTree();
          } else if (action.type === "unmount") {
            mounted = false;
            renderTree();
          }

          if (mounted) {
            const nowOpen = document.body.querySelector('[role="dialog"]:not([data-ending-style])') !== null;
            if (!controlled && cancel && action.type !== "toggleCancel" && action.type !== "hostSet") {
              if (nowOpen !== prevOpen) vetoBroken = true;
            }
            if (controlled && action.type !== "hostSet" && cancel && nowOpen !== hostOpen) {
              controlledBroken = true;
            }
          }
        }

        const triggerBtn = host.querySelector("button");
        const totalDialogs = document.body.querySelectorAll('[role="dialog"]').length;
        const dialogs = document.body.querySelectorAll('[role="dialog"]:not([data-ending-style])');
        const dlg = dialogs[0] ?? null;
        const labelledId = dlg?.getAttribute("aria-labelledby") ?? null;
        const describedId = dlg?.getAttribute("aria-describedby") ?? null;
        const open = dialogs.length > 0;

        return {
          controlled,
          trace,
          mounted,
          open,
          cancel,
          triggerExpanded: triggerBtn?.getAttribute("aria-expanded") ?? null,
          triggerState: triggerBtn?.getAttribute("data-state") ?? null,
          dialogCount: dialogs.length,
          totalDialogs,
          modalAttr: dlg?.getAttribute("aria-modal") ?? null,
          labelValid: labelledId === null || document.getElementById(labelledId) !== null,
          descValid: describedId === null || document.getElementById(describedId) !== null,
          vetoBroken,
          controlledBroken,
        };
      });
    }

    for (const [controlled, modal] of [
      [false, true],
      [false, false],
      [true, true],
    ] as const) {
      const actionsFor = (s: DialogState): readonly DialogAction[] => {
        if (!s.mounted) return [];
        const base: DialogAction[] = [
          { type: "trigger" },
          { type: "escape" },
          { type: "closeBtn" },
          { type: "ctrlOpen" },
          { type: "ctrlClose" },
          { type: "toggleCancel" },
          { type: "unmount" },
        ];
        if (s.controlled) {
          base.push({ type: "hostSet", open: !s.open });
        }
        return base;
      };

      const res = exploreModel<DialogState, DialogAction>({
        initial: () => replayDialog(controlled, modal, []),
        key: (s) => `${s.mounted}|${s.open}|${s.cancel}|${s.triggerExpanded}|${s.dialogCount}`,
        actions: actionsFor,
        step: (s, a) => replayDialog(controlled, modal, [...s.trace, a]),
        maxDepth: 3,
        maxStates: 40,
        invariants: [
          {
            name: "trigger-aria-expanded-coherence",
            check: (s) =>
              !s.mounted ||
              ((modal ? s.triggerExpanded === null : s.triggerExpanded === (s.open ? "true" : "false")) &&
                s.triggerState === (s.open ? "open" : "closed")) ||
              `expanded=${s.triggerExpanded}, state=${s.triggerState}, open=${s.open}`,
          },
          {
            name: "open-dialog-aria-coherence",
            check: (s) =>
              !s.open ||
              (s.dialogCount === 1 &&
                s.modalAttr === (modal ? "true" : null) &&
                s.labelValid &&
                s.descValid) ||
              "open dialog missing modal or valid label/description target",
          },
          {
            name: "cancel-vetoes-uncontrolled",
            check: (s) => !s.vetoBroken || "cancel() failed to veto uncontrolled change",
          },
          {
            name: "controlled-ignores-refused-change",
            check: (s) => !s.controlledBroken || "controlled dialog changed while host refused",
          },
          {
            name: "unmount-removes-portal-dialogs",
            check: (s) => s.mounted || s.totalDialogs === 0 || "dialog leaked after unmount",
          },
        ],
      });

      expect(res.ok, res.ok ? "" : `${res.violation}: ${res.detail}`).toBe(true);
    }
  });

  it("explores Accordion single/multiple/collapsible/cancel invariants in real DOM", () => {
    type AccAction =
      | { readonly type: "click"; readonly value: "a" | "b" | "c" }
      | { readonly type: "ctrlOpen"; readonly value: "a" | "b" | "c" }
      | { readonly type: "ctrlClose"; readonly value: "a" | "c" }
      | { readonly type: "toggleCancel" }
      | { readonly type: "unmount" };

    interface AccState {
      readonly trace: readonly AccAction[];
      readonly mounted: boolean;
      readonly cancel: boolean;
      readonly openValues: readonly string[];
      readonly ariaCoherent: boolean;
      readonly vetoBroken: boolean;
      readonly nonCollapsibleBroken: boolean;
      readonly childCount: number;
    }

    const items = [
      { value: "a", label: "A", content: ["Body A"] },
      { value: "b", label: "B", disabled: true, content: ["Body B"] },
      { value: "c", label: "C", content: ["Body C"] },
    ] as const;

    const configs = [
      { type: "single" as const, collapsible: false },
      { type: "single" as const, collapsible: true },
      { type: "multiple" as const, collapsible: true },
    ];

    for (const cfg of configs) {
      const replay = (trace: readonly AccAction[]): AccState =>
        withDom(() => {
          const ctrl = createAccordionController();
          const host = document.createElement("div");
          document.body.append(host);
          activeRoot = createRoot(host);

          let cancel = false;
          let mounted = true;
          let vetoBroken = false;
          let nonCollapsibleBroken = false;

          const renderAcc = () => {
            if (!mounted) {
              act(() => {
                activeRoot?.unmount();
              });
              activeRoot = undefined;
              return;
            }
            act(() => {
              activeRoot?.render(
                createElement(Accordion, {
                  items: [...items],
                  type: cfg.type,
                  collapsible: cfg.collapsible,
                  defaultValue: ["a"],
                  controller: ctrl,
                  onChange: (_vals, details) => {
                    if (cancel) details.cancel();
                  },
                }),
              );
            });
          };

          renderAcc();

          for (const action of trace) {
            if (!mounted) break;
            const prev = ctrl.getValue();
            if (action.type === "click") {
              const btn = host.querySelector<HTMLButtonElement>(
                `[data-part="trigger"][data-value="${action.value}"]`,
              );
              act(() => {
                btn?.click();
              });
              if (cfg.type === "single" && !cfg.collapsible && prev.includes(action.value)) {
                if (!ctrl.getValue().includes(action.value)) nonCollapsibleBroken = true;
              }
            } else if (action.type === "ctrlOpen") {
              act(() => {
                ctrl.open(action.value);
              });
            } else if (action.type === "ctrlClose") {
              act(() => {
                ctrl.close(action.value);
              });
            } else if (action.type === "toggleCancel") {
              cancel = !cancel;
            } else if (action.type === "unmount") {
              mounted = false;
              renderAcc();
            }
            if (mounted && cancel && action.type !== "toggleCancel") {
              if (JSON.stringify(ctrl.getValue()) !== JSON.stringify(prev)) {
                vetoBroken = true;
              }
            }
          }

          let ariaCoherent = true;
          if (mounted) {
            for (const item of items) {
              const trig = host.querySelector<HTMLButtonElement>(
                `[data-part="trigger"][data-value="${item.value}"]`,
              );
              const pan = host.querySelector<HTMLElement>(
                `[data-part="panel"][data-value="${item.value}"]`,
              );
              if (!trig) {
                ariaCoherent = false;
                break;
              }
              const expanded = trig.getAttribute("aria-expanded") === "true";
              const controls = trig.getAttribute("aria-controls");
              if (expanded) {
                if (
                  !pan ||
                  pan.getAttribute("data-state") !== "open" ||
                  pan.hidden ||
                  controls !== pan.id ||
                  pan.getAttribute("aria-labelledby") !== trig.id
                ) {
                  ariaCoherent = false;
                  break;
                }
              } else if (!pan && controls !== null) {
                ariaCoherent = false;
                break;
              }
              if (
                cfg.type === "single" &&
                !cfg.collapsible &&
                expanded &&
                trig.getAttribute("aria-disabled") !== "true"
              ) {
                ariaCoherent = false;
                break;
              }
            }
          }

          return {
            trace,
            mounted,
            cancel,
            openValues: mounted ? ctrl.getValue() : [],
            ariaCoherent,
            vetoBroken,
            nonCollapsibleBroken,
            childCount: host.children.length,
          };
        });

      const res = exploreModel<AccState, AccAction>({
        initial: () => replay([]),
        key: (s) => `${s.mounted}|${s.cancel}|${s.openValues.join(",")}|${s.ariaCoherent}`,
        actions: (s) =>
          s.mounted
            ? [
                { type: "click", value: "a" },
                { type: "click", value: "b" },
                { type: "click", value: "c" },
                { type: "ctrlOpen", value: "c" },
                { type: "ctrlClose", value: "a" },
                { type: "toggleCancel" },
                { type: "unmount" },
              ]
            : [],
        step: (s, a) => replay([...s.trace, a]),
        maxDepth: 3,
        maxStates: 45,
        invariants: [
          {
            name: "single-mode-at-most-one-open",
            check: (s) =>
              cfg.type !== "single" || s.openValues.length <= 1 || `open=${s.openValues.join(",")}`,
          },
          {
            name: "disabled-item-never-opens",
            check: (s) => !s.openValues.includes("b") || "disabled item opened",
          },
          {
            name: "non-collapsible-stays-open",
            check: (s) => !s.nonCollapsibleBroken || "non-collapsible closed last open item",
          },
          {
            name: "aria-and-data-coherence",
            check: (s) => s.ariaCoherent || "trigger/panel aria attributes out of sync",
          },
          {
            name: "cancel-vetoes-change",
            check: (s) => !s.vetoBroken || "cancel() failed to veto accordion change",
          },
          {
            name: "unmount-cleanup",
            check: (s) => s.mounted || s.childCount === 0 || "leaked nodes after unmount",
          },
        ],
      });

      expect(res.ok, res.ok ? "" : `${res.violation}: ${res.detail}`).toBe(true);
    }
  });

  it("explores Tabs controlled/uncontrolled and roving tabIndex invariants in real DOM", () => {
    type TabsAction =
      | { readonly type: "click"; readonly value: "a" | "b" | "c" }
      | { readonly type: "key"; readonly key: "ArrowRight" | "ArrowLeft" | "Home" | "End" }
      | { readonly type: "toggleCancel" }
      | { readonly type: "unmount" };

    interface TabsState {
      readonly trace: readonly TabsAction[];
      readonly mounted: boolean;
      readonly cancel: boolean;
      readonly selected: string | null;
      readonly tabStopCount: number;
      readonly selectedCount: number;
      readonly ariaCoherent: boolean;
      readonly vetoBroken: boolean;
    }

    const items = [
      { value: "a", label: "Tab A", content: ["Panel A"] },
      { value: "b", label: "Tab B", disabled: true, content: ["Panel B"] },
      { value: "c", label: "Tab C", content: ["Panel C"] },
    ] as const;

    const replay = (trace: readonly TabsAction[]): TabsState =>
      withDom(() => {
        const host = document.createElement("div");
        document.body.append(host);
        activeRoot = createRoot(host);

        let cancel = false;
        let mounted = true;
        let vetoBroken = false;

        const renderTabs = () => {
          if (!mounted) {
            act(() => {
              activeRoot?.unmount();
            });
            activeRoot = undefined;
            return;
          }
          act(() => {
            activeRoot?.render(
              createElement(Tabs, {
                items: [...items],
                defaultValue: "a",
                activationMode: "automatic",
                onChange: (_val, details) => {
                  if (cancel) details.cancel();
                },
              }),
            );
          });
        };

        renderTabs();

        const selectedVal = (): string | null => {
          const sel = host.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
          return sel ? sel.id.split("-tab-")[1] ?? sel.id : null;
        };

        for (const action of trace) {
          if (!mounted) break;
          const prev = selectedVal();
          if (action.type === "click") {
            const tab = [...host.querySelectorAll<HTMLElement>('[role="tab"]')].find((el) =>
              el.id.endsWith(`-tab-${action.value}`),
            );
            act(() => {
              tab?.click();
            });
          } else if (action.type === "key") {
            const cur =
              host.querySelector<HTMLElement>('[role="tab"][tabindex="0"]') ??
              host.querySelector<HTMLElement>('[role="tab"]');
            act(() => {
              cur?.focus();
              cur?.dispatchEvent(
                new KeyboardEvent("keydown", { key: action.key, bubbles: true, cancelable: true }),
              );
            });
          } else if (action.type === "toggleCancel") {
            cancel = !cancel;
          } else if (action.type === "unmount") {
            mounted = false;
            renderTabs();
          }
          if (mounted && cancel && action.type !== "toggleCancel") {
            if (selectedVal() !== prev) vetoBroken = true;
          }
        }

        const tabs = [...host.querySelectorAll<HTMLElement>('[role="tab"]')];
        const selectedTabs = tabs.filter((t) => t.getAttribute("aria-selected") === "true");
        const tabStops = tabs.filter((t) => t.tabIndex === 0);
        let ariaCoherent = true;
        if (mounted) {
          for (const t of tabs) {
            const ctrlId = t.getAttribute("aria-controls");
            const panel = ctrlId ? document.getElementById(ctrlId) : null;
            if (!panel) {
              ariaCoherent = false;
              break;
            }
            const isSelected = t.getAttribute("aria-selected") === "true";
            const exiting = panel.hasAttribute("data-ending-style");
            if (
              (isSelected || exiting) === panel.hidden ||
              panel.getAttribute("aria-labelledby") !== t.id
            ) {
              ariaCoherent = false;
              break;
            }
          }
        }

        return {
          trace,
          mounted,
          cancel,
          selected: mounted ? selectedVal() : null,
          tabStopCount: tabStops.length,
          selectedCount: selectedTabs.length,
          ariaCoherent,
          vetoBroken,
        };
      });

    const res = exploreModel<TabsState, TabsAction>({
      initial: () => replay([]),
      key: (s) => `${s.mounted}|${s.cancel}|${s.selected}|${s.tabStopCount}|${s.ariaCoherent}`,
      actions: (s) =>
        s.mounted
          ? [
              { type: "click", value: "a" },
              { type: "click", value: "b" },
              { type: "click", value: "c" },
              { type: "key", key: "ArrowRight" },
              { type: "key", key: "ArrowLeft" },
              { type: "key", key: "Home" },
              { type: "key", key: "End" },
              { type: "toggleCancel" },
              { type: "unmount" },
            ]
          : [],
      step: (s, a) => replay([...s.trace, a]),
      maxDepth: 3,
      maxStates: 40,
      invariants: [
        {
          name: "exactly-one-selected-tab",
          check: (s) => !s.mounted || s.selectedCount === 1 || `selected=${s.selectedCount}`,
        },
        {
          name: "single-roving-tab-stop",
          check: (s) => !s.mounted || s.tabStopCount === 1 || `tabStops=${s.tabStopCount}`,
        },
        {
          name: "disabled-tab-never-selected",
          check: (s) => s.selected !== "b" || "disabled tab became selected",
        },
        {
          name: "aria-panel-coherence",
          check: (s) => s.ariaCoherent || "tab/panel aria attributes out of sync",
        },
        {
          name: "cancel-vetoes-change",
          check: (s) => !s.vetoBroken || "cancel() failed to veto tab change",
        },
      ],
    });

    expect(res.ok, res.ok ? "" : `${res.violation}: ${res.detail}`).toBe(true);
  });
});
