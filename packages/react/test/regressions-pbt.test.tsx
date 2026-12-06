import { act, createElement, createRef, StrictMode } from "react";
import type { ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { forall, gen } from "../../../scripts/lib/verify-kit";
import { Accordion, createAccordionController } from "../src/accordion";
import {
  buildMatchSegments,
  createOverlayController,
  type OverlayControllerHandlers,
} from "../src/compound-helpers";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogTitle,
} from "../src/alert-dialog";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
  createDialogController,
} from "../src/dialog";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
  createPopoverController,
} from "../src/popover";
import { formatGauge, gaugeShare, sharePercent } from "../src/gauge-helpers";
import { Meter, MeterIndicator } from "../src/meter";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuList,
  NavigationMenuTrigger,
} from "../src/navigation-menu";
import { Progress, ProgressIndicator } from "../src/progress";
import {
  Resizable,
  ResizableHandle,
  ResizablePanel,
  createResizableController,
} from "../src/resizable";
import { Tooltip, TooltipContent, TooltipTrigger } from "../src/tooltip";
import { treeFromPaths, visibleTreeRows, type VisibleTreeNode } from "../src/tree";
import { createTriggerFieldEditor } from "../src/trigger-menu-session";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "../src/command";
import { Combobox, ComboboxContent, ComboboxInput, ComboboxItem, ComboboxItemText, ComboboxList } from "../src/combobox";
import { createToaster } from "../src/toast";
import { reactAttributes } from "../src/describe";
import { createConfirm } from "../src/alert-dialog";
import { OverlayHost, createOverlays } from "../src/overlays";
import { Tabs } from "../src/tabs";
import { useAsyncOptions } from "../src/async-options";
import { Dialog as DialogSurface } from "../src/dialog-surface";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "../src/menu";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerType = init.pointerType ?? "mouse";
    }
  }
  globalThis.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
}

let activeRoot: Root | undefined;

afterEach(() => {
  act(() => {
    activeRoot?.unmount();
  });
  activeRoot = undefined;
  document.body.innerHTML = "";
});

function mount(node: ReactElement): HTMLElement {
  act(() => {
    activeRoot?.unmount();
  });
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.append(host);
  activeRoot = createRoot(host);
  act(() => {
    activeRoot?.render(node);
  });
  return host;
}

