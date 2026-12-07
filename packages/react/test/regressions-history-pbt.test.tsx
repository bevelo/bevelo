import { act, createContext, createElement, memo, useContext, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { definePrimitive } from "@bevelo/core";
import { forall, gen } from "../../../scripts/lib/verify-kit";
import { Accordion, createAccordionController } from "../src/accordion";
import { AlertDialog, AlertDialogContent, AlertDialogTitle } from "../src/alert-dialog";
import { Autocomplete } from "../src/autocomplete";
import { useAsyncOptions } from "../src/async-options";
import { createController, useControllerAttach } from "../src/controller";
import { Field, FieldLabel } from "../src/field";
import { usePrimitive } from "../src/headless";
import { Input } from "../src/input";
import { Textarea } from "../src/textarea";
import { createTriggerSession } from "../src/trigger-menu-session";
import { Meter } from "../src/meter";
import { OTPInput, OTPInputGroup, OTPInputSeparator, OTPInputSlot } from "../src/otp-input";
import { PasswordInput } from "../src/password-input";
import { Progress } from "../src/progress";
import { Radio, createRadioGroupController } from "../src/radio";
import {
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
} from "../src/tabs";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselViewport,
} from "../src/carousel";
import { TokenInput, TokenInputEditor, createTokenInputController } from "../src/token-input";
import { SegmentedControl, SegmentedControlItem } from "../src/segmented-control";
import { Tree, TreeItem, TreeItemLabel } from "../src/tree";
import { Resizable, ResizablePanel } from "../src/resizable";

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

/** Wraps its children in plain elements, one per level of depth. */
function Wrap(props: { readonly children?: ReactNode }): ReactElement {
  return createElement("div", null, props.children);
}

/** Nests a tab inside `depth` host components that do not pass it their children. */
function HostTab(props: { readonly value: string; readonly depth: number }): ReactElement {
  if (props.depth === 0) {
    return createElement(TabsTab, { value: props.value }, props.value);
  }
  return createElement(Wrap, null, createElement(HostTab, { value: props.value, depth: props.depth - 1 }));
}

/** Nests a slide inside `depth` host components that do not pass it their children. */
function HostSlide(props: { readonly label: string; readonly depth: number }): ReactElement {
  if (props.depth === 0) {
    return createElement(CarouselItem, null, props.label);
  }
  return createElement(Wrap, null, createElement(HostSlide, { label: props.label, depth: props.depth - 1 }));
}

/** Nests a tree row inside `depth` host components that do not pass it their children. */
function HostRow(props: { readonly value: string; readonly depth: number }): ReactElement {
  if (props.depth === 0) {
    return createElement(
      TreeItem,
      { value: props.value },
      createElement(TreeItemLabel, null, props.value),
    );
  }
  return createElement(Wrap, null, createElement(HostRow, { value: props.value, depth: props.depth - 1 }));
}

/** Nests a segment inside `depth` host components that do not pass it their children. */
function HostSegment(props: { readonly value: string; readonly depth: number }): ReactElement {
  if (props.depth === 0) {
    return createElement(SegmentedControlItem, { value: props.value }, props.value);
  }
  return createElement(Wrap, null, createElement(HostSegment, { value: props.value, depth: props.depth - 1 }));
}

/** Nests a resizable panel inside `depth` host components that do not pass it their children. */
function HostPanel(props: { readonly id: string; readonly depth: number }): ReactElement {
  if (props.depth === 0) {
    return createElement(ResizablePanel, { id: props.id, defaultSize: "20%" }, props.id);
  }
  return createElement(Wrap, null, createElement(HostPanel, { id: props.id, depth: props.depth - 1 }));
}

const ALPHABET_LABELS = ["Alpha", "Beta", "Gamma", "Delta", "Epsilon", "Zeta"] as const;

