import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { forall, gen } from "../../../scripts/lib/verify-kit";
import * as core from "../src/index";
import * as listsModule from "../src/foundation/lists/index";
import * as popupsModule from "../src/foundation/popups/index";
import { createRovingFocusRegistry } from "../src/bindings/roving-focus";
import { createTokenSegments } from "../src/bindings/token-segments";
import type { TokenSegmentsProps } from "../src/bindings/token-segments";
import { moveFocus } from "../src/primitives/calendar-logic";
import { drawerPrimitive } from "../src/primitives/drawer";
import { alertDialogPrimitive } from "../src/primitives/dialog";
import { listboxPrimitive } from "../src/primitives/listbox";
import { nativeSelectPrimitive } from "../src/primitives/native-select";
import { navigationMenuPrimitive } from "../src/primitives/navigation-menu";
import { ratingPrimitive } from "../src/primitives/rating";
import { selectPrimitive } from "../src/primitives/select";
import { sliderPrimitive } from "../src/primitives/slider";
import { tabsPrimitive } from "../src/primitives/tabs";
import { createToaster } from "../src/primitives/toast-logic";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("historical fix regressions (property-based)", () => {
  it("7da06026: native-select setValue picks the option named by value or label, or throws and keeps the choice", () => {
    const options = [
      { value: "private", label: "Private" },
      { value: "workspace", label: "Workspace" },
      { value: "public", label: "Public link" },
    ];
    const requests = gen.oneOf(
      gen.pick(["private", "Private", "workspace", "Workspace", "public", "Public link", "Everyone", ""]),
      gen.string("abcPQ ", 0, 8),
    );
    forall(
      gen.array(requests, 1, 8),
      (sequence) => {
        const select = nativeSelectPrimitive({ options, defaultValue: "workspace" });
        let expected = "workspace";
        for (const requested of sequence) {
          const match =
            options.find((option) => option.value === requested) ??
            options.find((option) => option.label === requested);
          if (match === undefined) {
            expect(() => select.api.setValue(requested)).toThrow(/not an option/);
          } else {
            select.api.setValue(requested);
            expected = match.value;
          }
          expect(select.api.value()).toBe(expected);
        }
        select.dispose();
      },
      { runs: 100 },
    );
  });

  it("a3bb9fbe: each star's fill is the part of the value it covers, and data-filled and data-partial agree with it", () => {
    forall(
      gen.map(gen.int(0, 10), (half) => half / 2),
      (value) => {
        const rating = ratingPrimitive({ value, allowHalf: true });
        for (let index = 0; index < 5; index += 1) {
          const attrs = rating.part("star", index)?.attrs ?? {};
          const fill = Math.min(1, Math.max(0, value - index));
          expect(attrs["style"]).toBe(`--rating-fill: ${String(fill)};`);
          expect(attrs["data-filled"] === "").toBe(fill === 1);
          expect(attrs["data-partial"] === "").toBe(fill > 0 && fill < 1);
        }
        rating.dispose();
      },
      { runs: 100 },
    );
  });

  it("bef2a99a: a toaster update moves the message to the newest place, and the list always matches the live messages", () => {
    const operation = gen.record({ kind: gen.int(0, 2), target: gen.int(0, 50) });
    forall(
      gen.array(operation, 1, 12),
      (operations) => {
        const toaster = createToaster({ max: 100 });
        let alive: string[] = [];
        let counter = 0;
        for (const { kind, target } of operations) {
          if (kind === 0 || alive.length === 0) {
            counter += 1;
            alive = [...alive, toaster(`message ${counter}`)];
          } else if (kind === 1) {
            const id = alive[target % alive.length]!;
            expect(toaster.update(id, { title: `updated ${counter}` })).toBe(true);
            counter += 1;
            alive = [...alive.filter((entry) => entry !== id), id];
            expect(toaster.items().at(-1)).toMatchObject({ id, title: `updated ${counter - 1}` });
          } else {
            const id = alive[target % alive.length]!;
            toaster.dismiss(id);
            alive = alive.filter((entry) => entry !== id);
          }
          expect(toaster.items().map((item) => item.id)).toEqual(alive);
        }
      },
      { runs: 100 },
    );
  });

  it("8718078d: a controlled navigation menu reads an empty or absent openId as closed, whatever came before", () => {
    const items = [
      { id: "docs", label: "Docs", content: [{ tag: "p", children: ["Guides"] }] },
      { id: "pricing", label: "Pricing", content: [{ tag: "p", children: ["Plans"] }] },
    ];
    forall(
      gen.array(gen.pick<string | undefined>(["docs", "pricing", "", undefined]), 1, 8),
      (sequence) => {
        const instance = navigationMenuPrimitive({ items, openId: "docs" });
        for (const openId of sequence) {
          instance.update({ items, openId });
          const expected = openId === undefined || openId === "" ? undefined : openId;
          expect(instance.api.openId()).toBe(expected);
        }
        instance.dispose();
      },
      { runs: 100 },
    );
  });

  it("8619ac56: an alert dialog's onCancel fires only when the close it answers goes ahead", () => {
    const config = gen.record({
      start: gen.bool(),
      controlled: gen.bool(),
      veto: gen.bool(),
      dismissible: gen.bool(),
      route: gen.pick(["escape", "cancel", "confirm", "api-close"] as const),
    });
    forall(
      config,
      ({ start, controlled, veto, dismissible, route }) => {
        const onCancel = vi.fn();
        const onConfirm = vi.fn();
        const onOpenChange = vi.fn((_open: boolean, details: { cancel(): void }) => {
          if (veto) details.cancel();
        });
        const base = {
          dismissible,
          onCancel,
          onConfirm,
          onOpenChange,
          ...(controlled ? { open: start } : start ? { defaultOpen: true } : {}),
        };
        const instance = alertDialogPrimitive(base);
        const closeAhead = start && !veto;
        if (route === "escape") {
          const went = instance.api.dismiss("escape-key");
          expect(went).toBe(closeAhead && dismissible);
          expect(onCancel).toHaveBeenCalledTimes(closeAhead && dismissible ? 1 : 0);
        } else if (route === "cancel") {
          instance.part("cancel")?.on["click"]?.(new Event("click"));
          expect(onCancel).toHaveBeenCalledTimes(closeAhead ? 1 : 0);
        } else if (route === "confirm") {
          instance.part("confirm")?.on["click"]?.(new Event("click"));
          expect(onCancel).not.toHaveBeenCalled();
          expect(onConfirm).toHaveBeenCalledTimes(closeAhead ? 1 : 0);
        } else {
          const went = instance.api.close();
          expect(went).toBe(closeAhead);
          expect(onCancel).not.toHaveBeenCalled();
        }
        instance.dispose();
      },
      { runs: 100 },
    );
  });

  it("77bd04d5: a roving item's ref callback is replaced after its element unmounts, and focus follows only mounted items", () => {
    const operation = gen.record({ value: gen.pick(["a", "b"]), kind: gen.int(0, 2) });
    forall(
      gen.array(operation, 1, 16),
      (operations) => {
        const registry = createRovingFocusRegistry(0);
        const mounted = new Map<string, { node: HTMLElement; ref: (node: HTMLElement | null) => void }>();
        let request = 0;
        for (const { value, kind } of operations) {
          if (kind === 0) {
            if (mounted.has(value)) continue;
            const ref = registry.refFor(value);
            expect(registry.refFor(value)).toBe(ref);
            const node = document.createElement("button");
            document.body.append(node);
            ref(node);
            mounted.set(value, { node, ref });
          } else if (kind === 1) {
            const entry = mounted.get(value);
            if (entry === undefined) continue;
            entry.ref(null);
            entry.node.remove();
            mounted.delete(value);
            expect(registry.refFor(value)).not.toBe(entry.ref);
          } else {
            request += 1;
            registry.sync(request, value);
            const entry = mounted.get(value);
            if (entry !== undefined) expect(document.activeElement).toBe(entry.node);
          }
        }
      },
      { runs: 100 },
    );
  });

  it("247477e2: the year keys move the focused day by twelve months and back again", () => {
    const bounds = {
      first: { year: 1990, month: 1, day: 1 },
      last: { year: 2040, month: 12, day: 31 },
      weekStartsOn: 0 as never,
    };
    const day = gen.record({
      year: gen.int(2000, 2030),
      month: gen.int(1, 12),
      day: gen.int(1, 28),
    });
    forall(
      day,
      (date) => {
        const down = moveFocus(date, "YearDown", bounds);
        expect(down).toEqual({ year: date.year + 1, month: date.month, day: date.day });
        expect(moveFocus(down!, "YearUp", bounds)).toEqual(date);
        expect(moveFocus(date, "YearUp", bounds)).toEqual({ year: date.year - 1, month: date.month, day: date.day });
      },
      { runs: 100 },
    );
  });

  it("569a093e: a controlled token input keeps no undo history, so undo never reports a change", () => {
    forall(
      gen.array(gen.pick(["a", "b", "c"]), 1, 6),
      (texts) => {
        const onChange = vi.fn();
        const current: { -readonly [K in keyof TokenSegmentsProps]: TokenSegmentsProps[K] } = {
          onChange,
          value: ["kept"],
        };
        const editor = { value: "", selectionStart: 0 as number | null, selectionEnd: 0 as number | null };
        const store = createTokenSegments({ read: () => current, editor: () => editor });
        for (const text of texts) store.insert(text, { at: "end" });
        for (let step = 0; step < texts.length + 1; step += 1) store.undo();
        expect(store.value()).toEqual(["kept"]);
        expect(onChange.mock.calls.some(([, details]) => details?.reason === "undo")).toBe(false);
      },
      { runs: 100 },
    );
  });

  it("68b9988d: a select reports each change with its reason, and a canceled change keeps the value", () => {
    const options = [
      { value: "a", label: "A" },
      { value: "b", label: "B" },
      { value: "c", label: "C" },
    ];
    const step = gen.record({ value: gen.pick(["a", "b", "c"]), cancel: gen.bool() });
    forall(
      gen.array(step, 1, 8),
      (steps) => {
        const reports: { value: unknown; reason: unknown }[] = [];
        let cancelNext = false;
        const select = selectPrimitive({
          options,
          onChange: (value, details) => {
            reports.push({ value, reason: details.reason });
            if (cancelNext) details.cancel();
          },
        });
        let expected: string | undefined;
        for (const { value, cancel } of steps) {
          cancelNext = cancel;
          select.api.select(value);
          if (!cancel) expected = value;
          expect(select.api.value()).toBe(expected);
        }
        for (const report of reports) {
          expect(typeof report.reason).toBe("string");
          expect(report.reason).not.toBe("");
        }
        select.dispose();
      },
      { runs: 100 },
    );
  });

  it("5dcdcbc7: listbox arrow keys land on enabled options, and Home and End land on the first and last enabled option", () => {
    const options = [
      { value: "a", label: "A" },
      { value: "b", label: "B", disabled: true },
      { value: "c", label: "C" },
      { value: "d", label: "D" },
    ];
    const enabled = ["a", "c", "d"];
    forall(
      gen.array(gen.pick(["ArrowDown", "ArrowUp", "Home", "End"]), 1, 10),
      (keys) => {
        const instance = listboxPrimitive({ options });
        instance.api.focused("a");
        for (const key of keys) {
          instance.api.keyDown(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
          const active = instance.api.activeValue();
          expect(enabled).toContain(active);
          if (key === "Home") expect(active).toBe("a");
          if (key === "End") expect(active).toBe("d");
        }
        instance.dispose();
      },
      { runs: 100 },
    );
  });

  it("4442ddcf: the package root exports isLaidOutAsBlock at runtime", () => {
    expect(typeof core.isLaidOutAsBlock).toBe("function");
  });

  it("c399afab: every runtime export of the lists and popups modules is reachable from the package root", () => {
    for (const name of [...Object.keys(listsModule), ...Object.keys(popupsModule)]) {
      expect(core, name).toHaveProperty(name);
    }
  });

  it("90a5de28: a drawer reports a close requested from its trigger with the trigger-press reason", () => {
    const onOpenChange = vi.fn();
    const drawer = drawerPrimitive({ defaultOpen: true, onOpenChange });
    drawer.api.dismiss("trigger-press");
    expect(onOpenChange).toHaveBeenCalledWith(false, "trigger-press");
    drawer.dispose();
  });

  it("144109db: the slider track is a containing block, so the thumb's percentage offsets measure the track", () => {
    const slider = sliderPrimitive({ defaultValue: 25 });
    expect(slider.part("track")?.attrs["style"]).toBe("position: relative;");
    slider.dispose();
  });

  it("84e1022d: the tabs primitive anchors its agent registration on the tablist as well as the root", () => {
    const tabs = tabsPrimitive({});
    expect(tabs.agentConfig?.slot).toEqual(["root", "list"]);
    tabs.dispose();
  });

  it("123c2392: a drawer with no side is anchored to the bottom edge", () => {
    const drawer = drawerPrimitive({});
    expect(drawer.part("root")?.attrs["data-side"] ?? drawer.part("panel")?.attrs["data-side"]).toBe("bottom");
    drawer.dispose();
  });
});