describe("React historical fix regressions (PBT)", { timeout: 60_000 }, () => {
  it("gaugeShare, sharePercent, and locale-free formatGauge stay clamped and deterministic (f3076610 / 085166e6 / 672ff7db)", () => {
    forall(
      gen.record({
        min: gen.int(-200, 200),
        span: gen.int(-20, 400),
        value: gen.int(-300, 700),
      }),
      ({ min, span, value }) => {
        const max = min + span;
        const share = gaugeShare(value, min, max);
        expect(Number.isFinite(share)).toBe(true);
        expect(share).toBeGreaterThanOrEqual(0);
        expect(share).toBeLessThanOrEqual(100);
        if (max <= min) {
          expect(share).toBe(value >= max ? 100 : 0);
        } else {
          expect(gaugeShare(value + 1, min, max)).toBeGreaterThanOrEqual(share);
        }
        const pct = sharePercent(share);
        expect(pct.endsWith("%")).toBe(true);
        expect(formatGauge(value, share, undefined, undefined)).toBe(`${Math.round(share)}%`);
      },
      { runs: 200, seed: 0x672f01 },
    );

    forall(
      gen.record({
        min: gen.int(0, 50),
        span: gen.int(10, 200),
        value: gen.int(-20, 300),
      }),
      ({ min, span, value }) => {
        const max = min + span;
        const expectedShare = gaugeShare(value, min, max);
        const expectedText = `${Math.round(expectedShare)}%`;
        const expectedWidth = sharePercent(expectedShare);

        const pHost = mount(
          createElement(
            Progress,
            { value, min, max, label: "Upload" },
            createElement(ProgressIndicator, null),
          ),
        );
        const pRoot = pHost.querySelector('[role="progressbar"]');
        const pBar = pHost.querySelector<HTMLElement>('[data-part="bar"]');
        expect(pRoot?.getAttribute("aria-valuetext")).toBe(expectedText);
        expect(pBar?.style.width).toBe(expectedWidth);

        const mHost = mount(
          createElement(
            Meter,
            { value, min, max, label: "CPU" },
            createElement(MeterIndicator, null),
          ),
        );
        const mRoot = mHost.querySelector('[role="meter"]');
        const mBar = mHost.querySelector<HTMLElement>('[data-part="bar"]');
        expect(mRoot?.getAttribute("aria-valuetext")).toBe(expectedText);
        expect(mBar?.style.width).toBe(expectedWidth);
      },
      { runs: 25, seed: 0xf30766 },
    );
  });

  it("createOverlayController open/close/toggle/_attach/_detach resolve pending promises without leaks (b9dc7097)", async () => {
    type Op = "open" | "close" | "toggle" | "attach" | "detach";
    await (async () => {
      const trials: Op[][] = [];
      forall(
        gen.array(gen.pick(["open", "close", "toggle", "attach", "detach"] as const), 1, 14),
        (ops) => {
          trials.push(ops);
        },
        { runs: 40, seed: 0xb9dc70 },
      );

      for (const ops of trials) {
        const ctrl = createOverlayController<number, string>();
        let attached = false;
        let detachFn: (() => void) | undefined;
        let openState = false;
        const promises: Array<{
          settled: boolean;
          result?: { reason: string; returnValue?: string | undefined };
        }> = [];

        const handlers: OverlayControllerHandlers<number, string> = {
          open: (options) => {
            openState = true;
            ctrl._setState({
              open: true,
              payload: options?.payload,
              anchor: (options?.anchor as HTMLElement | null | undefined) ?? null,
            });
          },
          close: (ret, reason = "imperative") => {
            openState = false;
            ctrl._setState({ open: false, payload: undefined, anchor: null });
            ctrl._resolve(reason, ret);
          },
          toggle: (options) => {
            if (openState) {
              handlers.close(undefined, "toggle");
            } else {
              handlers.open(options);
            }
          },
        };

        for (const op of ops) {
          if (op === "open") {
            const tracker: {
              settled: boolean;
              result?: { reason: string; returnValue?: string | undefined };
            } = { settled: false };
            const prevOpen = promises.find((p) => !p.settled);
            const promise = ctrl.open({ payload: 7 });
            promise.then((res) => {
              tracker.settled = true;
              tracker.result = res;
            });
            promises.push(tracker);
            await Promise.resolve();
            if (prevOpen !== undefined) {
              expect(prevOpen.settled).toBe(true);
              expect(prevOpen.result?.reason).toBe("replaced");
            }
          } else if (op === "close") {
            const pending = promises.find((p) => !p.settled);
            ctrl.close("ok", "done");
            await Promise.resolve();
            if (pending !== undefined) {
              expect(pending.settled).toBe(true);
              expect(pending.result?.reason).toBe("done");
              expect(pending.result?.returnValue).toBe("ok");
            }
          } else if (op === "toggle") {
            ctrl.toggle();
            await Promise.resolve();
          } else if (op === "attach") {
            if (!attached) {
              detachFn = ctrl._attach(handlers);
              attached = true;
            }
          } else if (op === "detach") {
            detachFn?.();
            detachFn = undefined;
            attached = false;
          }
          const unresolved = promises.filter((p) => !p.settled);
          expect(unresolved.length).toBeLessThanOrEqual(1);
        }
      }
    })();
  });

  it("Dialog controller open() and close() commit synchronously outside DOM events (b9dc7097)", () => {
    forall(
      gen.array(gen.bool(), 1, 8),
      (sequence) => {
        const ctrl = createDialogController();
        mount(
          createElement(
            Dialog,
            { controller: ctrl },
            createElement(DialogTrigger, null, "Open"),
            createElement(DialogContent, null, createElement(DialogTitle, null, "Confirm")),
          ),
        );
        for (const wantOpen of sequence) {
          if (wantOpen) {
            act(() => {
              void ctrl.open();
            });
            expect(
              document.body.querySelector('[role="dialog"]:not([data-ending-style])'),
            ).not.toBeNull();
            expect(
              document.body.querySelector("button")?.getAttribute("data-state"),
            ).toBe("open");
          } else {
            act(() => {
              ctrl.close();
            });
            expect(
              document.body.querySelector('[role="dialog"]:not([data-ending-style])'),
            ).toBeNull();
            expect(
              document.body.querySelector("button")?.getAttribute("data-state"),
            ).toBe("closed");
          }
        }
      },
      { runs: 15, seed: 0xb9dc02 },
    );
  });

  it("Accordion preserves single-mode, collapsible=false, disabled, and cancel() invariants (1cec48af)", () => {
    const items = [
      { value: "a", label: "Alpha", content: ["Body A"] },
      { value: "b", label: "Beta", disabled: true, content: ["Body B"] },
      { value: "c", label: "Gamma", content: ["Body C"] },
    ];
    forall(
      gen.record({
        type: gen.pick(["single", "multiple"] as const),
        collapsible: gen.bool(),
        cancelAll: gen.bool(),
        steps: gen.array(gen.pick(["a", "b", "c"] as const), 1, 6),
      }),
      ({ type, collapsible, cancelAll, steps }) => {
        const ctrl = createAccordionController();
        const host = mount(
          createElement(Accordion, {
            items,
            type,
            collapsible,
            defaultValue: ["a"],
            controller: ctrl,
            onChange: (_vals, details) => {
              if (cancelAll) details.cancel();
            },
          }),
        );

        for (const target of steps) {
          const before = ctrl.getValue();
          const btn = host.querySelector<HTMLButtonElement>(`[data-part="trigger"][data-value="${target}"]`);
          expect(btn).not.toBeNull();
          act(() => {
            btn?.click();
          });
          const after = ctrl.getValue();
          if (cancelAll) {
            expect(after).toEqual(before);
          }
          expect(after).not.toContain("b");
          if (type === "single") {
            expect(after.length).toBeLessThanOrEqual(1);
            if (!collapsible && before.includes("a")) {
              expect(after.length).toBe(1);
            }
          }
        }
      },
      { runs: 30, seed: 0x1cec48 },
    );
  });

  it("Resizable panel body following collapsed re-renders on collapse()/expand() (954bb0b1)", () => {
    forall(
      gen.array(gen.pick(["collapse", "expand"] as const), 1, 6),
      (ops) => {
        const ctrl = createResizableController();
        const host = mount(
          createElement(
            Resizable,
            { controller: ctrl, label: "Split" },
            createElement(
              ResizablePanel,
              {
                id: "left",
                defaultSize: 40,
                minSize: 20,
                collapsible: true,
                collapsedSize: 5,
                children: ({ collapsed }: { collapsed: boolean }) =>
                  createElement("span", { "data-testid": "body" }, collapsed ? "collapsed" : "open"),
              },
            ),
            createElement(ResizableHandle, null),
            createElement(ResizablePanel, { id: "right", defaultSize: 60, minSize: 20 }, "Right"),
          ),
        );
        for (const op of ops) {
          act(() => {
            if (op === "collapse") ctrl.collapse("left");
            else ctrl.expand("left");
          });
          const expectedCollapsed = op === "collapse";
          expect(ctrl.isCollapsed("left")).toBe(expectedCollapsed);
          expect(host.querySelector('[data-testid="body"]')?.textContent).toBe(
            expectedCollapsed ? "collapsed" : "open",
          );
          const sum = ctrl.getLayout().reduce((a, b) => a + b, 0);
          expect(Math.abs(sum - 100)).toBeLessThan(1e-6);
        }
      },
      { runs: 20, seed: 0x954bb0 },
    );
  });

  it("Tooltip names icon-only triggers via aria-labelledby and describes named triggers while open (a5cd0fe2)", () => {
    const prevMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        matches: query.includes("hover") || query.includes("pointer: fine"),
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }),
    });
    try {
      forall(
        gen.record({
          iconOnly: gen.bool(),
          label: gen.pick(["Save", "Delete", "Info"] as const),
        }),
        ({ iconOnly, label }) => {
          const jobs: { run: () => void; cancelled: boolean }[] = [];
          const schedule = (run: () => void) => {
            const job = { run, cancelled: false };
            jobs.push(job);
            return {
              cancel() {
                job.cancelled = true;
              },
            };
          };
          const host = mount(
            createElement(
              Tooltip,
              { delayDuration: 0, closeDelay: 0, schedule },
              createElement(
                TooltipTrigger,
                null,
                iconOnly
                  ? createElement("svg", { "aria-hidden": "true" })
                  : createElement("button", { type: "button" }, label),
              ),
              createElement(TooltipContent, null, "Helpful tip"),
            ),
          );
          const btn = host.querySelector("button");
          expect(btn).not.toBeNull();
          if (iconOnly) {
            expect(btn?.getAttribute("aria-labelledby")).toBeTruthy();
            expect(btn?.getAttribute("aria-describedby")).toBeNull();
          } else {
            expect(btn?.getAttribute("aria-labelledby")).toBeNull();
            expect(btn?.getAttribute("aria-describedby")).toBeNull();
            act(() => {
              btn?.dispatchEvent(
                new PointerEvent("pointerenter", { bubbles: true, pointerType: "mouse" }),
              );
            });
            act(() => {
              for (const job of jobs) {
                if (!job.cancelled) job.run();
              }
            });
            expect(btn?.getAttribute("aria-describedby")).toBeTruthy();
          }
        },
        { runs: 16, seed: 0xa5cd0f },
      );
    } finally {
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        writable: true,
        value: prevMatchMedia,
      });
    }
  });

  it("NavigationMenu applies data-starting-style on reveal commit and evaluates function className (2c717e9c)", () => {
    forall(
      gen.pick(["docs", "api"] as const),
      (id) => {
        const host = mount(
          createElement(
            NavigationMenu,
            { label: "Main", className: (s) => (s.open ? "nav-open" : "nav-closed") },
            createElement(
              NavigationMenuList,
              null,
              createElement(
                NavigationMenuItem,
                { value: id },
                createElement(NavigationMenuTrigger, null, id.toUpperCase()),
                createElement(NavigationMenuContent, null, "Body"),
              ),
            ),
          ),
        );
        const navRoot = host.firstElementChild as HTMLElement | null;
        expect(navRoot?.className).toContain("nav-closed");
        const triggerBtn = host.querySelector<HTMLButtonElement>(`[data-value="${id}"]`);
        expect(triggerBtn).not.toBeNull();
        act(() => {
          triggerBtn?.click();
        });
        expect(navRoot?.className).toContain("nav-open");
        const panel = document.body.querySelector(`[data-menu-panel="${id}"]`);
        expect(panel).not.toBeNull();
        expect(panel?.hasAttribute("data-starting-style")).toBe(true);
      },
      { runs: 10, seed: 0x2c717e },
    );
  });

  it("createTriggerFieldEditor emits input edits after bubbling to window (8a596019)", async () => {
    const input = document.createElement("input");
    document.body.append(input);
    const editor = createTriggerFieldEditor(input);
    const seen: string[] = [];
    const unsub = editor.subscribe((change) => {
      if (change.type === "input") seen.push(change.inserted);
    });

    const letters = ["a", "b", "c"];
    for (const ch of letters) {
      input.value += ch;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    await Promise.resolve();
    expect(seen).toEqual(letters);
    unsub();
  });

  it("treeFromPaths builds prefix-closed unique-sibling trees and visibleTreeRows respects expanded ancestors", () => {
    const segArb = gen.pick(["src", "app", "lib", "utils", "test", "index.ts"] as const);
    const pathArb = gen.map(gen.array(segArb, 1, 4), (parts) => parts.join("/"));
    forall(
      gen.record({
        paths: gen.array(pathArb, 0, 12),
        expandedMask: gen.array(gen.bool(), 0, 12),
      }),
      ({ paths, expandedMask }) => {
        const tree = treeFromPaths(paths);
        const allNodes: Array<{ id: string; parent: string | undefined }> = [];
        const checkUnique = (list: readonly typeof tree[number][], parent: string | undefined): void => {
          const seen = new Set<string>();
          for (const item of list) {
            const id = item.id ?? item.value ?? "";
            expect(seen.has(id)).toBe(false);
            seen.add(id);
            allNodes.push({ id, parent });
            if (parent !== undefined) {
              expect(id.startsWith(`${parent}/`)).toBe(true);
            }
            if (item.children) checkUnique(item.children, id);
          }
        };
        checkUnique(tree, undefined);

        const expandedSet = new Set<string>();
        allNodes.forEach((n, idx) => {
          if (expandedMask[idx % Math.max(1, expandedMask.length)]) expandedSet.add(n.id);
        });
        const rows = visibleTreeRows(tree as readonly VisibleTreeNode[], expandedSet);
        const parentMap = new Map(allNodes.map((n) => [n.id, n.parent]));
        for (const row of rows) {
          let cur = parentMap.get(row.id ?? row.value ?? "");
          while (cur !== undefined) {
            expect(expandedSet.has(cur)).toBe(true);
            cur = parentMap.get(cur);
          }
        }
      },
      { runs: 150, seed: 0x72ee01 },
    );
  });

  it("buildMatchSegments always concatenates back to exact input text", () => {
    const alphabet = "abcABC 12-";
    forall(
      gen.record({
        text: gen.string(alphabet, 0, 24),
        query: gen.string(alphabet, 0, 8),
      }),
      ({ text, query }) => {
        const segs = buildMatchSegments(text, query);
        expect(segs.map((s) => s.text).join("")).toBe(text);
        const matches = segs.filter((s) => s.match);
        expect(matches.length).toBeLessThanOrEqual(1);
        if (matches.length === 1) {
          expect(matches[0]!.text.toLowerCase()).toBe(query.trim().toLowerCase());
        }
      },
      { runs: 200, seed: 0xb01d00 },
    );
  });

  it("details.cancel() vetoes close/action/controller.close across Dialog, AlertDialog, and Popover (R4 regression)", () => {
    forall(
      gen.pick(["dialog-close", "dialog-ctrl", "alert-action", "alert-ctrl", "popover-ctrl"] as const),
      (kind) => {
        if (kind === "dialog-close" || kind === "dialog-ctrl") {
          const ctrl = createDialogController<unknown, string>();
          mount(
            createElement(
              Dialog,
              {
                defaultOpen: true,
                controller: ctrl,
                onOpenChange: (_next, details) => details.cancel(),
              },
              createElement(
                DialogContent,
                null,
                createElement(DialogTitle, null, "Title"),
                createElement(DialogClose, { value: "cancel" }, "Close"),
              ),
            ),
          );
          act(() => {
            if (kind === "dialog-close") {
              document.body.querySelector<HTMLButtonElement>('[role="dialog"] button')?.click();
            } else {
              ctrl.close("v");
            }
          });
          expect(document.body.querySelector('[role="dialog"]:not([data-ending-style])')).not.toBeNull();
        } else if (kind === "alert-action" || kind === "alert-ctrl") {
          const ctrl = createOverlayController();
          mount(
            createElement(
              AlertDialog,
              {
                defaultOpen: true,
                controller: ctrl,
                onOpenChange: (_next, details) => details.cancel(),
              },
              createElement(
                AlertDialogContent,
                null,
                createElement(AlertDialogTitle, null, "Confirm"),
                createElement(AlertDialogClose, { value: "no" }, "No"),
                createElement(AlertDialogClose, { value: "yes", action: () => undefined }, "Yes"),
              ),
            ),
          );
          act(() => {
            if (kind === "alert-action") {
              const buttons = document.body.querySelectorAll<HTMLButtonElement>('[role="alertdialog"] button');
              buttons[1]?.click();
            } else {
              ctrl.close("yes");
            }
          });
          expect(document.body.querySelector('[role="alertdialog"]:not([data-ending-style])')).not.toBeNull();
        } else {
          const ctrl = createPopoverController();
          let block = false;
          mount(
            createElement(
              Popover,
              {
                controller: ctrl,
                onOpenChange: (_next, details) => {
                  if (block) details.cancel();
                },
              },
              createElement(PopoverTrigger, null, "Open"),
              createElement(PopoverContent, { label: "Info" }, "Body"),
            ),
          );
          act(() => {
            void ctrl.open();
          });
          block = true;
          act(() => {
            ctrl.close("done");
          });
          expect(ctrl._getState().open).toBe(true);
          expect(document.body.querySelector('[data-slot="popover-content"]')?.hasAttribute("hidden")).toBe(false);
        }
      },
      { runs: 15, seed: 0xca4c31 },
    );
  });
});