describe("historical fix regressions (property-based)", { timeout: 60_000 }, () => {
  it("a3b1733b: after any sequence of open, close, openAll and closeAll, exactly the requested accordion items are expanded", () => {
    const items = [
      { value: "one", label: "One", content: ["Body one"] },
      { value: "two", label: "Two", content: ["Body two"] },
      { value: "three", label: "Three", content: ["Body three"] },
    ];
    const values = items.map((item) => item.value);
    forall(
      gen.array(
        gen.record({
          op: gen.pick(["open", "close", "openAll", "closeAll"] as const),
          value: gen.pick(values),
        }),
        1,
        12,
      ),
      (ops) => {
        const controller = createAccordionController();
        const host = mount(
          createElement(Accordion, { type: "multiple", items, controller }),
        );
        const expected = new Set<string>();
        for (const { op, value } of ops) {
          act(() => {
            if (op === "open") controller.open(value);
            else if (op === "close") controller.close(value);
            else if (op === "openAll") controller.openAll();
            else controller.closeAll();
          });
          if (op === "open") expected.add(value);
          else if (op === "close") expected.delete(value);
          else if (op === "openAll") for (const v of values) expected.add(v);
          else expected.clear();
        }
        const expanded = [...host.querySelectorAll<HTMLElement>("button[aria-expanded]")]
          .filter((element) => element.getAttribute("aria-expanded") === "true")
          .map((element) => element.dataset["value"]);
        expect(expanded).toEqual(values.filter((v) => expected.has(v)));
      },
      { runs: 40, seed: 0xa3b173 },
    );
  });

  it("2d14e6f0: each loadMore after a query requests the page after the last one that landed", async () => {
    type Loaded = {
      readonly items: readonly string[];
      loadMore: () => void;
      setQuery: (query: string) => void;
    };
    function Probe(props: {
      readonly load: (query: string, context: { page: number }) => Promise<{ items: string[] }>;
      readonly out: { current?: Loaded };
    }): ReactNode {
      const result = useAsyncOptions(props.load, { debounce: 0 });
      props.out.current = result as unknown as Loaded;
      return null;
    }
    const flush = () => act(async () => {});
    // The promise-based loader cannot run inside the synchronous runner, so the
    // page counts that matter (1 to 5 further loads) are walked explicitly.
    for (const extra of [1, 2, 3, 4, 5]) {
      const requested: number[] = [];
      const load = vi.fn(async (query: string, context: { page: number }) => {
        requested.push(context.page);
        return { items: [`${query}${context.page}`] };
      });
      const out: { current?: Loaded } = {};
      mount(createElement(Probe, { load, out }));
      act(() => out.current?.setQuery("q"));
      await flush();
      for (let i = 0; i < extra; i += 1) {
        act(() => {
      out.current?.loadMore();
    });
        await flush();
      }
      expect(out.current?.items).toEqual(
        Array.from({ length: extra + 1 }, (_unused, page) => `q${page}`),
      );
      expect(requested).toEqual(Array.from({ length: extra + 1 }, (_unused, page) => page));
    }
  });

  it("5183fae1: a radio controller's setValue with null or an empty string clears the choice, and any other value selects it", () => {
    const items = [
      { value: "sm", label: "Small" },
      { value: "md", label: "Medium" },
      { value: "lg", label: "Large" },
    ];
    forall(
      gen.array(gen.pick<string | null>([null, "", "sm", "md", "lg"]), 1, 10),
      (steps) => {
        const controller = createRadioGroupController();
        mount(createElement(Radio, { label: "Size", items, controller }));
        let model = "";
        for (const step of steps) {
          act(() => controller.setValue(step));
          model = step === null || step === "" ? "" : step;
          expect(controller.value()).toBe(model);
        }
      },
      { runs: 40, seed: 0x518 },
    );
  });

  it("9e06f0bc: any sequence of token-list controller edits leaves the host's list equal to a model of those edits, and undo restores the list before the last edit", () => {
    type Token = { readonly id: string; readonly type: string; readonly value: string; readonly label: string };
    type Listed = { readonly id: string; readonly label: string };
    const op = gen.record({
      kind: gen.pick(["insert", "insertStart", "remove", "update", "undo", "clear"] as const),
      slot: gen.int(0, 9),
    });
    forall(
      gen.array(op, 1, 14),
      (ops) => {
        const controller = createTokenInputController();
        let model: Listed[] = [];
        const history: Listed[][] = [];
        let counter = 0;
        function Host(): ReactNode {
          const [tokens, setTokens] = useState<readonly Listed[]>([]);
          return createElement(TokenInput, {
            label: "Tags",
            controller,
            tokens,
            onChange: (next: readonly Listed[]) => {
              setTokens(next);
            },
          });
        }
        mount(createElement(Host));
        for (const { kind, slot } of ops) {
          counter += 1;
          const id = `t${counter}`;
          const label = `${ALPHABET_LABELS[counter % ALPHABET_LABELS.length]}${counter}`;
          if (kind === "insert" || kind === "insertStart") {
            const token: Token = { id, type: "token", value: id, label };
            act(() => {
              if (kind === "insert") controller.insert(token);
              else controller.insert(token, { at: "start" });
            });
            history.push(model);
            const index = kind === "insert" ? model.length : 0;
            model = [...model.slice(0, index), { id, label }, ...model.slice(index)];
          } else if (kind === "remove") {
            if (model.length === 0) continue;
            const target = model[slot % model.length]!.id;
            act(() => controller.removeToken(target));
            history.push(model);
            model = model.filter((token) => token.id !== target);
          } else if (kind === "update") {
            if (model.length === 0) continue;
            const target = model[slot % model.length]!.id;
            act(() => controller.updateToken(target, { label: `U${counter}` }));
            history.push(model);
            model = model.map((token) => (token.id === target ? { id: target, label: `U${counter}` } : token));
          } else if (kind === "undo") {
            act(() => controller.undo());
            const previous = history.pop();
            if (previous !== undefined) model = previous;
          } else {
            act(() => controller.clear());
            history.push(model);
            model = [];
          }
          expect(controller.tokens().map((token) => ({ id: token.id, label: token.label }))).toEqual(model);
        }
      },
      { runs: 30, seed: 0x9e06f },
    );
  });

  it("946f4ada: every reveal change reaches onVisibleChange on the primitive path, once per press, in order", () => {
    forall(
      gen.int(1, 6),
      (presses) => {
        const onVisibleChange = vi.fn();
        const host = mount(createElement(PasswordInput, { onVisibleChange }));
        const toggle = host.querySelector<HTMLButtonElement>("[data-action=toggle-reveal]")!;
        for (let i = 0; i < presses; i += 1) {
          act(() => toggle.click());
        }
        const reported = onVisibleChange.mock.calls.map((call) => call[0]);
        expect(reported).toEqual(Array.from({ length: presses }, (_unused, index) => index % 2 === 0));
      },
      { runs: 30, seed: 0x946 },
    );
  });

  it("e509cc09: a focus or click opens the autocomplete list exactly when openOnFocus is set", () => {
    const suggestions = ["Apple", "Apricot", "Banana"];
    forall(
      gen.record({
        openOnFocus: gen.bool(),
        gesture: gen.pick(["focus", "click"] as const),
      }),
      ({ openOnFocus, gesture }) => {
        const host = mount(
          createElement(Autocomplete, { label: "Fruit", options: suggestions, openOnFocus }),
        );
        const input = host.querySelector<HTMLInputElement>("input")!;
        act(() => {
          if (gesture === "focus") input.focus();
          else input.click();
        });
        expect(input.getAttribute("aria-expanded")).toBe(openOnFocus ? "true" : "false");
      },
      { runs: 30, seed: 0xe509 },
    );
  });

  it("9d74f126: every tab and its panel render in order, whatever the depth of host components that render the tab", () => {
    forall(
      gen.record({
        count: gen.int(1, 5),
        depth: gen.int(0, 3),
      }),
      ({ count, depth }) => {
        const values = ALPHABET_LABELS.slice(0, count).map((label) => label.toLowerCase());
        const host = mount(
          createElement(
            Tabs,
            { label: "Sections", defaultValue: values[0]! },
            createElement(
              TabsList,
              null,
              ...values.map((value) => createElement(HostTab, { key: value, value, depth })),
            ),
            ...values.map((value) => createElement(TabsPanel, { key: value, value }, value)),
          ),
        );
        const tabs = [...host.querySelectorAll<HTMLElement>('[role="tab"]')];
        expect(tabs.map((tab) => tab.textContent)).toEqual(values);
        expect(host.querySelectorAll('[role="tabpanel"]')).toHaveLength(count);
      },
      { runs: 30, seed: 0x9d74 },
    );
  });

  it("ba41bfba: every slide renders in order, whatever the depth of host components that render it", () => {
    forall(
      gen.record({
        count: gen.int(1, 5),
        depth: gen.int(0, 3),
      }),
      ({ count, depth }) => {
        const labels = ALPHABET_LABELS.slice(0, count).map((label) => `slide ${label}`);
        const host = mount(
          createElement(
            Carousel,
            { label: "Gallery" },
            createElement(
              CarouselViewport,
              null,
              createElement(
                CarouselContent,
                null,
                ...labels.map((label) => createElement(HostSlide, { key: label, label, depth })),
              ),
            ),
          ),
        );
        const slides = [...host.querySelectorAll<HTMLElement>('[data-part="slide"]')];
        expect(slides.map((slide) => slide.textContent)).toEqual(labels);
      },
      { runs: 30, seed: 0xba41 },
    );
  });

  it("40ef8445: a control inside a Field is named by the field's label unless it has a name of its own or is an unnamed input type", () => {
    forall(
      gen.pick(["text", "email", "search", "checkbox", "hidden"] as const),
      (type) => {
        const host = mount(
          createElement(
            Field,
            { id: "fld" },
            createElement(FieldLabel, null, "Name"),
            createElement(Input, { type } as never),
          ),
        );
        const control = host.querySelector<HTMLInputElement>("input")!;
        const named = type !== "checkbox" && type !== "hidden";
        if (named) {
          expect(control.getAttribute("aria-labelledby")).toBe("fld-label");
        } else {
          expect(control.hasAttribute("aria-labelledby")).toBe(false);
        }
      },
      { runs: 10, seed: 0x40ef },
    );
  });
  it("3ba68816: every tree row renders in order, whatever the depth of host components that render it", () => {
    forall(
      gen.record({
        count: gen.int(1, 5),
        depth: gen.int(0, 3),
      }),
      ({ count, depth }) => {
        const values = ALPHABET_LABELS.slice(0, count).map((label) => label.toLowerCase());
        const host = mount(
          createElement(
            Tree,
            { label: "Files" },
            ...values.map((value) => createElement(HostRow, { key: value, value, depth })),
          ),
        );
        const rows = [...host.querySelectorAll<HTMLElement>('[role="treeitem"]')];
        expect(rows).toHaveLength(count);
        rows.forEach((row, index) => {
          expect(row.textContent).toContain(values[index]!);
        });
      },
      { runs: 30, seed: 0x3ba68 },
    );
  });

  it("1d379844: every segmented control item renders in order, whatever the depth of host components that render it", () => {
    forall(
      gen.record({
        count: gen.int(1, 5),
        depth: gen.int(0, 3),
      }),
      ({ count, depth }) => {
        const values = ALPHABET_LABELS.slice(0, count).map((label) => label.toLowerCase());
        const host = mount(
          createElement(
            SegmentedControl,
            { label: "View", defaultValue: values[0]! },
            ...values.map((value) => createElement(HostSegment, { key: value, value, depth })),
          ),
        );
        const items = [...host.querySelectorAll<HTMLElement>('[data-part="control-item"]')];
        expect(items.map((item) => item.textContent)).toEqual(values);
      },
      { runs: 30, seed: 0x1d379 },
    );
  });
  it("f046a222: every resizable panel renders, whatever the depth of host components that render it", () => {
    forall(
      gen.record({
        count: gen.int(1, 4),
        depth: gen.int(0, 3),
      }),
      ({ count, depth }) => {
        const ids = ALPHABET_LABELS.slice(0, count).map((label) => label.toLowerCase());
        const host = mount(
          createElement(
            Resizable,
            { label: "Layout" },
            ...ids.map((id) => createElement(HostPanel, { key: id, id, depth })),
          ),
        );
        expect(host.querySelectorAll('[data-slot="resizable-panel"]')).toHaveLength(count);
      },
      { runs: 30, seed: 0xf046a },
    );
  });

  it("4ed8ae60: composed AlertDialogContent always renders role alertdialog across arbitrary titles", () => {
    forall(
      gen.string("ABCDEFabcdef ", 1, 16),
      (rawTitle) => {
        const title = rawTitle.trim() || "Confirm";
        mount(
          createElement(
            AlertDialog,
            { open: true },
            createElement(
              AlertDialogContent,
              null,
              createElement(AlertDialogTitle, null, title),
            ),
          ),
        );
        const panel = document.body.querySelector('[role="alertdialog"]');
        expect(panel).not.toBeNull();
      },
      { runs: 25, seed: 0x4ed8a },
    );
  });

  it("4efc60ac: OTPInputGroup and OTPInputSeparator always carry their data-slot attributes", () => {
    forall(
      gen.int(2, 6),
      (length) => {
        const half = Math.floor(length / 2);
        const host = mount(
          createElement(
            OTPInput,
            { length, label: "Code" },
            createElement(
              OTPInputGroup,
              null,
              ...Array.from({ length: half }, (_, i) => createElement(OTPInputSlot, { key: i, index: i })),
            ),
            createElement(OTPInputSeparator, null),
            createElement(
              OTPInputGroup,
              null,
              ...Array.from({ length: length - half }, (_, i) =>
                createElement(OTPInputSlot, { key: half + i, index: half + i }),
              ),
            ),
          ),
        );
        expect(host.querySelectorAll('[data-slot="otp-input-group"]')).toHaveLength(2);
        expect(host.querySelectorAll('[data-slot="otp-input-separator"]')).toHaveLength(1);
      },
      { runs: 25, seed: 0x4efc6 },
    );
  });

  it("b7f82d6c: TokenInput group role never carries aria-readonly regardless of readOnly", () => {
    forall(
      gen.bool(),
      (readOnly) => {
        const host = mount(
          createElement(TokenInput, {
            label: "Tags",
            tokens: [{ id: "alpha", label: "alpha" }],
            readOnly,
          }),
        );
        const group = host.querySelector('[role="group"]');
        expect(group?.hasAttribute("aria-readonly") ?? false).toBe(false);
      },
      { runs: 20, seed: 0xb7f82 },
    );
  });

  it("09fd72a1: Meter and Progress labels name their root ARIA element across arbitrary labels and values", () => {
    forall(
      gen.record({
        label: gen.string("ABCDEFabcdef ", 1, 14),
        value: gen.int(0, 100),
      }),
      ({ label: raw, value }) => {
        const label = raw.trim() || "Status";
        const meterHost = mount(createElement(Meter, { label, value, min: 0, max: 100 }));
        const meter = meterHost.querySelector('[role="meter"]');
        expect(meter).not.toBeNull();
        expect(meter?.getAttribute("aria-label") ?? meter?.getAttribute("aria-labelledby")).toBeTruthy();

        const progressHost = mount(createElement(Progress, { label, value, max: 100 }));
        const progress = progressHost.querySelector('[role="progressbar"]');
        expect(progress).not.toBeNull();
        expect(progress?.getAttribute("aria-label") ?? progress?.getAttribute("aria-labelledby")).toBeTruthy();
      },
      { runs: 25, seed: 0x09fd7 },
    );
  });

  it("e8c937e4: createController reads non-function getter properties as live values instead of wrapping them in functions", () => {
    forall(
      gen.array(gen.int(-50, 50), 1, 8),
      (values) => {
        const controller = createController<{ readonly current: number; set(v: number): void }>();
        let live = values[0]!;
        function Host() {
          useControllerAttach(controller, {
            get current() {
              return live;
            },
            set(v: number) {
              live = v;
            },
          });
          return null;
        }
        mount(createElement(Host));
        for (const next of values) {
          controller.set(next);
          expect(typeof controller.current).toBe("number");
          expect(controller.current).toBe(next);
        }
      },
      { runs: 30, seed: 0xe8c93 },
    );
  });

  it("220772a9, b58bda0d, 6c73b86e: omitted array options stay stable across re-renders without resetting component state", () => {
    forall(
      gen.int(1, 5),
      (ticks) => {
        let bump!: () => void;
        function Wrapper() {
          const [n, setN] = useState(0);
          bump = () => setN((v) => v + 1);
          return createElement(
            "div",
            { "data-tick": String(n) },
            createElement(Autocomplete, { label: "Search", defaultValue: "keep" }),
          );
        }
        const host = mount(createElement(Wrapper));
        const input = host.querySelector<HTMLInputElement>("input")!;
        expect(input.value).toBe("keep");
        for (let i = 0; i < ticks; i += 1) {
          act(() => bump());
          expect(input.value).toBe("keep");
        }
      },
      { runs: 20, seed: 0x22077 },
    );
  });

  it("1a575954: Input and Textarea keep text typed after a form reset and keep their value on cancelled resets", () => {
    const genVal = gen.string("abcdef012 ", 1, 10);
    vi.useFakeTimers();
    try {
      forall(
        gen.record({
          kind: gen.pick(["input", "textarea"] as const),
          initial: genVal,
          typed: genVal,
          cancelReset: gen.bool(),
        }),
        ({ kind, initial, typed, cancelReset }) => {
          const tag = kind === "input" ? "input" : "textarea";
          const fieldEl =
            kind === "input"
              ? createElement(Input, { label: "Field", defaultValue: "init" })
              : createElement(Textarea, { label: "Field", defaultValue: "init" });
          const host = mount(createElement("form", null, fieldEl));
          const form = host.querySelector("form")!;
          const control = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(tag)!;
          const proto = kind === "input" ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
          const write = (val: string) => {
            act(() => {
              Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(control, val);
              control.dispatchEvent(new Event("input", { bubbles: true }));
            });
          };
          write(initial);
          if (cancelReset) {
            form.addEventListener("reset", (e) => e.preventDefault());
            act(() => form.reset());
            act(() => {
              vi.advanceTimersByTime(10);
            });
            expect(control.value).toBe(initial);
          } else {
            act(() => form.reset());
            write(typed);
            act(() => {
              vi.advanceTimersByTime(10);
            });
            expect(control.value).toBe(typed);
          }
        },
        { runs: 16, seed: 0x1a575 },
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("1bc194a0: usePrimitive rotates handle identity iff state version changes so context readers always update", () => {
    const probe = definePrimitive<{ v?: number }, { count: number }, { inc(): void }>({
      name: "pbt-handle-version",
      defaults: { v: 0 },
      state: () => ({ count: 0 }),
      api: ({ get, set }) => ({ inc: () => set({ count: get().count + 1 }) }),
      slots: () => ({ root: { tag: "div" } }),
    });
    const Ctx = createContext<number>(0);
    forall(
      gen.array(gen.pick(["parentRender", "inc"] as const), 1, 10),
      (steps) => {
        let rerender!: () => void;
        let inc!: () => void;
        let handleRef: unknown;
        let seenHandles = 0;
        const seenSet = new Set<unknown>();
        const Reader = memo(function Reader() {
          return createElement("span", { "data-val": String(useContext(Ctx)) });
        });
        function Host() {
          const [, setTick] = useState(0);
          rerender = () => setTick((n) => n + 1);
          const handle = usePrimitive(probe);
          inc = handle.api.inc;
          handleRef = handle;
          if (!seenSet.has(handle)) {
            seenSet.add(handle);
            seenHandles += 1;
          }
          return createElement(Ctx.Provider, { value: Number(handle.state["count"]) }, createElement(Reader));
        }
        const host = mount(createElement(Host));
        let expectedDistinct = 1;
        let expectedCount = 0;
        for (const step of steps) {
          const prevHandle = handleRef;
          if (step === "parentRender") {
            act(() => rerender());
            expect(handleRef).toBe(prevHandle);
          } else {
            act(() => inc());
            expectedCount += 1;
            expectedDistinct += 1;
            expect(handleRef).not.toBe(prevHandle);
          }
          expect(seenHandles).toBe(expectedDistinct);
          expect(host.querySelector("span")?.getAttribute("data-val")).toBe(String(expectedCount));
        }
      },
      { runs: 20, seed: 0x1bc19 },
    );
  });

  it("b8d7d6f3: trigger menu skips its default insertion whenever onSelect invokes details.insert", () => {
    forall(
      gen.record({
        prefix: gen.pick(["", "hello ", "note: "]),
        customText: gen.string("abcXYZ ", 1, 10),
      }),
      ({ prefix, customText }) => {
        let text = `${prefix}@ad`;
        const editor = {
          element: undefined,
          textBefore: (len: number) => ({
            text: text.slice(-len),
            offset: Math.max(0, text.length - len),
          }),
          caret: () => text.length,
          rectAt: () => null,
          replace: (range: { start: number; end: number }, next: string) => {
            text = text.slice(0, range.start) + next + text.slice(range.end);
          },
          subscribe: () => () => {},
          composing: () => false,
          submit: () => {},
          focus: () => {},
        };
        const sink = vi.fn();
        const session = createTriggerSession({
          triggers: () => [{ char: "@", items: [{ value: "ada", label: "Ada" }] }],
          editor: () => editor,
          onState: () => {},
          tokenSink: () => sink,
          onSelect: (_val, details) => details.insert(customText),
        });
        session.attach();
        session.reopen();
        session.choose("ada");
        session.dispose();
        expect(text).toBe(`${prefix}${customText}`);
        expect(sink).not.toHaveBeenCalled();
      },
      { runs: 40, seed: 0xb8d7d },
    );
  });

  it("6d7341e9: TokenInputEditor inside Field receives aria-labelledby and lets host onKeyDown preventDefault veto keys", () => {
    forall(
      gen.record({
        label: gen.pick(["Reviewers", "Assignees", "Tags"]),
        key: gen.pick(["Enter", "ArrowDown", "Backspace"]),
      }),
      ({ label, key }) => {
        const vetoed = vi.fn((event: React.KeyboardEvent<HTMLDivElement>) => event.preventDefault());
        const host = mount(
          createElement(
            Field,
            null,
            createElement(FieldLabel, null, label),
            createElement(
              TokenInput,
              null,
              createElement(TokenInputEditor, { onKeyDown: vetoed }),
            ),
          ),
        );
        const editor = host.querySelector<HTMLElement>('[data-part="input-editor"]')!;
        const labelEl = host.querySelector("label")!;
        expect(editor.getAttribute("aria-labelledby")).toBe(labelEl.id);
        const ev = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
        act(() => {
          editor.dispatchEvent(ev);
        });
        expect(vetoed).toHaveBeenCalledTimes(1);
        expect(ev.defaultPrevented).toBe(true);
      },
      { runs: 15, seed: 0x6d734 },
    );
  });
});
