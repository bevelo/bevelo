// A date field with an inline calendar panel.
//
// The panel is inline: it renders directly below the field and is not portalled,
// so a host that needs a popover (outside click, overlay stacking, a portal to
// the layer root) gets one from the overlay layer later. Until then this is the
// non-floating variant, and the component says so with role=dialog plus
// aria-modal=false rather than pretending to be a modal.
//
// The panel opens from two controls, because a date field is both a text field
// and a picker: Enter/Space on the field, or a press on the disclosure button
// beside it (date-input's picker affordance, named from the field label).
// Closing puts focus back where the gesture started — the button for a pointer
// open, the field for a keyboard one — so the interaction continues in the
// control the user is already using.
//
// The calendar is not re-rendered here: the panel mounts the real calendar
// component and patches its props as the month, the selection and the bounds
// change, so the grid, its keyboard contract and its roving tabindex have one
// implementation. The field is rendered inline (the date-input component is a
// sibling, not a part) but shares date-input's pure parsing helpers.
//
// @stable — follows semver.

import { addMonths, parseDate, startOfMonth } from "@ui-kit/date";
import { lazyInstanceId } from "../id";
import type { CivilDate, Weekday } from "@ui-kit/date";
import { defineComponent, panelSlot, prop } from "../component";
import type { ResolvedProps, Slots } from "../component";
import type { Description } from "../render";
import { DEFAULT_TODAY, calendar } from "./calendar";
import { dateFieldText, isDateInRange } from "./date-input";

type PickerState = "closed" | "open";

interface PickerEvents {
  open: undefined;
  close: undefined;
}

/** A quick choice in the panel, like "Last 7 days". The host works the dates
 * out; the picker only selects the value it holds. */
interface DatePickerPreset {
  readonly label: string;
  readonly value: CivilDate;
}

/** Wraps any number into the 0..6 weekday the calendar expects. */
function asWeekday(value: number): Weekday {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return (((Math.trunc(value) % 7) + 7) % 7) as Weekday;
}

const datePickerProps = {
  /** Controlled date. When left out, the picker keeps its own copy. */
  value: prop.data<CivilDate>(),
  /** Starting date when uncontrolled. */
  defaultValue: prop.data<CivilDate>(),
  /** Earliest selectable day. */
  min: prop.data<CivilDate>(),
  /** Latest selectable day. */
  max: prop.data<CivilDate>(),
  disabled: prop.boolean(false),
  /** Accessible name of the field and the panel. */
  label: prop.text("Date"),
  /** BCP 47 tag for parsing and for the calendar's weekday names. */
  locale: prop.text("en-US"),
  /** First column of the calendar grid. */
  weekStartsOn: prop.number(0),
  /** What the calendar marks as today; never read from the clock. */
  today: prop.data<CivilDate>(DEFAULT_TODAY),
  /** Called for every calendar day so a host can block dates (bounds always apply). */
  isDateDisabled: prop.fn<(date: CivilDate) => boolean>(),
  /** A format hint shown under the field and referenced by its
   * `aria-describedby`. Empty means no hint element. */
  hint: prop.text(""),
  /** Renders the reference's clear button beside the field. */
  clearable: prop.boolean(false),
  /** Buttons at the bottom of the panel that select a value they hold. */
  presets: prop.list<DatePickerPreset>([]),
  onChange: prop.fn<(date: CivilDate | undefined) => void>().aliasedAs("onValueChange"),
  /** Controlled panel state; leave out for the picker to own it. */
  open: prop.data<boolean>(),
  defaultOpen: prop.boolean(false),
  onOpenChange: prop.fn<(open: boolean) => void>(),
};

type DatePickerResolved = ResolvedProps<typeof datePickerProps>;

