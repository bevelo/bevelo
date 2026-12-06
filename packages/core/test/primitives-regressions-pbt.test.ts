/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vite-plus/test";
import { forall, gen } from "../../../scripts/lib/verify-kit";
import { treeCollection } from "../src/foundation/lists/tree-collection";
import { treeChecked } from "../src/foundation/lists/tree-checked";
import { positionElement } from "../src/engines/positioning";
import { paginationRange } from "../src/primitives/pagination-logic";
import { toggleGroupPrimitive } from "../src/primitives/toggle-group";
import { tooltipPrimitive } from "../src/primitives/tooltip";
import { hoverCardPrimitive } from "../src/primitives/hover-card";
import { drawerPrimitive } from "../src/primitives/drawer";
import { labelParts } from "../src/primitives/label-logic";
import {
  firstEnabled,
  firstSelectedEnabled,
  indexOptions,
  lastEnabled,
  moveEnabled,
  resolveActive,
  enabledValues,
  type ListboxOption,
} from "../src/primitives/listbox-logic";
import {
  numberInputSettings,
  readNumber,
  settleNumber,
  stepNumberInput,
  topOnGrid,
  writeNumber,
} from "../src/primitives/number-input-logic";
import {
  keyRange,
  insertOtp,
  pressRange,
  otpSlots,
} from "../src/primitives/otp-field-logic";
import { otpInputPrimitive } from "../src/primitives/otp-input";
import {
  keyTarget,
  placeThumb,
  settleValues,
  sliderRange,
  thumbLimits,
  gridEnd,
} from "../src/primitives/slider-logic";
import { calendarGrid, moveFocus } from "../src/primitives/calendar-logic";
import { calendarSelection, selectCalendarDay } from "../src/primitives/calendar-selection";
import { alertDialogPrimitive, dialogPrimitive } from "../src/primitives/dialog";
import { popoverPrimitive } from "../src/primitives/popover";
import { tabsPrimitive } from "../src/primitives/tabs";
import { collapsiblePrimitive } from "../src/primitives/collapsible";
import { paginationPrimitive } from "../src/primitives/pagination";
import { checkboxPrimitive } from "../src/primitives/checkbox";
import { switchPrimitive } from "../src/primitives/switch";
import { radioPrimitive } from "../src/primitives/radio";
import { datePickerPrimitive, datePickerText } from "../src/primitives/date-picker";
import { comboboxMatchSegments } from "../src/primitives/combobox-logic";
import { comboboxPrimitive } from "../src/primitives/combobox";
import { listboxPrimitive } from "../src/primitives/listbox";
import { selectPrimitive } from "../src/primitives/select";
import { menuPrimitive } from "../src/primitives/menu";
import { navigationMenuPrimitive } from "../src/primitives/navigation-menu";
import { compare, formatISODate, parseTypedDate } from "@bevelo/date";
import type { CivilDate, Weekday } from "@bevelo/date";

