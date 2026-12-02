// <bevelo-date-picker> — strict custom element: a date field with clear and
// trigger buttons in the host, and a panel portalled to the layer root that
// holds month navigation, a <bevelo-calendar>, the presets and any light-DOM
// children. The panel is positioned against the field while open.
// Form-associated: the date is submitted as `YYYY-MM-DD`.
//
// @experimental — the distribution's shape may change in any minor release.

import { datePickerPrimitive } from "@bevelo/core/primitives/date-picker";
import { positionElement } from "@bevelo/core";
import type { Child, PositionBinding } from "@bevelo/core";
import { defineStrictElement, portalContainerOf, portalled } from "../strict/element";
import { formField } from "../strict/form-value";
import "./calendar";

interface CivilDay {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

interface DatePickerApi {
  choose(date: CivilDay): void;
  visibleMonth(): CivilDay;
  calendarLabel(): string;
  calendarDisabled(date: CivilDay): boolean;
  value(): CivilDay | undefined;
}

const PANEL_STYLE = "position: fixed; left: 0; top: 0;";
const bindings = new WeakMap<HTMLElement, { panel: Element; binding: PositionBinding }>();

function release(host: HTMLElement): void {
  bindings.get(host)?.binding.destroy();
  bindings.delete(host);
}

export const UiDatePickerElement = defineStrictElement(datePickerPrimitive, {
  tag: "bevelo-date-picker",
  form: formField("value", "internal"),
  events: {
    onChange: "bevelo-change",
    onOpenChange: "bevelo-open-change",
  },
  compose: ({ part, slot, instance, options }) => {
    const open = (instance.get() as { open?: boolean }).open === true || (instance.api as { isOpen?(): boolean }).isOpen?.() === true;
    const presets = (options.presets ?? []) as readonly { label: string; value: CivilDay }[];
    const nav = part("panel-nav", [
      part("previous", [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["‹"] }]),
      part("next", [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["›"] }]),
    ]);
    const calendar: Child = open ? { tag: "bevelo-calendar", key: "calendar", attrs: {}, children: [] } : null;
    const rows = presets.map((preset, index) =>
      part("preset", [preset.label], { key: `preset:${preset.label}:${preset.value.year}-${preset.value.month}-${preset.value.day}` }, { index }),
    );
    const panel = part("panel", [nav, part("calendar-host", [calendar]), ...rows, part("panel-content", slot)], { style: PANEL_STYLE });
    const hint = typeof options.hint === "string" ? [options.hint] : [];
    return [
      part("root", [
        part("input"),
        part("clear", [part("clear-icon", ["×"])]),
        part("trigger", [part("trigger-icon", ["▾"])]),
        part("hint", hint),
      ]),
      portalled(panel),
    ];
  },
  afterRender: (host, instance) => {
    const api = instance.api as DatePickerApi;
    const container = portalContainerOf(host);
    const calendar = container?.querySelector("bevelo-calendar") ?? null;
    const panel = container?.firstElementChild ?? null;
    if (calendar === null || panel === null) {
      release(host);
      return;
    }
    const options = instance.options() as { today?: CivilDay };
    const selected = api.value();
    Object.assign(calendar, {
      month: api.visibleMonth(),
      label: api.calendarLabel(),
      isDateDisabled: (date: CivilDay) => api.calendarDisabled(date),
      onSelect: (date: CivilDay) => api.choose(date),
      selected,
      today: options.today,
    });
    const anchor = host.querySelector("input") ?? host.firstElementChild;
    if (anchor === null || bindings.get(host)?.panel === panel) return;
    release(host);
    bindings.set(host, { panel, binding: positionElement(anchor, panel, { placement: "bottom-start", offset: 4 }) });
  },
  bind: (host) => () => release(host),
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-date-picker": InstanceType<typeof UiDatePickerElement>;
  }
}
