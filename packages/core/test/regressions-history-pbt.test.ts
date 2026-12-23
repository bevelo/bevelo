import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { forall, gen } from "../../../scripts/lib/verify-kit";
import * as core from "../src/index";
import * as listsModule from "../src/foundation/lists/index";
import * as popupsModule from "../src/foundation/popups/index";
import { createRovingFocusRegistry } from "../src/bindings/roving-focus";
import { createTokenSegments } from "../src/bindings/token-segments";
import type { TokenSegmentsProps } from "../src/bindings/token-segments";
import { moveFocus } from "../src/primitives/calendar-logic";
import { collapsiblePrimitive } from "../src/primitives/collapsible";
import { drawerPrimitive } from "../src/primitives/drawer";
import type { PrimitiveInstance, PrimitiveOptions } from "../src/primitive";
import { bindPart } from "../src/kernel/bind";
import { dialogPrimitive, alertDialogPrimitive } from "../src/primitives/dialog";
import { imageCropperPrimitive } from "../src/primitives/image-cropper";
import { menuPrimitive } from "../src/primitives/menu";
import { listboxPrimitive } from "../src/primitives/listbox";
import { mentionMenuPrimitive } from "../src/primitives/mention-menu";
import { nativeSelectPrimitive } from "../src/primitives/native-select";
import { navigationMenuPrimitive } from "../src/primitives/navigation-menu";
import { popoverPrimitive } from "../src/primitives/popover";
import { ratingPrimitive } from "../src/primitives/rating";
import { selectPrimitive } from "../src/primitives/select";
import { sliderPrimitive } from "../src/primitives/slider";
import { tabsPrimitive } from "../src/primitives/tabs";
import { textareaPrimitive } from "../src/primitives/textarea";
import { togglePrimitive } from "../src/primitives/toggle";
import { createToaster } from "../src/primitives/toast-logic";
import { resolveSource } from "../src/kernel/details";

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

  it("6cea9a3c: synthetic script-dispatched events always report programmatic source while trusted events report their input family", () => {
    forall(
      gen.record({
        type: gen.pick(["keydown", "keyup", "touchstart", "pointerdown", "click"]),
        pointerType: gen.pick(["mouse", "touch", "pen", undefined]),
        trusted: gen.bool(),
      }),
      ({ type, pointerType, trusted }) => {
        const src = resolveSource({ type, pointerType, isTrusted: trusted });
        if (!trusted) {
          expect(src).toBe("programmatic");
        } else if (type.startsWith("key")) {
          expect(src).toBe("keyboard");
        } else if (type.startsWith("touch")) {
          expect(src).toBe("touch");
        } else {
          expect(["pointer", "touch", "pen", "mouse"]).toContain(src);
        }
      },
      { runs: 100 },
    );
  });

  it("6f9f6e7a: collapsible controller open/close/toggle always reports onOpenChange when open state flips", () => {
    forall(
      gen.record({
        initial: gen.bool(),
        ops: gen.array(gen.pick(["open", "close", "toggle"] as const), 1, 15),
      }),
      ({ initial, ops }) => {
        const reported: boolean[] = [];
        const inst = collapsiblePrimitive({
          defaultOpen: initial,
          onOpenChange: (next) => reported.push(next),
        });
        let expected = initial;
        for (const op of ops) {
          const next = op === "open" ? true : op === "close" ? false : !expected;
          if (op === "open") inst.api.requestOpen(true);
          else if (op === "close") inst.api.requestOpen(false);
          else inst.api.toggle();
          if (next !== expected) {
            expect(reported[reported.length - 1]).toBe(next);
            expected = next;
          }
          expect(inst.get().open).toBe(expected);
        }
        inst.dispose();
      },
      { runs: 100 },
    );
  });

  it("a3b93e73: textarea programmatic setValue updates value and empty state across arbitrary multi-line strings", () => {
    forall(
      gen.array(gen.string("abc\n 123", 0, 24), 1, 8),
      (values) => {
        const inst = textareaPrimitive({ autoResize: true });
        for (const text of values) {
          inst.api.setValue(text);
          expect(inst.api.value()).toBe(text);
          expect(inst.part("control")?.attrs["data-state"]).toBe(text === "" ? "empty" : "filled");
        }
        inst.dispose();
      },
      { runs: 100 },
    );
  });

  it("756237c7: popoverPrimitive does not seed a bottom placement default that would override side and align", () => {
    expect((popoverPrimitive.defaults as Record<string, unknown>)["placement"]).toBeUndefined();
    forall(
      gen.record({
        side: gen.pick(["top", "bottom", "left", "right"] as const),
        align: gen.pick(["start", "center", "end"] as const),
      }),
      ({ side, align }) => {
        const inst = popoverPrimitive({ side, align, defaultOpen: true });
        expect(inst.options().side).toBe(side);
        expect(inst.options().align).toBe(align);
        expect(inst.options().placement).toBeUndefined();
        inst.dispose();
      },
      { runs: 40 },
    );
  });

  it("00badbdc: togglePrimitive agent surface offers press (never setPressed) and reports every enabled press", () => {
    forall(
      gen.record({
        initial: gen.bool(),
        disabled: gen.bool(),
        presses: gen.int(1, 6),
      }),
      ({ initial, disabled, presses }) => {
        const reported: boolean[] = [];
        const inst = togglePrimitive({
          defaultPressed: initial,
          disabled,
          onChange: (next) => reported.push(next),
        });
        expect(inst.agentConfig?.actions).toHaveProperty("press");
        expect(inst.agentConfig?.actions).not.toHaveProperty("setPressed");
        let expected = initial;
        for (let i = 0; i < presses; i += 1) {
          inst.api.press();
          if (!disabled) {
            expected = !expected;
            expect(reported[reported.length - 1]).toBe(expected);
          }
          expect(inst.api.pressed).toBe(expected);
        }
        if (disabled) expect(reported).toHaveLength(0);
        inst.dispose();
      },
      { runs: 100 },
    );
  });

  it("363d1717: mention-menu rows are named solely by label and wire aria-describedby iff a description exists", () => {
    forall(
      gen.array(
        gen.record({
          label: gen.string("abcdefghijklmnopqrstuvwxyz ", 1, 12),
          handle: gen.string("abcdefgh", 1, 8),
          withHint: gen.bool(),
        }),
        1,
        5,
      ),
      (entries) => {
        const items = entries.map((e, idx) => ({
          id: `u${idx}`,
          label: e.label.trim() || `User ${idx}`,
          ...(e.withHint ? { description: `@${e.handle}` } : {}),
        }));
        const inst = mentionMenuPrimitive({ items });
        inst.api.typeText("@", 1);
        for (let i = 0; i < items.length; i += 1) {
          const item = items[i]!;
          const row = inst.part("item", i);
          expect(row?.attrs["aria-label"]).toBe(item.label);
          const id = String(row?.attrs["id"] ?? "");
          if (item.description === undefined) {
            expect(row?.attrs["aria-describedby"]).toBeUndefined();
          } else {
            expect(row?.attrs["aria-describedby"]).toBe(`${id}-hint`);
          }
        }
        inst.dispose();
      },
      { runs: 60 },
    );
  });

  it("26b5968d: imageCropperPrimitive reports clamped applied zoom rather than stale controlled zoom", () => {
    forall(
      gen.record({
        hostZoom: gen.pick([1, 1.25, 1.5]),
        maxZoom: gen.pick([2, 3, 4]),
        targetZoom: gen.pick([0.5, 1.8, 2.5, 5]),
      }),
      ({ hostZoom, maxZoom, targetZoom }) => {
        const changes: { zoom: number }[] = [];
        const inst = imageCropperPrimitive({
          src: "a.png",
          zoom: hostZoom,
          maxZoom,
          onChange: (next) => changes.push(next),
        });
        inst.api.zoomTo(targetZoom);
        const expectedZoom = Math.min(maxZoom, Math.max(1, targetZoom));
        if (expectedZoom !== hostZoom) {
          expect(changes[changes.length - 1]?.zoom).toBeCloseTo(expectedZoom, 6);
        }
        // Controlled state did not mutate without host update.
        expect(inst.get().zoom).toBe(hostZoom);
        inst.dispose();
      },
      { runs: 60, seed: 0x26b59 },
    );
  });

  it("3dc2d4c1: dialogPrimitive dismiss honors modal/outside-press and dismissible policies across randomized flags", () => {
    forall(
      gen.record({
        modal: gen.bool(),
        dismissible: gen.bool(),
        closeOnOutsidePress: gen.oneOf(gen.constant(undefined), gen.bool()),
        reason: gen.pick(["escape-key", "outside-press"] as const),
      }),
      ({ modal, dismissible, closeOnOutsidePress, reason }) => {
        const inst = dialogPrimitive({
          defaultOpen: true,
          modal,
          dismissible,
          ...(closeOnOutsidePress === undefined ? {} : { closeOnOutsidePress }),
        });
        const closesOutside = closeOnOutsidePress ?? modal;
        const shouldClose = dismissible && (reason === "escape-key" || closesOutside);
        const ok = inst.api.dismiss(reason);
        expect(ok).toBe(shouldClose);
        expect(inst.api.isOpen()).toBe(!shouldClose);
        inst.dispose();
      },
      { runs: 80, seed: 0x3dc2d },
    );
  });

  it("4cb3d6da, 6dd264be, fc5e1975: overlays render closing exit attributes without hidden and return focus on close", () => {
    forall(
      gen.pick(["dialog", "popover", "menu"] as const),
      (kind) => {
        const trigger = document.createElement("button");
        document.body.append(trigger);
        trigger.focus();

        const instance: PrimitiveInstance<
          PrimitiveOptions,
          unknown,
          { open(): void; close(): unknown }
        > =
          kind === "dialog"
            ? (dialogPrimitive({ trigger: () => trigger }) as unknown as PrimitiveInstance<
                PrimitiveOptions,
                unknown,
                { open(): void; close(): unknown }
              >)
            : kind === "popover"
              ? (popoverPrimitive({ anchor: () => trigger }) as unknown as PrimitiveInstance<
                  PrimitiveOptions,
                  unknown,
                  { open(): void; close(): unknown }
                >)
              : (menuPrimitive({
                  items: [{ id: "act", label: "Action" }],
                  anchor: () => trigger,
                }) as unknown as PrimitiveInstance<
                  PrimitiveOptions,
                  unknown,
                  { open(): void; close(): unknown }
                >);

        const snapshots: Record<string, unknown>[] = [];
        const unsub = instance.subscribe(() => {
          snapshots.push({ ...instance.part("root")?.attrs });
        });
        const panel = document.createElement("div");
        const control = document.createElement("button");
        control.tabIndex = 0;
        panel.append(control);
        document.body.append(panel);
        const bound = bindPart(instance, "root", panel);

        instance.api.open();
        bound.sync();
        snapshots.length = 0;
        if (kind === "menu") control.focus();
        instance.api.close();
        bound.sync();

        const firstClosed = snapshots.find((a) => a["data-state"] === "closed");
        expect(firstClosed?.["data-ending-style"]).toBe("");
        expect(firstClosed?.["hidden"]).toBeUndefined();
        if (kind === "popover" || kind === "menu") {
          expect(document.activeElement).toBe(trigger);
        }

        unsub();
        bound.dispose();
        instance.dispose();
      },
      { runs: 30, seed: 0x4cb3d },
    );
  });

  it.each(["button", "input", "a"])("2847391f: non-modal popover that takes focus closes when focus moves to an outside %s", async (tag) => {
    const anchor = document.createElement("button");
    const outside = document.createElement(tag);
    if (outside instanceof HTMLAnchorElement) outside.href = "#x";
    document.body.append(anchor, outside);
    anchor.focus();

    const closes: (string | undefined)[] = [];
    const pop = popoverPrimitive({
      anchor: () => anchor,
      modal: false,
      onOpenChange: (open, details) => {
        if (!open) closes.push(details?.reason);
      },
    });
    const panel = document.createElement("div");
    const innerBtn = document.createElement("button");
    panel.append(innerBtn);
    document.body.append(panel);
    const bound = bindPart(pop, "root", panel);

    pop.api.open();
    bound.sync();
    expect(pop.api.isOpen()).toBe(true);
    innerBtn.focus();
    outside.focus();
    await Promise.resolve();
    expect(pop.api.isOpen()).toBe(false);
    expect(closes).toEqual(["focus-out"]);

    bound.dispose();
    pop.dispose();
  });
});