describe("core primitives historical fix regressions (PBT)", () => {
  it("number-input-logic settles, steps, and formats within grid bounds", () => {
    forall(
      gen.record({
        min: gen.int(-500, 50),
        span: gen.int(10, 500),
        stepIdx: gen.int(0, 3),
        rawValue: gen.float(-700, 700),
        steps: gen.int(-5, 5),
        locale: gen.pick(["en-US", "de-DE", "fr-FR", "en-GB"] as const),
      }),
      ({ min, span, stepIdx, rawValue, steps, locale }) => {
        const step = ([0.25, 0.5, 1, 5] as const)[stepIdx]!;
        const max = min + span;
        const settings = numberInputSettings({ min, max, step });
        const top = topOnGrid(settings);
        expect(Number.isFinite(top)).toBe(true);
        expect(top).toBeGreaterThanOrEqual(min);
        expect(top).toBeLessThanOrEqual(max + 1e-9);

        const settled = settleNumber(rawValue, settings);
        expect(Number.isFinite(settled)).toBe(true);
        expect(settled).toBeGreaterThanOrEqual(min);
        expect(settled).toBeLessThanOrEqual(top);

        const stepped = stepNumberInput(settled, steps, settings);
        expect(Number.isFinite(stepped)).toBe(true);
        expect(stepped).toBeGreaterThanOrEqual(min);
        expect(stepped).toBeLessThanOrEqual(top);

        const gridIndex = Math.round((stepped - min) / step);
        expect(Math.abs(min + gridIndex * step - stepped)).toBeLessThan(1e-6);

        const formatted = writeNumber(stepped, locale, undefined, step);
        const parsed = readNumber(formatted, locale, undefined);
        expect(parsed).not.toBeNull();
        expect(Math.abs(parsed! - stepped)).toBeLessThan(1e-6);
      },
    );
  });

  it("slider-logic settleValues and placeThumb keep thumbs sorted, bounded, and spaced", () => {
    forall(
      gen.record({
        min: gen.int(0, 20),
        span: gen.int(20, 100),
        step: gen.pick([1, 2, 5] as const),
        gapSteps: gen.int(0, 2),
        raw: gen.array(gen.int(-20, 140), 1, 4),
        thumbIdx: gen.int(0, 3),
        key: gen.pick(["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "Home", "End"] as const),
        rtl: gen.bool(),
      }),
      ({ min, span, step, gapSteps, raw, thumbIdx, key, rtl }) => {
        const range = sliderRange({
          min,
          max: min + span,
          step,
          minStepsBetweenThumbs: gapSteps,
        });
        const end = gridEnd(range);
        const settled = settleValues(raw, range);
        expect(settled.length).toBe(raw.length);
        for (let i = 0; i < settled.length; i += 1) {
          expect(settled[i]!).toBeGreaterThanOrEqual(range.min);
          expect(settled[i]!).toBeLessThanOrEqual(end);
          if (i > 0) {
            expect(settled[i]!).toBeGreaterThanOrEqual(settled[i - 1]!);
          }
        }
        const idx = thumbIdx % settled.length;
        const limits = thumbLimits(settled, idx, range);
        expect(limits.lower).toBeLessThanOrEqual(limits.upper);
        const target = keyTarget({ key, rtl, orientation: "horizontal" }, settled[idx]!, limits, range);
        expect(target).not.toBeNull();
        const next = placeThumb(settled, idx, target!, range);
        expect(next[idx]!).toBeGreaterThanOrEqual(limits.lower);
        expect(next[idx]!).toBeLessThanOrEqual(limits.upper);
        for (let i = 1; i < next.length; i += 1) {
          expect(next[i]!).toBeGreaterThanOrEqual(next[i - 1]!);
        }
      },
    );
  });

  it("otp-field-logic and otpInputPrimitive replace filled slots and honor RTL arrows", () => {
    forall(
      gen.record({
        length: gen.int(3, 8),
        initial: gen.string("0123456789", 0, 8),
        slot: gen.int(0, 7),
        digit: gen.pick(["0", "3", "7", "9"] as const),
        rtl: gen.bool(),
        arrow: gen.pick(["ArrowLeft", "ArrowRight", "Home", "End"] as const),
      }),
      ({ length, initial, slot, digit, rtl, arrow }) => {
        const value = initial.slice(0, length);
        const idx = slot % length;
        const pressed = pressRange(idx, value.length, length);
        const updated = insertOtp(value, pressed, digit, length);
        expect(updated.length).toBeLessThanOrEqual(length);
        const slots = otpSlots(updated, length, pressed);
        expect(slots.length).toBe(length);

        const moved = keyRange(arrow, pressed, updated.length, length, rtl);
        expect(moved).not.toBeNull();
        expect(moved!.start).toBeGreaterThanOrEqual(0);
        expect(moved!.end).toBeLessThanOrEqual(length);
        expect(moved!.start).toBeLessThanOrEqual(moved!.end);

        const otp = otpInputPrimitive({ length, value: undefined });
        otp.api.apply(idx, digit);
        expect(otp.api.cellAt(idx)).toBe(digit);
        let zeroTabCount = 0;
        for (let i = 0; i < length; i += 1) {
          const cell = otp.part("cell", { index: i });
          if (cell?.attrs["tabindex"] === 0) zeroTabCount += 1;
        }
        expect(zeroTabCount).toBe(1);
        otp.dispose();
      },
    );
  });

  it("calendarGrid and moveFocus stay inside grid bounds and skip disabled days", () => {
    forall(
      gen.record({
        year: gen.int(2020, 2030),
        month: gen.int(1, 12),
        weekStartsOn: gen.int(0, 6),
        showOutsideDays: gen.bool(),
        fixedWeeks: gen.bool(),
        blockedWeekday: gen.int(0, 6),
        day: gen.int(1, 28),
        key: gen.pick(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"] as const),
      }),
      ({ year, month, weekStartsOn, showOutsideDays, fixedWeeks, blockedWeekday, day, key }) => {
        const grid = calendarGrid({
          month: { year, month, day: 1 },
          weekStartsOn: weekStartsOn as Weekday,
          showOutsideDays,
          fixedWeeks,
        });
        if (fixedWeeks) {
          expect(grid.weeks.length).toBe(6);
        }
        const isDateDisabled = (d: CivilDate) => (d.day % 7) === blockedWeekday;
        const start: CivilDate = { year, month, day };
        const moved = moveFocus(start, key, {
          first: grid.first,
          last: grid.last,
          weekStartsOn: weekStartsOn as Weekday,
          isDateDisabled,
        });
        if (moved !== undefined) {
          expect(compare(moved, grid.first)).toBeGreaterThanOrEqual(0);
          expect(compare(moved, grid.last)).toBeLessThanOrEqual(0);
          expect(isDateDisabled(moved)).toBe(false);
        }
      },
    );
  });

  it("selectCalendarDay range mode handles blocked spans and minDays/maxDays", () => {
    forall(
      gen.record({
        startDay: gen.int(1, 25),
        pickDay: gen.int(1, 28),
        blockedDay: gen.int(1, 28),
        minDays: gen.int(1, 4),
        maxDays: gen.int(5, 12),
      }),
      ({ startDay, pickDay, blockedDay, minDays, maxDays }) => {
        const startIso = `2025-05-${String(startDay).padStart(2, "0")}`;
        const sel = calendarSelection(startIso, "range");
        const pickDate: CivilDate = { year: 2025, month: 5, day: pickDay };
        const isDisabled = (d: CivilDate) => d.day === blockedDay;
        const res = selectCalendarDay(sel, pickDate, {
          mode: "range",
          minDays,
          maxDays,
          isDisabled,
        });
        const lo = Math.min(startDay, pickDay);
        const hi = Math.max(startDay, pickDay);
        const span = hi - lo + 1;
        const crossesBlocked = blockedDay >= lo && blockedDay <= hi;
        if (crossesBlocked) {
          expect(res).toEqual({ value: [formatISODate(pickDate)] });
        } else if (span < minDays || span > maxDays) {
          expect(res).toBeUndefined();
        } else {
          expect(Array.isArray(res?.value)).toBe(true);
          const pair = res!.value as readonly string[];
          expect(pair.length).toBe(2);
          expect(pair[0]! <= pair[1]!).toBe(true);
        }
      },
    );
  });

  it("dialog and alertDialog enforce dismissal rules and cancelable transitions", () => {
    forall(
      gen.record({
        dismissible: gen.bool(),
        modal: gen.bool(),
        closeOnOutsidePress: gen.bool(),
        cancelVeto: gen.bool(),
        reason: gen.pick(["escape-key", "outside-press"] as const),
      }),
      ({ dismissible, modal, closeOnOutsidePress, cancelVeto, reason }) => {
        let dismissAttempts = 0;
        let cancelCallbacks = 0;
        const alert = alertDialogPrimitive({
          defaultOpen: true,
          dismissible,
          onOpenChange: (_open, details) => {
            if (cancelVeto) details.cancel();
          },
          onDismissAttempt: () => {
            dismissAttempts += 1;
          },
          onCancel: () => {
            cancelCallbacks += 1;
          },
        });
        const alertClosed = alert.api.dismiss(reason);
        if (reason === "outside-press") {
          expect(alertClosed).toBe(false);
          expect(alert.api.isOpen()).toBe(true);
          expect(cancelCallbacks).toBe(0);
        } else if (!dismissible) {
          expect(alertClosed).toBe(false);
          expect(dismissAttempts).toBe(1);
          expect(alert.api.isOpen()).toBe(true);
          expect(cancelCallbacks).toBe(0);
        } else if (cancelVeto) {
          expect(alertClosed).toBe(false);
          expect(alert.api.isOpen()).toBe(true);
          expect(cancelCallbacks).toBe(0);
        } else {
          expect(alertClosed).toBe(true);
          expect(alert.api.isOpen()).toBe(false);
          expect(cancelCallbacks).toBe(1);
        }
        alert.dispose();

        let dlgAttempts = 0;
        const dlg = dialogPrimitive({
          defaultOpen: true,
          modal,
          dismissible,
          closeOnOutsidePress,
          onOpenChange: (_open, details) => {
            if (cancelVeto) details.cancel();
          },
          onDismissAttempt: () => {
            dlgAttempts += 1;
          },
        });
        const expectedClose =
          dismissible &&
          (reason === "escape-key" || (reason === "outside-press" && closeOnOutsidePress));
        const dlgClosed = dlg.api.dismiss(reason);
        expect(dlgClosed).toBe(expectedClose && !cancelVeto);
        expect(dlg.api.isOpen()).toBe(!(expectedClose && !cancelVeto));
        if (!dismissible && (reason === "escape-key" || modal)) {
          expect(dlgAttempts).toBe(1);
        }
        dlg.dispose();
      },
    );
  });

  it("popover disabled veto and exiting phase keep role and inert coherent", () => {
    forall(
      gen.record({
        controlled: gen.bool(),
        propOpen: gen.bool(),
        disabled: gen.bool(),
        exiting: gen.bool(),
      }),
      ({ controlled, propOpen, disabled, exiting }) => {
        const pop = popoverPrimitive({
          ...(controlled ? { open: propOpen } : { defaultOpen: true }),
          disabled,
        });
        pop.api.reconcile();
        if (exiting) pop.api.setPhase("exiting");
        const isShowing = (controlled ? !disabled && propOpen : !disabled) || exiting;
        expect(pop.api.isOpen()).toBe(controlled ? !disabled && propOpen : !disabled);
        const root = pop.part("root");
        expect(root?.attrs["role"]).toBe(isShowing ? "dialog" : undefined);
        expect(root?.attrs["inert"]).toBe(exiting ? true : undefined);
        expect(root?.attrs["hidden"]).toBe(isShowing ? undefined : true);
        pop.dispose();
      },
    );
  });

  it("tabs, collapsible, and pagination honor details.cancel() and clamping", () => {
    forall(
      gen.record({
        cancelVeto: gen.bool(),
        targetTab: gen.pick(["a", "b", "c", "disabled"] as const),
        pageCount: gen.int(1, 20),
        targetPage: gen.int(-5, 25),
      }),
      ({ cancelVeto, targetTab, pageCount, targetPage }) => {
        const tabs = tabsPrimitive({
          defaultValue: "a",
          changeDetails: true,
          items: [
            { value: "a", label: "A" },
            { value: "b", label: "B" },
            { value: "c", label: "C" },
            { value: "disabled", label: "Disabled", disabled: true },
          ],
          onChange: (_val, details) => {
            if (cancelVeto) details.cancel();
          },
        });
        tabs.api.select(targetTab);
        if (targetTab === "disabled" || cancelVeto) {
          expect(tabs.api.selectedValue()).toBe("a");
        } else {
          expect(tabs.api.selectedValue()).toBe(targetTab);
        }
        tabs.dispose();

        const col = collapsiblePrimitive({
          defaultOpen: false,
          changeDetails: true,
          onOpenChange: (_open, details) => {
            if (cancelVeto) details.cancel();
          },
        });
        col.api.reveal();
        expect(col.api.isOpen()).toBe(!cancelVeto);
        col.dispose();

        const pag = paginationPrimitive({
          defaultPage: 1,
          pageCount,
          onChange: (_p, details) => {
            if (cancelVeto) details.cancel();
          },
        });
        pag.api.goTo(targetPage, "item-press");
        const clamped = Math.max(1, Math.min(pageCount, Math.trunc(targetPage)));
        expect(pag.api.page).toBe(cancelVeto ? 1 : clamped);
        pag.dispose();
      },
    );
  });

  it("checkbox, switch, radio, and date-picker enforce readOnly, disabled, and cancelable changes", () => {
    forall(
      gen.record({
        defaultChecked: gen.bool(),
        disabled: gen.bool(),
        readOnly: gen.bool(),
        cancelVeto: gen.bool(),
        year: gen.int(2020, 2028),
        month: gen.int(1, 12),
        day: gen.int(1, 28),
        locale: gen.pick(["en-US", "en-GB"] as const),
      }),
      ({ defaultChecked, disabled, readOnly, cancelVeto, year, month, day, locale }) => {
        const cb = checkboxPrimitive({
          defaultChecked,
          disabled,
          readOnly,
          onChange: (_c, d) => {
            if (cancelVeto) d.cancel();
          },
        });
        cb.api.toggle();
        const shouldMove = !disabled && !readOnly && !cancelVeto;
        expect(cb.api.getChecked()).toBe(shouldMove ? !defaultChecked : defaultChecked);
        cb.api.reset();
        expect(cb.api.getChecked()).toBe(defaultChecked);
        cb.dispose();

        const sw = switchPrimitive({
          defaultChecked,
          disabled,
          readOnly,
          onChange: (_c, d) => {
            if (cancelVeto) d.cancel();
          },
        });
        sw.api.toggle();
        expect(sw.api.getChecked()).toBe(shouldMove ? !defaultChecked : defaultChecked);
        sw.dispose();

        const rd = radioPrimitive({
          defaultValue: "r1",
          disabled,
          readOnly,
          items: [
            { value: "r1", label: "One" },
            { value: "r2", label: "Two", disabled: true },
            { value: "r3", label: "Three" },
          ],
          onChange: (_v, d) => {
            if (cancelVeto) d.cancel();
          },
        });
        rd.api.select("r2");
        expect(rd.api.value()).toBe("r1");
        rd.api.select("r3");
        expect(rd.api.value()).toBe(shouldMove ? "r3" : "r1");
        rd.dispose();

        const date: CivilDate = { year, month, day };
        const text = datePickerText(date, locale);
        expect(parseTypedDate(text, locale)).toEqual(date);
        const dp = datePickerPrimitive({
          locale,
          min: { year: 2022, month: 1, day: 1 },
          max: { year: 2026, month: 12, day: 31 },
        });
        dp.api.setText(text);
        dp.api.commitField();
        const inRange = year >= 2022 && year <= 2026;
        if (inRange) {
          expect(dp.api.value()).toEqual(date);
        } else {
          expect(dp.api.value()).toBeUndefined();
          expect(dp.api.isInvalid()).toBe(true);
        }
        dp.dispose();
      },
    );
  });

  it("listbox-logic navigation agrees with brute-force oracle across disabled and duplicate options", () => {
    const idPool = ["a", "b", "c", "d", "e"] as const;
    forall(
      gen.record({
        specs: gen.array(
          gen.record({
            value: gen.pick(idPool),
            disabled: gen.bool(),
          }),
          0,
          12,
        ),
        from: gen.oneOf(gen.constant(undefined), gen.int(0, 11)),
        step: gen.pick([1, -1, 2, -2, 0, "first", "last"] as const),
        selected: gen.array(gen.pick(idPool), 0, 3),
        probeId: gen.pick(idPool),
      }),
      ({ specs, from, step, selected, probeId }) => {
        const options: ListboxOption[] = specs.map((s, idx) => ({
          value: s.value,
          label: `Label ${idx}`,
          disabled: s.disabled,
        }));
        const entries = indexOptions(options);

        // Brute-force reference oracle matching keyboard.ts semantics.
        const enabledIdsOracle: string[] = [];
        const seen = new Set<string>();
        for (const e of entries) {
          if (e.option.disabled !== true && !seen.has(e.option.value)) {
            seen.add(e.option.value);
            enabledIdsOracle.push(e.option.value);
          }
        }
        const posOfOracle = (id: string | null): number | undefined => {
          if (id === null) return undefined;
          const idx = entries.findIndex((e) => e.option.value === id);
          return idx === -1 ? undefined : idx;
        };

        expect(enabledValues(entries)).toEqual(enabledIdsOracle);
        expect(firstEnabled(entries)).toBe(posOfOracle(enabledIdsOracle[0] ?? null));
        expect(lastEnabled(entries)).toBe(posOfOracle(enabledIdsOracle[enabledIdsOracle.length - 1] ?? null));

        const chosenOracle = enabledIdsOracle.find((id) => (selected as readonly string[]).includes(id)) ?? null;
        expect(firstSelectedEnabled(entries, selected)).toBe(posOfOracle(chosenOracle));

        const probePos = posOfOracle(probeId);
        const expectedActive =
          probePos !== undefined && entries[probePos]?.option.disabled !== true ? probePos : undefined;
        expect(resolveActive(entries, probeId)).toBe(expectedActive);

        let expectedMoveId: string | null = null;
        if (enabledIdsOracle.length > 0) {
          if (step === "first") expectedMoveId = enabledIdsOracle[0]!;
          else if (step === "last") expectedMoveId = enabledIdsOracle[enabledIdsOracle.length - 1]!;
          else {
            const fromId = from === undefined ? null : (entries[from]?.option.value ?? null);
            const at = fromId === null ? -1 : enabledIdsOracle.indexOf(fromId);
            const count = Math.trunc(Math.abs(step));
            if (at < 0) {
              expectedMoveId = step >= 0 ? enabledIdsOracle[0]! : enabledIdsOracle[enabledIdsOracle.length - 1]!;
            } else if (count === 0) {
              expectedMoveId = enabledIdsOracle[at]!;
            } else {
              const offset = step >= 0 ? count : -count;
              const clamped = Math.min(enabledIdsOracle.length - 1, Math.max(0, at + offset));
              expectedMoveId = enabledIdsOracle[clamped]!;
            }
          }
        }
        expect(moveEnabled(entries, from, step)).toBe(posOfOracle(expectedMoveId));
      },
    );
  });

  it("comboboxMatchSegments preserves text and select/menu/navigation-menu respect guards", () => {
    forall(
      gen.record({
        text: gen.string("abcABC ", 0, 18),
        query: gen.string("abc ", 0, 6),
        readOnly: gen.bool(),
        disabled: gen.bool(),
        pattern: gen.pick(["menubar", "disclosure"] as const),
      }),
      ({ text, query, readOnly, disabled, pattern }) => {
        const segments = comboboxMatchSegments(text, query);
        expect(segments.map((s) => s.text).join("")).toBe(text);

        const sel = selectPrimitive({
          defaultValue: "a",
          readOnly,
          disabled,
          options: [
            { value: "a", label: "Alpha" },
            { value: "b", label: "Beta" },
          ],
        });
        sel.api.select("b");
        expect(sel.api.value()).toBe(readOnly || disabled ? "a" : "b");
        sel.dispose();

        const lb = listboxPrimitive({
          defaultValue: "a",
          readOnly,
          disabled,
          options: [
            { value: "a", label: "Alpha" },
            { value: "dis", label: "Disabled", disabled: true },
            { value: "b", label: "Beta" },
          ],
        });
        lb.api.press("dis");
        lb.api.setActive("dis");
        expect(lb.api.value()).toBe("a");
        expect(lb.api.activeValue()).toBeUndefined();
        lb.api.press("b");
        expect(lb.api.value()).toBe(readOnly || disabled ? "a" : "b");
        lb.dispose();

        const cb = comboboxPrimitive({
          defaultValue: "a",
          disabled,
          options: [
            { value: "a", label: "Alpha" },
            { value: "b", label: "Beta" },
          ],
        });
        cb.api.open();
        expect(cb.api.isOpen()).toBe(!disabled);
        cb.dispose();

        const menu = menuPrimitive({
          defaultOpen: true,
          items: [
            {
              id: "file",
              label: "File",
              kind: "submenu",
              children: [{ id: "save", label: "Save" }],
            },
          ],
        });
        menu.api.activateItem("file");
        expect(menu.get().openPath).toEqual(["file"]);
        menu.api.close();
        expect(menu.get().openPath).toEqual([]);
        menu.dispose();

        const nav = navigationMenuPrimitive({
          pattern,
          items: [
            { id: "one", label: "One" },
            { id: "two", label: "Two" },
          ],
        });
        const trig = nav.part("trigger", { index: 0 });
        if (pattern === "disclosure") {
          expect(trig?.attrs["aria-controls"]).toBeUndefined();
          expect(trig?.attrs["role"]).toBeUndefined();
        } else {
          expect(trig?.attrs["role"]).toBe("menuitem");
        }
        nav.dispose();
      },
    );
  });
});

// Keyboard events the primitives read: a plain object carries the fields they inspect.
function keyStroke(key: string) {
  const event = {
    key,
    defaultPrevented: false,
    preventDefault() {
      event.defaultPrevented = true;
    },
  };
  return event;
}

function pointerAt(x: number, y: number, time: number) {
  return {
    pointerId: 1,
    clientX: x,
    clientY: y,
    timeStamp: time,
    isPrimary: true,
    pointerType: "mouse",
    button: 0,
  };
}

function rectAt(x: number, y: number, width: number, height: number): DOMRect {
  return {
    x,
    y,
    width,
    height,
    top: y,
    left: x,
    right: x + width,
    bottom: y + height,
    toJSON: () => ({}),
  } as DOMRect;
}

describe("historical fix regressions (property-based)", () => {
  it("f813a409: a nested bar is no landmark, rows name themselves with data-item-value, and an open disclosure names its region", () => {
    forall(
      gen.record({
        nested: gen.bool(),
        label: gen.string("abc ", 0, 8),
        count: gen.int(1, 4),
        pattern: gen.pick(["menubar", "disclosure"] as const),
        openIndex: gen.int(-1, 3),
      }),
      ({ nested, label, count, pattern, openIndex }) => {
        const items = Array.from({ length: count }, (_, i) => ({ id: `item${i}`, label: `Item ${i}` }));
        const openId = openIndex >= 0 && openIndex < count ? `item${openIndex}` : null;
        const nav = navigationMenuPrimitive({ nested, label, pattern, items, openId });
        const root = nav.part("root");
        if (nested) {
          expect(root?.attrs["aria-label"]).toBeUndefined();
          expect(root?.attrs["data-nested"]).toBe("");
        } else {
          expect(root?.attrs["aria-label"]).toBe(label);
          expect(root?.attrs["data-nested"]).toBeUndefined();
        }
        items.forEach((item, i) => {
          const row = nav.part("item", i);
          expect(row?.attrs["data-item-value"]).toBe(item.id);
          expect(row?.attrs["data-value"]).toBeUndefined();
          const trigger = nav.part("trigger", i);
          if (pattern === "disclosure") {
            expect(trigger?.attrs["aria-controls"] !== undefined).toBe(openId === item.id);
          }
        });
        nav.dispose();
      },
      { runs: 100 },
    );
  });

  it("d16b9a3a: with bindPanels the previous panel stays exiting after a move, and the selected panel never does", () => {
    forall(
      gen.array(gen.pick(["a", "b", "c"] as const), 1, 10),
      (picks) => {
        const tabs = tabsPrimitive({
          defaultValue: "a",
          bindPanels: true,
          items: [
            { value: "a", label: "A" },
            { value: "b", label: "B" },
            { value: "c", label: "C" },
          ],
        });
        for (const pick of picks) {
          const before = tabs.api.selectedValue();
          tabs.api.select(pick);
          const after = tabs.api.selectedValue();
          const exiting = tabs.get().exiting;
          expect(new Set(exiting).size).toBe(exiting.length);
          expect(exiting).not.toContain(after);
          if (before !== after) {
            expect(exiting).toContain(before);
          }
        }
        tabs.dispose();
      },
      { runs: 100 },
    );
  });

  it("f2215e2a: the page range keeps one length for every current page, keeps both ends, and never hides a one-page gap", () => {
    forall(
      gen.record({
        pageCount: gen.int(1, 40),
        siblingCount: gen.int(0, 2),
        boundaryCount: gen.int(0, 2),
      }),
      ({ pageCount, siblingCount, boundaryCount }) => {
        const threshold = 2 * boundaryCount + 2 * siblingCount + 3;
        const lengths = new Set<number>();
        for (let page = 1; page <= pageCount; page += 1) {
          const range = paginationRange(page, pageCount, siblingCount, boundaryCount);
          lengths.add(range.length);
          const pages = range.flatMap((item) => (item.type === "page" ? [item.page] : []));
          // Every page of the leading and trailing boundary is listed.
          for (let p = 1; p <= Math.min(boundaryCount, pageCount); p += 1) {
            expect(pages).toContain(p);
          }
          for (let p = Math.max(1, pageCount - boundaryCount + 1); p <= pageCount; p += 1) {
            expect(pages).toContain(p);
          }
          if (pageCount > threshold) {
            expect(pages).toContain(page);
          }
          // An ellipsis stands for two pages or more: the pages either side of
          // a gap are one apart, or separated by at least two hidden pages.
          for (let i = 0; i + 1 < range.length; i += 1) {
            const a = range[i]!;
            const b = range[i + 1]!;
            if (a.type === "page" && b.type === "page") {
              expect(b.page - a.page).toBe(1);
            }
            if (a.type === "page" && b.type === "ellipsis") {
              const next = range[i + 2];
              if (next?.type === "page") {
                expect(next.page - a.page - 1).toBeGreaterThanOrEqual(2);
              }
            }
          }
        }
        if (pageCount > threshold) {
          expect(lengths.size).toBe(1);
        } else {
          expect([...lengths]).toEqual([pageCount]);
        }
      },
      { runs: 100 },
    );
  });

  it("a504650e: a counted leaf the value lists reads as checked, and a branch is mixed only when some of its counted leaves are checked", () => {
    forall(
      gen.record({
        leafCount: gen.int(1, 5),
        disabledMask: gen.array(gen.bool(), 5, 5),
        valueMask: gen.array(gen.bool(), 5, 5),
      }),
      ({ leafCount, disabledMask, valueMask }) => {
        interface CheckLeaf {
          readonly id: string;
          readonly label: string;
          readonly disabled: boolean;
          readonly children?: readonly CheckLeaf[];
        }
        const leaves: CheckLeaf[] = Array.from({ length: leafCount }, (_, i) => ({
          id: `l${i}`,
          label: `l${i}`,
          disabled: disabledMask[i] === true,
        }));
        const collection = treeCollection<CheckLeaf>([
          { id: "branch", label: "branch", disabled: false, children: leaves },
        ]);
        const value = leaves.filter((_, i) => valueMask[i] === true).map((leaf) => leaf.id);

        const counted = treeChecked(collection, value, { counted: () => true });
        const countedExpected =
          value.length === 0 ? false : value.length === leafCount ? true : "mixed";
        expect(counted.get("branch")).toBe(countedExpected);

        const enabled = leaves.filter((leaf) => !leaf.disabled);
        const enabledChecked = value.filter((id) => enabled.some((leaf) => leaf.id === id)).length;
        const defaults = treeChecked(collection, value);
        const defaultExpected =
          enabled.length === 0 || enabledChecked === 0
            ? false
            : enabledChecked === enabled.length
              ? true
              : "mixed";
        expect(defaults.get("branch")).toBe(defaultExpected);
      },
      { runs: 200 },
    );
  });

  it("1e85d9bb: onOpenChange gets details only when changeDetails is on, and a canceled change leaves the panel as it was", () => {
    forall(
      gen.record({
        changeDetails: gen.bool(),
        cancel: gen.bool(),
        defaultOpen: gen.bool(),
      }),
      ({ changeDetails, cancel, defaultOpen }) => {
        const calls: unknown[][] = [];
        const collapsible = collapsiblePrimitive({
          defaultOpen,
          changeDetails,
          onOpenChange: (...args: unknown[]) => {
            calls.push(args);
            const details = args[1] as { cancel?: () => void } | undefined;
            if (cancel && typeof details === "object" && details !== null) {
              details.cancel?.();
            }
          },
        } as Parameters<typeof collapsiblePrimitive>[0]);
        collapsible.api.toggle();
        expect(calls.length).toBe(1);
        expect(calls[0]![0]).toBe(!defaultOpen);
        if (changeDetails) {
          expect(typeof calls[0]![1]).toBe("object");
        } else {
          expect(calls[0]!.length).toBe(1);
        }
        const canceled = changeDetails && cancel;
        expect(collapsible.api.isOpen()).toBe(canceled ? defaultOpen : !defaultOpen);
        collapsible.dispose();
      },
      { runs: 100 },
    );
  });

  it("65c1317e: a retained closed panel is hidden, until-found only with hiddenUntilFound, and a find-in-page reveal opens it instantly", () => {
    forall(
      gen.record({
        keepMounted: gen.bool(),
        hiddenUntilFound: gen.bool(),
        defaultOpen: gen.bool(),
        steps: gen.array(gen.pick(["toggle", "reveal", "open", "close"] as const), 0, 6),
      }),
      ({ keepMounted, hiddenUntilFound, defaultOpen, steps }) => {
        const retained = keepMounted || hiddenUntilFound;
        const collapsible = collapsiblePrimitive({ defaultOpen, keepMounted, hiddenUntilFound, animatePanel: true });
        const check = () => {
          const open = collapsible.api.isOpen();
          const panel = collapsible.part("panel");
          expect(panel !== undefined).toBe(open || retained);
          if (panel !== undefined) {
            expect(panel.attrs["hidden"]).toBe(
              open ? undefined : hiddenUntilFound ? "until-found" : true,
            );
          }
        };
        check();
        for (const step of steps) {
          const wasOpen = collapsible.api.isOpen();
          if (step === "toggle") collapsible.api.toggle();
          if (step === "reveal") {
            collapsible.api.reveal();
            if (!wasOpen) {
              expect(collapsible.api.panelOpening()).toBe("instant");
            }
          }
          if (step === "open") collapsible.api.setOpen(true);
          if (step === "close") collapsible.api.setOpen(false);
          check();
        }
        collapsible.dispose();
      },
      { runs: 100 },
    );
  });

  it("c1cbd2b8: a tooltip bubble is out of the accessibility tree exactly while it exits", () => {
    forall(
      gen.record({ open: gen.bool(), exiting: gen.bool() }),
      ({ open, exiting }) => {
        const tip = tooltipPrimitive({ label: "Hint", open });
        if (exiting) tip.api.setPhase("exiting");
        const root = tip.part("root");
        expect(root?.attrs["aria-hidden"]).toBe(exiting ? "true" : undefined);
        expect(root?.attrs["inert"]).toBe(exiting ? "" : undefined);
        tip.dispose();
      },
      { runs: 50 },
    );
  });

  it("70b5e52e: typing a digit into a filled cell replaces it, and only the focused cell carries data-active", () => {
    forall(
      gen.record({
        length: gen.int(3, 6),
        filled: gen.string("0123456789", 0, 6),
        slot: gen.int(0, 5),
        digit: gen.pick(["0", "4", "8"] as const),
      }),
      ({ length, filled, slot, digit }) => {
        const otp = otpInputPrimitive({ length });
        for (let i = 0; i < Math.min(length, filled.length); i += 1) {
          otp.api.apply(i, filled[i]!);
        }
        const index = slot % length;
        otp.part("cell", index)!.on["focus"]!(new Event("focus"));
        const event = keyStroke(digit);
        otp.part("cell", index)!.on["keydown"]!(event as unknown as Event);
        expect(event.defaultPrevented).toBe(true);
        expect(otp.get().cells[index]).toBe(digit);
        // Typing moves the focus on, so the active cell is the one the next key goes to.
        const stop = otp.get().focusIndex;
        let activeCount = 0;
        for (let i = 0; i < length; i += 1) {
          const active = otp.part("cell", i)!.attrs["data-active"];
          if (active !== undefined) activeCount += 1;
          expect(active).toBe(i === stop ? "" : undefined);
        }
        expect(activeCount).toBe(1);
        otp.dispose();
      },
      { runs: 100 },
    );
  });

  it("0f0dcd6b: pressed values come back in item order, and the arrows reach disabled items and wrap", () => {
    forall(
      gen.record({
        count: gen.int(2, 5),
        disabledMask: gen.array(gen.bool(), 5, 5),
        presses: gen.array(gen.int(0, 4), 0, 6),
        start: gen.int(0, 4),
      }),
      ({ count, disabledMask, presses, start }) => {
        const items = Array.from({ length: count }, (_, i) => ({
          value: `v${i}`,
          label: `V${i}`,
          disabled: disabledMask[i] === true,
        }));
        const group = toggleGroupPrimitive({ type: "multiple", items });
        const pressedSet = new Set<string>();
        for (const press of presses) {
          const index = press % count;
          const item = items[index]!;
          if (item.disabled) continue;
          group.api.toggle(item.value);
          if (pressedSet.has(item.value)) pressedSet.delete(item.value);
          else pressedSet.add(item.value);
        }
        const expectedOrder = items.filter((item) => pressedSet.has(item.value)).map((item) => item.value);
        expect(group.api.values()).toEqual(expectedOrder);

        const origin = items[start % count]!.value;
        group.api.setFocus(origin);
        const seen = new Set<string>([origin]);
        for (let step = 0; step < count; step += 1) {
          group.api.stepFocus(1);
          seen.add(group.api.focusValue());
        }
        expect(seen.size).toBe(count);
        expect(group.api.focusValue()).toBe(origin);
        group.dispose();
      },
      { runs: 100 },
    );
  });

  it("12e58744: a checkbox a form or fieldset disables, or that is read-only, never changes on a toggle, and a reset returns to the default", () => {
    forall(
      gen.record({
        defaultChecked: gen.bool(),
        disabled: gen.bool(),
        readOnly: gen.bool(),
        formDisabled: gen.bool(),
        ops: gen.array(
          gen.pick(["toggle", "reset", "set-true", "set-false", "fieldset-on", "fieldset-off"] as const),
          0,
          8,
        ),
      }),
      ({ defaultChecked, disabled, readOnly, formDisabled, ops }) => {
        const box = checkboxPrimitive({ defaultChecked, disabled, readOnly });
        box.api.setFormDisabled(formDisabled);
        let model = defaultChecked;
        let fieldsetDisabled = formDisabled;
        const blocked = () => disabled || readOnly || fieldsetDisabled;
        for (const op of ops) {
          if (op === "toggle") {
            if (!blocked()) model = !model;
            box.api.toggle();
          } else if (op === "set-true" || op === "set-false") {
            const next = op === "set-true";
            if (!blocked()) model = next;
            box.api.setChecked(next);
          } else if (op === "reset") {
            model = defaultChecked;
            box.api.reset();
          } else {
            fieldsetDisabled = op === "fieldset-on";
            box.api.setFormDisabled(fieldsetDisabled);
          }
          expect(box.api.getChecked()).toBe(model);
        }
        box.dispose();
      },
      { runs: 100 },
    );
  });

  it("bae42afa: the panel and backdrop mark data-open exactly while open, and data-closed otherwise", () => {
    forall(
      gen.record({
        open: gen.bool(),
        modal: gen.bool(),
        steps: gen.array(gen.pick(["open", "close"] as const), 0, 4),
      }),
      ({ open, modal, steps }) => {
        const dialog = dialogPrimitive({ defaultOpen: open, modal });
        const check = () => {
          const isOpen = dialog.api.isOpen();
          const root = dialog.part("root");
          expect(root?.attrs["data-open"]).toBe(isOpen ? "" : undefined);
          expect(root?.attrs["data-closed"]).toBe(isOpen ? undefined : "");
          const backdrop = dialog.part("backdrop");
          if (modal && backdrop !== undefined) {
            expect(backdrop.attrs["data-open"]).toBe(isOpen ? "" : undefined);
            expect(backdrop.attrs["data-closed"]).toBe(isOpen ? undefined : "");
          }
        };
        check();
        for (const step of steps) {
          if (step === "open") dialog.api.open("imperative");
          else dialog.api.close("imperative");
          check();
        }
        dialog.dispose();
      },
      { runs: 100 },
    );
  });

  it("05810c7a: a hover card's panel is never a dialog, and show and close report the reason they were given", () => {
    forall(
      gen.record({
        label: gen.string("ab ", 0, 6),
        closeReason: gen.pick(["escape-key", "focus-out", "imperative"] as const),
      }),
      ({ label, closeReason }) => {
        const calls: Array<[boolean, { reason: string } | undefined]> = [];
        const card = hoverCardPrimitive({
          label,
          canHover: () => true,
          onOpenChange: (open: boolean, details: { reason: string } | undefined) => {
            calls.push([open, details]);
          },
        } as Parameters<typeof hoverCardPrimitive>[0]);
        const root = card.part("root");
        expect(root?.attrs["role"]).not.toBe("dialog");
        expect(root?.attrs["role"]).toBe(label === "" ? undefined : "group");

        vi.useFakeTimers();
        try {
          card.api.show({ reason: "trigger-focus" } as never);
          vi.runOnlyPendingTimers();
          expect(card.api.isOpen()).toBe(true);
          expect(calls[0]?.[0]).toBe(true);
          expect(calls[0]?.[1]).toMatchObject({ reason: "trigger-focus" });

          card.api.close({ reason: closeReason } as never);
          expect(card.api.isOpen()).toBe(false);
          expect(calls[1]?.[0]).toBe(false);
          expect(calls[1]?.[1]).toMatchObject({ reason: closeReason });
        } finally {
          vi.useRealTimers();
        }
        card.dispose();
      },
      { runs: 100 },
    );
  });

  it("a03d769c: a tooltip shown within 400ms of another closing opens at once and is marked instant", () => {
    let clock = 0;
    const spy = vi.spyOn(performance, "now").mockImplementation(() => clock);
    try {
      forall(
        gen.record({ gap: gen.int(0, 900) }),
        ({ gap }) => {
          clock += 2000;
          const first = tooltipPrimitive({ label: "First", canHover: () => true, delayDuration: 0 });
          first.api.show({ reason: "trigger-focus" } as never);
          first.api.close({ reason: "escape-key" } as never);
          clock += gap;
          const second = tooltipPrimitive({ label: "Second", canHover: () => true, delayDuration: 0 });
          second.api.show({ reason: "imperative" } as never);
          const warm = gap < 400;
          expect(second.api.isOpen()).toBe(warm);
          if (warm) {
            expect(second.part("root")?.attrs["data-instant"]).toBe("");
          }
          second.api.close({ reason: "escape-key" } as never);
          first.dispose();
          second.dispose();
        },
        { runs: 60 },
      );
    } finally {
      spy.mockRestore();
    }
  });

  it("cb4806b1: an anchor that stops rendering reports once and leaves the floating element where it was", () => {
    forall(
      gen.record({ x: gen.int(0, 200), again: gen.bool() }),
      ({ x, again }) => {
        const anchor = document.createElement("button");
        const floating = document.createElement("div");
        document.body.append(anchor, floating);
        let box = rectAt(x, 100, 80, 20);
        anchor.getBoundingClientRect = () => box;
        floating.getBoundingClientRect = () => rectAt(0, 0, 100, 50);
        let hidden = 0;
        const binding = positionElement(anchor, floating, {
          placement: "bottom",
          onAnchorHidden: () => {
            hidden += 1;
          },
        });
        const placed = floating.style.transform;
        box = rectAt(x, 100, 0, 0);
        binding.update();
        expect(hidden).toBe(1);
        expect(floating.style.transform).toBe(placed);
        if (again) {
          binding.update();
          expect(hidden).toBe(1);
        }
        box = rectAt(x, 100, 80, 20);
        binding.update();
        box = rectAt(x, 100, 0, 0);
        binding.update();
        expect(hidden).toBe(2);
        binding.destroy();
        document.body.innerHTML = "";
      },
      { runs: 50 },
    );
  });

  it("604d90ab: a popover panel keeps role=dialog exactly while it is open or fading out", () => {
    forall(
      gen.record({ open: gen.bool(), exiting: gen.bool() }),
      ({ open, exiting }) => {
        const pop = popoverPrimitive({ defaultOpen: open });
        if (exiting) pop.api.setPhase("exiting");
        const showing = open || exiting;
        const root = pop.part("root");
        expect(root?.attrs["role"]).toBe(showing ? "dialog" : undefined);
        expect(root?.attrs["inert"]).toBe(exiting ? true : undefined);
        pop.dispose();
      },
      { runs: 50 },
    );
  });

  it("993e3619: the transform lands on the device pixel grid, and the anchor size is published for a stylesheet", () => {
    const saved = Object.getOwnPropertyDescriptor(window, "devicePixelRatio");
    try {
      forall(
        gen.record({
          ratio: gen.pick([1, 1.5, 2, 3] as const),
          ax: gen.float(0, 300),
          ay: gen.float(0, 200),
          aw: gen.float(10, 120),
          ah: gen.float(10, 60),
        }),
        ({ ratio, ax, ay, aw, ah }) => {
          Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: ratio });
          const anchor = document.createElement("button");
          const floating = document.createElement("div");
          document.body.append(anchor, floating);
          anchor.getBoundingClientRect = () => rectAt(ax, ay, aw, ah);
          floating.getBoundingClientRect = () => rectAt(0, 0, 100, 50);
          const binding = positionElement(anchor, floating, { placement: "bottom" });
          const match = /translate\((-?[\d.e-]+)px, (-?[\d.e-]+)px\)/.exec(floating.style.transform);
          expect(match).not.toBeNull();
          for (const value of [match![1]!, match![2]!]) {
            const scaled = Number(value) * ratio;
            expect(Math.abs(scaled - Math.round(scaled))).toBeLessThan(1e-6);
          }
          expect(floating.style.getPropertyValue("--anchor-width")).toBe(`${aw}px`);
          expect(floating.style.getPropertyValue("--anchor-height")).toBe(`${ah}px`);
          binding.destroy();
          document.body.innerHTML = "";
        },
        { runs: 50 },
      );
    } finally {
      if (saved !== undefined) Object.defineProperty(window, "devicePixelRatio", saved);
    }
  });

  it("1db1e9bb: a swipeable drawer's panel leaves its swipe axis to the drawer and names no other axis", () => {
    forall(
      gen.record({
        side: gen.pick(["left", "right", "top", "bottom"] as const),
        swipe: gen.bool(),
        dismissible: gen.bool(),
        size: gen.int(0, 300),
      }),
      ({ side, swipe, dismissible, size }) => {
        const drawer = drawerPrimitive({ open: true, side, size, swipeToDismiss: swipe, dismissible });
        const style = String(drawer.part("root")?.attrs["style"] ?? "");
        const horizontal = side === "left" || side === "right";
        if (swipe && dismissible) {
          expect(style).toContain(`touch-action: ${horizontal ? "pan-y" : "pan-x"}`);
        } else {
          expect(style).not.toContain("touch-action");
        }
        drawer.dispose();
      },
      { runs: 100 },
    );
  });

  it("433de513: an alert dialog never closes on an outside press, and other dialogs close on one only when modal or closeOnOutsidePress allows", () => {
    forall(
      gen.record({
        alert: gen.bool(),
        modal: gen.bool(),
        closeOnOutsidePress: gen.oneOf(gen.constant(undefined), gen.bool()),
      }),
      ({ alert, modal, closeOnOutsidePress }) => {
        const instance = alert
          ? alertDialogPrimitive({ defaultOpen: true })
          : dialogPrimitive({ defaultOpen: true, modal, closeOnOutsidePress });
        const closedByPress = instance.api.dismiss("outside-press");
        const expectClose = !alert && (closeOnOutsidePress ?? modal);
        expect(closedByPress).toBe(expectClose);
        expect(instance.api.isOpen()).toBe(!expectClose);
        instance.dispose();

        if (alert) {
          const escape = alertDialogPrimitive({ defaultOpen: true });
          expect(escape.api.dismiss("escape-key")).toBe(true);
          escape.dispose();
        }
      },
      { runs: 100 },
    );
  });

  it("36fcc40a: the panel is data-dragging while a drag moves it toward the edge, and not once the release settles", () => {
    forall(
      gen.record({
        side: gen.pick(["left", "right", "top", "bottom"] as const),
        distance: gen.int(1, 200),
      }),
      ({ side, distance }) => {
        const drawer = drawerPrimitive({ defaultOpen: true, side, reducedMotion: false, dismissThreshold: 100000 });
        const sign = side === "left" || side === "top" ? -1 : 1;
        const horizontal = side === "left" || side === "right";
        const dx = horizontal ? sign * distance : 0;
        const dy = horizontal ? 0 : sign * distance;
        drawer.api.pointerDown(pointerAt(100, 100, 0));
        drawer.api.pointerMove(pointerAt(100 + dx, 100 + dy, 16));
        expect(drawer.part("root")?.attrs["data-dragging"]).toBe("");
        drawer.api.pointerUp(pointerAt(100 + dx, 100 + dy, 32));
        expect(drawer.part("root")?.attrs["data-dragging"]).toBeUndefined();
        drawer.dispose();
      },
      { runs: 100 },
    );
  });

  it("987709ec: a label press forwards to a non-labelable control that has click and focus, and not to a labelable one", () => {
    const label = document.createElement("label");
    const span = document.createElementNS("http://www.w3.org/2000/svg", "g");
    span.id = "forward-target";
    const input = document.createElement("input");
    input.id = "labelable-target";
    document.body.append(label, span, input);
    const spanClick = vi.fn();
    const spanFocus = vi.fn();
    Object.assign(span, { click: spanClick, focus: spanFocus });
    const inputClick = vi.fn();
    Object.assign(input, { click: inputClick });
    const press = (controlId: string) => {
      const desc = labelParts({ text: "Name", controlId, required: false, disabled: false });
      desc.on!["click"]!({ target: label, preventDefault() {} } as unknown as Event);
    };
    press("forward-target");
    expect(spanClick).toHaveBeenCalledTimes(1);
    expect(spanFocus).toHaveBeenCalledTimes(1);
    press("labelable-target");
    expect(inputClick).not.toHaveBeenCalled();
    document.body.innerHTML = "";
  });

  it("6bc9759f: the drawer handle is a button in the tab order and a press on it names no close request", () => {
    const drawer = drawerPrimitive({ open: true });
    const handle = drawer.part("handle");
    expect(handle?.tag).toBe("button");
    expect(handle?.attrs["tabindex"]).toBeUndefined();
    expect(handle?.on["click"]).toBeUndefined();
    expect(drawer.get().open).toBe(true);
    drawer.dispose();
  });
});
