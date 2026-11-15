// A date field with an inline calendar panel.
//
// The panel is inline: it renders directly below the field and is not portalled,
// so a host that needs a popover (outside click, overlay stacking, a portal to
// the layer root) gets one from the overlay layer later. Until then this is the
// non-floating variant, and the component says so with role=dialog plus
// aria-modal=false rather than pretending to be a modal.
//
// The calendar is not re-rendered here: the panel mounts the real calendar
// component and patches its props as the month, the selection and the bounds
// change, so the grid, its keyboard contract and its roving tabindex have one
// implementation. The field is rendered inline (the date-input component is a
// sibling, not a part) but shares date-input's pure parsing helpers.

import { addMonths, parseDate, startOfMonth } from "@ui-kit/date";
import type { CivilDate, Weekday } from "@ui-kit/date";
import { defineComponent, prop } from "../component";
import type { ResolvedProps } from "../component";
import type { Description } from "../render";
import { DEFAULT_TODAY, calendar } from "./calendar";
import { dateFieldText, isDateInRange } from "./date-input";

type PickerState = "closed" | "open";

interface PickerEvents {
  open: undefined;
  close: undefined;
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
  onValueChange: prop.fn<(date: CivilDate | undefined) => void>(),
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
    let field: HTMLInputElement | undefined;
    let panelHost: HTMLElement | undefined;
    let child: ReturnType<typeof calendar> | undefined;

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
        p.onValueChange?.(copy);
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
      } else {
        focusField();
      }
    };

    const choose = (date: CivilDate): void => {
      writeValue(date);
      visibleMonth.set(startOfMonth(date));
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
      },
      ref: panelRef,
      children: [
        {
          tag: "div",
          attrs: { "data-calendar-nav": "" },
          children: [
            {
              tag: "button",
              attrs: { type: "button", "aria-label": "Previous month" },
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
              attrs: { type: "button", "aria-label": "Next month" },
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
            "data-invalid": invalid ? "" : undefined,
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
                setOpen(true);
                return;
              }
              if (event.key === " " || event.key === "Spacebar") {
                event.preventDefault();
                setOpen(true);
              }
            },
            blur: () => {
              commitField();
            },
          },
        };

        return {
          tag: "div",
          attrs: {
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
          children: [fieldDescription, open ? panel(p) : null],
        };
      },
    };
  },
});