export const datePicker = defineComponent({
  name: "date-picker",
  props: datePickerProps,
  setup({ props, scope, signal, machine }) {
    const slots: Slots = {};
    // Only a hint allocates an id, so a picker without one spends no counter.
    const autoId = lazyInstanceId("date-picker");
    const hintId = (): string => `${autoId()}-hint`;
    let field: HTMLInputElement | undefined;
    let pickerButton: HTMLButtonElement | undefined;
    let panelHost: HTMLElement | undefined;
    let child: ReturnType<typeof calendar> | undefined;
    // Which control opened the panel, so closing puts focus back where the
    // gesture started: a pointer user who pressed the picker button should not
    // be dropped into the text field, and a keyboard user who opened from the
    // field should not be sent to the button.
    let openedFrom: "field" | "button" = "field";
    const pickerRef = (element: Element | null): void => {
      pickerButton = element instanceof HTMLButtonElement ? element : undefined;
    };

    const initial = props.peek().value ?? props.peek().defaultValue;
    const internal = signal<CivilDate | undefined>(initial === undefined ? undefined : { ...initial });
    const text = signal(dateFieldText(initial));
    const visibleMonth = signal<CivilDate>(
      startOfMonth(initial ?? props.peek().today ?? DEFAULT_TODAY),
    );
    let synced = dateFieldText(initial);

    const m = machine<PickerState, Record<string, never>, PickerEvents>({
      // A disabled picker starts closed even when a controlled open says
      // otherwise: the veto outranks the prop (bug #31).
      initial:
        !props.peek().disabled &&
        (props.peek().open ?? props.peek().defaultOpen) === true
          ? "open"
          : "closed",
      create: () => ({}),
      states: {
        closed: { on: { open: { to: "open" } } },
        open: { on: { close: { to: "closed" } } },
      },
    });

    const readValue = (): CivilDate | undefined => props.peek().value ?? internal.peek();

    /** Reads both the prop and the graph reactively, for rendering and effects. */
    const isOpenNow = (): boolean => {
      const p = props();
      const machineOpen = m.state() === "open";
      if (p.disabled) {
        return false;
      }
      return p.open ?? machineOpen;
    };

    /** The imperative read: never subscribes the caller. */
    const isOpen = (): boolean => {
      const p = props.peek();
      if (p.disabled) {
        return false;
      }
      return p.open ?? m.state.peek() === "open";
    };

    // A controlled open enters the graph the same way the internal toggle
    // moves it, so api/state agree with the prop (bug #37). A disabled picker
    // refuses to open even when the prop asks, and closes instead.
    scope.effect(() => {
      const p = props();
      if (p.open === undefined) {
        return;
      }
      const shouldOpen = p.open && !p.disabled;
      const nextState: PickerState = shouldOpen ? "open" : "closed";
      if (nextState === m.state.peek()) {
        return;
      }
      m.send(shouldOpen ? "open" : "close", undefined);
    });

    const isInvalid = (): boolean => {
      const p = props.peek();
      const raw = text.peek();
      if (raw.trim() === "") {
        return false;
      }
      const parsed = parseDate(raw, { locale: p.locale });
      if (parsed === undefined) {
        return true;
      }
      return !isDateInRange(parsed, p.min, p.max);
    };

    const focusField = (): void => {
      field?.focus();
    };

    /** Writes a value into the field and reports it when it changed. */
    const writeValue = (next: CivilDate | undefined): void => {
      const p = props.peek();
      const changed = dateFieldText(readValue()) !== dateFieldText(next);
      const copy = next === undefined ? undefined : { ...next };
      text.set(dateFieldText(copy));
      if (p.value === undefined) {
        internal.set(copy);
      }
      if (changed) {
        p.onChange?.(copy);
      }
    };

    /** Parses the typed text; a value outside the bounds is left in place. */
    const commitField = (): void => {
      const p = props.peek();
      if (p.disabled) {
        return;
      }
      const raw = text.peek();
      if (raw.trim() === "") {
        writeValue(undefined);
        return;
      }
      const parsed = parseDate(raw, { locale: p.locale });
      if (parsed === undefined || !isDateInRange(parsed, p.min, p.max)) {
        return;
      }
      writeValue(parsed);
    };

    const disposeChild = (): void => {
      child?.dispose();
      child = undefined;
    };

    const syncChild = (
      p: DatePickerResolved,
      month: CivilDate,
      value: CivilDate | undefined,
    ): void => {
      if (panelHost === undefined) {
        disposeChild();
        return;
      }
      const nextProps = {
        month,
        selected: value,
        today: p.today ?? DEFAULT_TODAY,
        weekStartsOn: asWeekday(p.weekStartsOn),
        locale: p.locale,
        label: p.label === "" ? "Calendar" : `${p.label} calendar`,
        isDateDisabled: (date: CivilDate): boolean =>
          !isDateInRange(date, p.min, p.max) || p.isDateDisabled?.(date) === true,
        onSelect: (date: CivilDate): void => {
          choose(date);
        },
      };
      if (child === undefined) {
        child = calendar(nextProps);
        panelHost.append(child.element);
      } else {
        child.update(nextProps);
      }
    };

    const syncChildNow = (): void => {
      syncChild(props.peek(), visibleMonth.peek(), readValue());
    };

    const setOpen = (next: boolean): void => {
      if (next && props.peek().disabled) {
        return;
      }
      if (isOpen() === next) {
        return;
      }
      m.send(next ? "open" : "close", undefined);
      const p = props.peek();
      // Uncontrolled: the machine is the state, so a refused event is a no-op.
      if (p.open === undefined && (m.state() === "open") !== next) {
        return;
      }
      p.onOpenChange?.(next);
      if (next) {
        const current = readValue();
        if (current !== undefined) {
          visibleMonth.set(startOfMonth(current));
        }
      } else if (openedFrom === "button" && pickerButton?.isConnected) {
        pickerButton.focus();
      } else {
        focusField();
      }
    };

    /** The picker button is the pointer affordance for the panel. */
    const toggleFromButton = (): void => {
      const p = props.peek();
      if (p.disabled) {
        return;
      }
      if (isOpen()) {
        setOpen(false);
        return;
      }
      openedFrom = "button";
      setOpen(true);
    };

    const choose = (date: CivilDate): void => {
      writeValue(date);
      visibleMonth.set(startOfMonth(date));
      // Choosing a day continues in the field, whichever control opened the
      // panel: that is where the value now lives.
      openedFrom = "field";
      setOpen(false);
    };

    const panelRef = (element: Element | null): void => {
      if (element instanceof HTMLElement) {
        panelHost = element.querySelector<HTMLElement>("[data-calendar-host]") ?? undefined;
        syncChildNow();
        return;
      }
      panelHost = undefined;
      disposeChild();
    };

    /** Empties the field and reports the clear. */
    const clearDate = (): void => {
      if (props.peek().disabled) {
        return;
      }
      writeValue(undefined);
      focusField();
    };

    /** Selects a preset's value, then closes like a chosen day does. */
    const choosePreset = (value: CivilDate): void => {
      const p = props.peek();
      if (p.disabled || !isDateInRange(value, p.min, p.max)) {
        return;
      }
      writeValue({ ...value });
      visibleMonth.set(startOfMonth(value));
      openedFrom = "field";
      setOpen(false);
    };

    // Panel chrome is described here; the calendar's own element is appended to
    // the host by panelRef. Patching the host never touches it because the host
    // description has no children of its own.
    const panel = (p: DatePickerResolved): Description => ({
      tag: "div",
      attrs: {
        role: "dialog",
        "aria-modal": "false",
        "aria-label": p.label === "" ? "Choose date" : `${p.label} calendar`,
        "data-calendar-panel": "",
        "data-slot": "date-picker-content",
      },
      ref: panelRef,
      children: [
        {
          tag: "div",
          attrs: { "data-calendar-nav": "" },
          children: [
            {
              tag: "button",
              attrs: {
                type: "button",
                "aria-label": "Previous month",
                "data-slot": "calendar-previous",
              },
              on: {
                click: (event) => {
                  event.preventDefault();
                  visibleMonth.set(addMonths(visibleMonth.peek(), -1));
                },
              },
              children: [
                { tag: "span", attrs: { "aria-hidden": "true" }, children: ["\u2039"] },
              ],
            },
            {
              tag: "button",
              attrs: {
                type: "button",
                "aria-label": "Next month",
                "data-slot": "calendar-next",
              },
              on: {
                click: (event) => {
                  event.preventDefault();
                  visibleMonth.set(addMonths(visibleMonth.peek(), 1));
                },
              },
              children: [
                { tag: "span", attrs: { "aria-hidden": "true" }, children: ["\u203a"] },
              ],
            },
          ],
        },
        { tag: "div", attrs: { "data-calendar-host": "" } },
        // Presets sit under the calendar, as the reference's example writes
        // them. The selected one reflects the value in effect, and one outside
        // the bounds cannot be chosen.
        ...p.presets.map((preset) => {
          const selected =
            readValue() !== undefined &&
            dateFieldText(readValue()) === dateFieldText(preset.value);
          const disabled = !isDateInRange(preset.value, p.min, p.max);
          return {
            tag: "button",
            key: `preset:${dateFieldText(preset.value)}`,
            attrs: {
              type: "button",
              "aria-pressed": selected ? "true" : "false",
              "data-part": "preset",
              "data-slot": "date-picker-preset",
              "data-selected": selected ? "" : undefined,
              disabled: disabled ? true : undefined,
            },
            on: { click: () => choosePreset(preset.value) },
            children: [preset.label],
          };
        }),
        // Slots: the panel's body is the calendar, so the host's parts are a row
        // under it - the reference's presets example writes its presets as the
        // last child of the content. The panel is only rendered while open and
        // its first two children never change, so the slot's index is stable and
        // no key is needed.
        panelSlot(slots, "div"),
      ],
    });

    // A controlled value (or a commit) writes the field only when the date
    // changed, so an unrelated prop update does not discard typed text.
    scope.effect(() => {
      const p = props();
      const value = p.value ?? internal();
      const next = dateFieldText(value);
      if (next === synced) {
        return;
      }
      synced = next;
      text.set(next);
      if (field && field.value !== next) {
        field.value = next;
      }
    });

    scope.effect(() => {
      const next = text();
      if (field && field.value !== next) {
        field.value = next;
      }
    });

    // Keeps the mounted calendar in step with the month, selection and bounds.
    scope.effect(() => {
      const p = props();
      const month = visibleMonth();
      const value = p.value ?? internal();
      if (!isOpenNow()) {
        return;
      }
      syncChild(p, month, value);
    });

    return {
      slots,
      api: {
        /** The date currently in effect. */
        value(): CivilDate | undefined {
          return readValue();
        },
        /** The month the panel is showing. */
        visibleMonth(): CivilDate {
          return visibleMonth.peek();
        },
        /** Whether the panel is currently open. */
        isOpen,
        open() {
          // The imperative open has no trigger; closing returns to the field.
          openedFrom = "field";
          setOpen(true);
        },
        close() {
          setOpen(false);
        },
        focus() {
          field?.focus();
        },
      },
      mount(element) {
        field = element.querySelector("input") ?? undefined;
        if (field) {
          field.value = text.peek();
        }
        return () => {
          disposeChild();
          field = undefined;
          pickerButton = undefined;
          panelHost = undefined;
        };
      },
      view() {
        const p = props();
        const raw = text();
        const invalid = isInvalid();
        const open = isOpenNow();
        const empty = raw === "";

        const fieldDescription: Description = {
          tag: "input",
          attrs: {
            type: "text",
            inputmode: "numeric",
            autocomplete: "off",
            value: raw,
            disabled: p.disabled ? true : undefined,
            "aria-label": p.label,
            "aria-haspopup": "dialog",
            "aria-expanded": open ? "true" : "false",
            "aria-invalid": invalid ? "true" : undefined,
            "aria-describedby": p.hint === "" ? undefined : hintId(),
            "data-invalid": invalid ? "" : undefined,
            "data-slot": "date-picker-input",
          },
          on: {
            input: (event) => {
              if (event.target instanceof HTMLInputElement) {
                text.set(event.target.value);
              }
            },
            keydown: (event) => {
              if (!(event instanceof KeyboardEvent)) {
                return;
              }
              if (event.key === "Enter") {
                event.preventDefault();
                commitField();
                openedFrom = "field";
                setOpen(true);
                return;
              }
              if (event.key === " " || event.key === "Spacebar") {
                event.preventDefault();
                openedFrom = "field";
                setOpen(true);
              }
            },
            blur: () => {
              commitField();
            },
          },
        };

        // The pointer affordance: a disclosure button next to the field that
        // opens and closes the panel. Its name is derived from the field label
        // (like date-input's picker) so several date fields on a page are
        // distinguishable; the panel, which floats or not, is still announced
        // by the field's own aria-haspopup.
        const pickerButtonDescription: Description = {
          tag: "button",
          attrs: {
            type: "button",
            "aria-label": p.label === "" ? "Choose date" : `Choose date, ${p.label}`,
            "aria-haspopup": "dialog",
            "aria-expanded": open ? "true" : "false",
            "data-picker-toggle": "",
            "data-slot": "date-picker-trigger",
            disabled: p.disabled ? true : undefined,
          },
          ref: pickerRef,
          on: {
            click: (event) => {
              event.preventDefault();
              toggleFromButton();
            },
          },
          children: [
            {
              tag: "span",
              attrs: { "aria-hidden": "true", "data-picker-icon": "" },
              children: ["\u25be"],
            },
          ],
        };

        return {
          tag: "div",
          attrs: {
            "data-slot": "date-picker",
            "data-state": open ? "open" : "closed",
            "data-disabled": p.disabled ? "" : undefined,
            "data-invalid": invalid ? "" : undefined,
            "data-empty": empty ? "" : undefined,
          },
          on: {
            keydown: (event) => {
              if (!(event instanceof KeyboardEvent) || event.key !== "Escape") {
                return;
              }
              if (!isOpen()) {
                return;
              }
              event.preventDefault();
              setOpen(false);
            },
          },
          children: [
            fieldDescription,
            p.clearable
              ? {
                  tag: "button",
                  attrs: {
                    type: "button",
                    "aria-label": "Clear date",
                    disabled: p.disabled ? true : undefined,
                    "data-part": "clear",
                    "data-slot": "date-picker-clear",
                    "data-empty": empty ? "" : undefined,
                  },
                  on: {
                    click: (event) => {
                      event.preventDefault();
                      clearDate();
                    },
                  },
                  children: [
                    { tag: "span", attrs: { "aria-hidden": "true" }, children: ["\u00d7"] },
                  ],
                }
              : null,
            pickerButtonDescription,
            p.hint === ""
              ? null
              : {
                  tag: "span",
                  attrs: {
                    id: hintId(),
                    "data-part": "hint",
                    "data-slot": "date-picker-hint",
                  },
                  children: [p.hint],
                },
            open ? panel(p) : null,
          ],
        };
      },
    };
  },
});