const flushTimers = async (): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

describe("historical fix regressions (property-based)", { timeout: 60_000 }, () => {
  it("a2279b59: the inline Command's field points at a rendered, enabled option or at none, for any key sequence", () => {
    const keys = ["ArrowDown", "ArrowUp", "Home", "End", "Escape", "Backspace", "a", "n", "x"] as const;
    forall(
      gen.array(gen.pick(keys), 1, 10),
      (sequence) => {
        let text = "";
        const host = mount(
          createElement(
            Command,
            { label: "Actions" },
            createElement(CommandInput, { "aria-label": "Search" }),
            createElement(
              CommandList,
              null,
              createElement(
                CommandGroup,
                null,
                createElement(CommandItem, { value: "new" }, "New"),
                createElement(CommandItem, { value: "open" }, "Open"),
                createElement(CommandItem, { value: "delete", disabled: true }, "Delete"),
              ),
            ),
          ),
        );
        const field = host.querySelector<HTMLInputElement>('[data-part="input"]');
        expect(field).not.toBeNull();
        for (const key of sequence) {
          if (key === "a" || key === "n" || key === "x" || key === "Backspace") {
            text = key === "Backspace" ? text.slice(0, -1) : text + key;
            act(() => {
              Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(field, text);
              field?.dispatchEvent(new Event("input", { bubbles: true }));
            });
          } else {
            act(() => {
              field?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
            });
          }
          const activeId = field?.getAttribute("aria-activedescendant");
          if (activeId) {
            const option = host.ownerDocument.getElementById(activeId);
            expect(option).not.toBeNull();
            expect(option?.getAttribute("role")).toBe("option");
            expect(option?.getAttribute("aria-disabled")).not.toBe("true");
          }
        }
      },
      { runs: 30, seed: 0xa2279b },
    );
  });

  it("18ea1d52: a toaster lists its toasts newest first, keeps the default 5000 ms duration, and update never reopens a closed toast", () => {
    const ops = ["add", "update", "dismiss"] as const;
    forall(
      gen.record({
        max: gen.int(1, 4),
        steps: gen.array(gen.record({ op: gen.pick(ops), index: gen.int(0, 6) }), 1, 14),
      }),
      ({ max, steps }) => {
        const toaster = createToaster({ id: "pbt-toaster", max });
        const issued: string[] = [];
        let live = new Set<string>();
        const closed = new Set<string>();
        for (const { op, index } of steps) {
          if (op === "add" || issued.length === 0) {
            issued.push(toaster({ title: `Message ${issued.length}` }));
          } else {
            const target = issued[index % issued.length] as string;
            if (op === "update") {
              const updated = toaster.update(target, "Changed");
              if (closed.has(target)) {
                expect(updated).toBe(false);
              }
            } else {
              toaster.dismiss(target);
            }
          }
          const listed = toaster.toasts();
          const present = new Set(listed.map((toast) => toast.id));
          for (const id of live) {
            if (!present.has(id)) closed.add(id);
          }
          live = present;
          expect(listed.length).toBeLessThanOrEqual(max);
          for (let i = 0; i + 1 < listed.length; i++) {
            expect(listed[i]!.order).toBeGreaterThan(listed[i + 1]!.order);
          }
          for (const toast of listed) {
            expect(closed.has(toast.id)).toBe(false);
            expect(toast.duration).toBe(5000);
          }
        }
      },
      { runs: 120, seed: 0x18ea1d },
    );
  });

  it("81e50dbc: arrow keys in the composed Combobox never highlight a disabled option, whichever options are disabled", () => {
    forall(
      gen.record({
        disabled: gen.array(gen.bool(), 5, 5),
        keys: gen.array(gen.pick(["ArrowDown", "ArrowUp"] as const), 1, 8),
      }),
      ({ disabled, keys }) => {
        const names = ["alpha", "bravo", "charlie", "delta", "echo"];
        if (disabled.every(Boolean)) return;
        const host = mount(
          createElement(
            Combobox,
            { label: "Letters" },
            createElement(ComboboxInput, null),
            createElement(
              ComboboxContent,
              null,
              createElement(
                ComboboxList,
                null,
                names.map((name, index) =>
                  createElement(
                    ComboboxItem,
                    { key: name, value: name, label: name, disabled: disabled[index] === true },
                    createElement(ComboboxItemText, null),
                  ),
                ),
              ),
            ),
          ),
        );
        const field = host.querySelector<HTMLInputElement>('[role="combobox"]');
        expect(field).not.toBeNull();
        for (const key of keys) {
          act(() => {
            field?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
          });
          const activeId = field?.getAttribute("aria-activedescendant");
          if (activeId) {
            const option = document.getElementById(activeId);
            expect(option?.getAttribute("aria-disabled")).not.toBe("true");
          }
        }
      },
      { runs: 25, seed: 0x81e50d },
    );
  });

  it("084ba792: closing a parent dialog closes every nested dialog, at any depth", () => {
    forall(
      gen.int(1, 3),
      (depth) => {
        const ctrl = createDialogController();
        const nest = (level: number): ReactElement =>
          createElement(
            Dialog,
            { defaultOpen: true },
            createElement(
              DialogContent,
              null,
              createElement(DialogTitle, null, `Level ${level}`),
              level < depth ? nest(level + 1) : null,
            ),
          );
        mount(
          createElement(
            Dialog,
            { defaultOpen: true, controller: ctrl },
            createElement(
              DialogContent,
              null,
              createElement(DialogTitle, null, "Root"),
              depth > 1 ? nest(2) : null,
            ),
          ),
        );
        const openCount = () =>
          document.body.querySelectorAll('[role="dialog"]:not([data-ending-style])').length;
        expect(openCount()).toBeGreaterThanOrEqual(1);
        act(() => {
          ctrl.close();
        });
        expect(openCount()).toBe(0);
      },
      { runs: 12, seed: 0x084ba7 },
    );
  });

  it("ec59bf4b: the popover trigger's className function receives its open state on every change of it", () => {
    forall(
      gen.array(gen.bool(), 1, 8),
      (sequence) => {
        const ctrl = createPopoverController();
        const host = mount(
          createElement(
            Popover,
            { controller: ctrl },
            createElement(
              PopoverTrigger,
              { className: (state: { open: boolean }) => (state.open ? "is-open" : "is-closed") } as never,
              "Open",
            ),
            createElement(PopoverContent, { label: "Info" }, "Body"),
          ),
        );
        const trigger = host.querySelector("button");
        expect(trigger).not.toBeNull();
        for (const want of sequence) {
          act(() => {
            if (want) void ctrl.open();
            else ctrl.close();
          });
          expect(trigger?.className).toBe(want ? "is-open" : "is-closed");
        }
      },
      { runs: 15, seed: 0xec59bf },
    );
  });

  it("f31aaa6a: the popover trigger points at its panel with aria-controls exactly while the panel is open", () => {
    forall(
      gen.array(gen.bool(), 1, 8),
      (sequence) => {
        const ctrl = createPopoverController();
        const host = mount(
          createElement(
            Popover,
            { controller: ctrl },
            createElement(PopoverTrigger, null, "Open"),
            createElement(PopoverContent, { label: "Info" }, "Body"),
          ),
        );
        const trigger = host.querySelector("button");
        expect(trigger).not.toBeNull();
        for (const want of sequence) {
          act(() => {
            if (want) void ctrl.open();
            else ctrl.close();
          });
          expect(trigger?.getAttribute("aria-expanded")).toBe(want ? "true" : "false");
          expect(trigger?.hasAttribute("aria-controls")).toBe(want);
        }
      },
      { runs: 15, seed: 0xf31aaa },
    );
  });

  it("02825a89: an open popover is named by its title, or by its trigger when untitled, and describes itself by its description", () => {
    forall(
      gen.record({ titled: gen.bool(), described: gen.bool() }),
      ({ titled, described }) => {
        const ctrl = createPopoverController();
        const host = mount(
          createElement(
            Popover,
            { controller: ctrl },
            createElement(PopoverTrigger, null, "Open"),
            createElement(
              PopoverContent,
              null,
              titled ? createElement(PopoverTitle, null, "Shipping") : null,
              described ? createElement(PopoverDescription, null, "Where it goes") : null,
              "Body",
            ),
          ),
        );
        const trigger = host.querySelector<HTMLElement>("button");
        act(() => {
          void ctrl.open();
        });
        const panel = document.body.querySelector<HTMLElement>('[role="dialog"]');
        expect(panel).not.toBeNull();
        const labelledBy = panel?.getAttribute("aria-labelledby") ?? "";
        if (titled) {
          expect(document.getElementById(labelledBy)?.textContent).toBe("Shipping");
        } else {
          expect(labelledBy).not.toBe("");
          expect(labelledBy).toBe(trigger?.id);
        }
        if (described) {
          const describedBy = panel?.getAttribute("aria-describedby") ?? "";
          expect(document.getElementById(describedBy)?.textContent).toBe("Where it goes");
        }
      },
      { runs: 8, seed: 0x02825a },
    );
  });

  it("437cf0bd: a dialog's description given as a list of children renders every item and is the one it is described by", async () => {
    const cases: string[][] = [];
    forall(
      gen.array(gen.pick(["First line", "Second line", "Third line"] as const), 1, 4),
      (words) => {
        cases.push([...words]);
      },
      { runs: 8, seed: 0x437cf0 },
    );
    for (const words of cases) {
      mount(
        createElement(DialogSurface, { defaultOpen: true, label: "Tree", description: words } as never, "Body"),
      );
      await flushTimers();
      const panel = document.body.querySelector<HTMLElement>('[role="dialog"]');
      expect(panel).not.toBeNull();
      for (const word of words) {
        expect(panel?.textContent).toContain(word);
      }
      const describedBy = panel?.getAttribute("aria-describedby") ?? "";
      const description = document.getElementById(describedBy)?.textContent ?? "";
      for (const word of words) {
        expect(description).toContain(word);
      }
    }
  });

  it("4a1ac93b: vendor-prefixed style names are spelled the way React expects, and autocorrect maps to autoCorrect", () => {
    forall(
      gen.record({
        vendor: gen.pick(["webkit", "moz", "ms", "o"] as const),
        prop: gen.pick(["line-clamp", "transform", "user-select", "box-shadow"] as const),
      }),
      ({ vendor, prop }) => {
        const camel = prop.replace(/-([a-z])/g, (_m, letter: string) => letter.toUpperCase());
        const expected =
          vendor === "ms" ? `ms${camel[0]!.toUpperCase()}${camel.slice(1)}` : `${vendor[0]!.toUpperCase()}${vendor.slice(1)}${camel[0]!.toUpperCase()}${camel.slice(1)}`;
        const out = reactAttributes("div", { style: `-${vendor}-${prop}: 1px` });
        const style = out["style"] as Record<string, string>;
        expect(Object.keys(style)).toEqual([expected]);
        expect(style[expected]).toBe("1px");
        const input = reactAttributes("input", { autocorrect: "off" });
        expect(input["autoCorrect"]).toBe("off");
      },
      { runs: 40, seed: 0x4a1ac9 },
    );
  });

  it("da2f7751: createConfirm resolves true only when its confirm action closes the dialog, and false when it is cancelled", async () => {
    const choices: Array<"confirm" | "cancel"> = [];
    forall(
      gen.pick(["confirm", "cancel"] as const),
      (choice) => {
        choices.push(choice);
      },
      { runs: 6, seed: 0xda2f77 },
    );
    for (const choice of choices) {
      const overlays = createOverlays();
      const confirm = createConfirm(overlays);
      mount(createElement(OverlayHost, { overlays }));
      let answer: Promise<boolean> | undefined;
      act(() => {
        answer = confirm({ title: "Delete?", confirmLabel: "Delete", cancelLabel: "Keep" });
      });
      const label = choice === "confirm" ? "Delete" : "Keep";
      const button = [...document.querySelectorAll("button")].find((b) => b.textContent === label);
      expect(button).toBeDefined();
      act(() => {
        button?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      });
      await expect(answer).resolves.toBe(choice === "confirm");
    }
  });

  it("e2e20e45: an autocapitalize attribute is handed to React as autoCapitalize", () => {
    const out = reactAttributes("input", { autocapitalize: "words" });
    expect(out["autoCapitalize"]).toBe("words");
    expect(out).not.toHaveProperty("autocapitalize");
  });

  it("871f6fac: a ref handed to PopoverTrigger receives the trigger's element", () => {
    const ctrl = createPopoverController();
    const ref = createRef<HTMLElement>();
    mount(
      createElement(
        Popover,
        { controller: ctrl },
        createElement(PopoverTrigger, { ref } as never, "Open"),
        createElement(PopoverContent, { label: "Info" }, "Body"),
      ),
    );
    expect(ref.current).toBe(document.querySelector("button"));
  });

  it("835b5888: a PopoverTrigger with a shortcut advertises it as aria-keyshortcuts", () => {
    const ctrl = createPopoverController();
    const host = mount(
      createElement(
        Popover,
        { controller: ctrl },
        createElement(PopoverTrigger, { shortcut: "mod+k" } as never, "Open"),
        createElement(PopoverContent, { label: "Info" }, "Body"),
      ),
    );
    expect(host.querySelector("button")?.getAttribute("aria-keyshortcuts")).toBeTruthy();
  });

  it("24f8a750: a MenuTrigger with a shortcut advertises it as aria-keyshortcuts", () => {
    const host = mount(
      createElement(
        Menu,
        null,
        createElement(MenuTrigger, { shortcut: "mod+u" } as never, "Menu"),
        createElement(MenuContent, null, createElement(MenuItem, { value: "one" }, "One")),
      ),
    );
    expect(host.querySelector("button")?.getAttribute("aria-keyshortcuts")).toBeTruthy();
  });

  it("bbe68405: an immediate async-options load runs once when the tree mounts under StrictMode", async () => {
    const load = vi.fn(async () => ["a"]);
    function Probe() {
      useAsyncOptions(load, { immediate: true });
      return null;
    }
    mount(createElement(StrictMode, null, createElement(Probe)));
    await flushTimers();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("ef1a4866: arrow keys reach a disabled tab, which keeps aria-disabled and no native disabled attribute", () => {
    forall(
      gen.pick(["two", "three"] as const),
      (target) => {
        const host = mount(
          createElement(Tabs, {
            id: "pbt",
            items: [
              { value: "one", label: "One", content: ["First"] },
              { value: "two", label: "Two", disabled: target === "two", content: ["Second"] },
              { value: "three", label: "Three", disabled: target === "three", content: ["Third"] },
            ],
          } as never),
        );
        const tabNamed = (value: string) =>
          [...host.querySelectorAll<HTMLButtonElement>('[data-part="tab"]')].find((el) => el.id.endsWith("-tab-" + value));
        const first = tabNamed("one");
        expect(first).not.toBeNull();
        first?.focus();
        const steps = target === "two" ? 1 : 2;
        for (let i = 0; i < steps; i++) {
          act(() => {
            document.activeElement?.dispatchEvent(
              new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
            );
          });
        }
        const disabledTab = tabNamed(target);
        expect(disabledTab).not.toBeNull();
        expect(disabledTab?.getAttribute("aria-disabled")).toBe("true");
        expect(disabledTab?.hasAttribute("disabled")).toBe(false);
        expect(document.activeElement).toBe(disabledTab);
      },
      { runs: 4, seed: 0xef1a48 },
    );
  });
});
