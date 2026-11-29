// The Vue adapter for `DatePicker` on the headless path: the primitive owns
// the text machine and the calendar month; the position binding anchors the
// panel; the nested Calendar is the migrated Vue one; Vue owns the focus
// hand-back (close returns focus to whichever control opened the panel).
//
// @stable — follows semver.

import { defineComponent, ref, h, Fragment, watchPostEffect, onBeforeUnmount, computed } from "vue";
import { datePickerPrimitive, resolvePlacement } from "@ui-kit/core";
import type { CivilDate } from "@ui-kit/date";
import { positionElement } from "@ui-kit/core";
import type { PositionBinding, PositionElementOptions } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";
import { providePortalTarget } from "./portal";
import { Calendar } from "./calendar";

const NO_PRESETS: readonly { label: string; value: CivilDate }[] = [];

export const DatePicker = defineComponent({
  name: "DatePicker",
  inheritAttrs: false,
  props: {
    value: { type: Object, required: false },
    defaultValue: { type: Object, required: false },
    min: { type: Object, required: false },
    max: { type: Object, required: false },
    disabled: { type: Boolean, default: false },
    readOnly: { type: Boolean, default: false },
    name: { type: String, default: "" },
    required: { type: Boolean, default: false },
    label: { type: String, default: "Date" },
    locale: { type: String, default: "en-US" },
    weekStartsOn: { type: Number, default: 0 },
    today: { type: Object, required: false },
    isDateDisabled: { type: Function, required: false },
    hint: { type: String, default: "" },
    clearable: { type: Boolean, default: false },
    presets: { type: Array, required: false },
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, default: false },
    placement: { type: String, required: false },
    offset: { type: Number, required: false },
    side: { type: String, required: false },
    align: { type: String, required: false },
    sideOffset: { type: Number, required: false },
    alignOffset: { type: Number, required: false },
    collisionPadding: { type: [Number, Object], required: false },
    collisionBoundary: { type: [Object, Array], required: false },
    arrow: { type: Function, required: false },
    arrowPadding: { type: Number, required: false },
    container: { type: [Object, Function], required: false },
    id: { type: String, required: false },
  },
  setup(props, { attrs, slots }) {
    const resolved = computed(() =>
      resolvePlacement({
        placement: props.placement as never,
        side: props.side as never,
        align: props.align as never,
        offset: props.offset,
        sideOffset: props.sideOffset,
        alignOffset: props.alignOffset,
        collisionPadding: props.collisionPadding as never,
        collisionBoundary: props.collisionBoundary as never,
        defaultPlacement: "bottom-start",
        defaultOffset: 4,
      }),
    );

    const handle = usePrimitive(datePickerPrimitive, () => ({
      value: props.value,
      defaultValue: props.defaultValue,
      min: props.min,
      max: props.max,
      today: props.today,
      isDateDisabled: props.isDateDisabled,
      open: props.open,
      disabled: props.disabled,
      readOnly: props.readOnly,
      name: props.name,
      required: props.required,
      label: props.label,
      locale: props.locale,
      weekStartsOn: props.weekStartsOn,
      hint: props.hint,
      clearable: props.clearable,
      presets: (props.presets as typeof NO_PRESETS | undefined) ?? NO_PRESETS,
      defaultOpen: props.defaultOpen,
      onChange: attrs["onChange"],
      onValueChange: attrs["onValueChange"],
      onOpenChange: attrs["onOpenChange"],
    }));
    const kernel = handle.api as {
      openedFrom(): string | undefined;
      isOpen(): boolean;
      choose(date: CivilDate): void;
      visibleMonth(): CivilDate;
      calendarLabel(): string;
      calendarDisabled(date: CivilDate): boolean;
      value(): CivilDate | undefined;
    };

    const field = ref<HTMLInputElement | null>(null);
    const trigger = ref<HTMLButtonElement | null>(null);
    const panelNode = ref<HTMLElement | null>(null);

    // Focuses whichever control opened the panel.
    const focusOpener = (): void => {
      if (kernel.openedFrom() === "button") {
        trigger.value?.focus();
      } else {
        field.value?.focus();
      }
    };
    const focusField = (): void => {
      field.value?.focus();
    };
    // The trigger's case: focus comes back only when the press closed the panel.
    const settleFocus = (): void => {
      if (!kernel.isOpen()) {
        focusOpener();
      }
    };
    // A chosen day closes the panel and continues in the field.
    const choose = (date: CivilDate): void => {
      kernel.choose(date);
      field.value?.focus();
    };

    let binding: PositionBinding | null = null;
    watchPostEffect(() => {
      void handle.revision.value;
      const panelOpen = (handle.state as unknown as { open?: boolean }).open === true;
      const panel = panelNode.value;
      const anchor = field.value ?? trigger.value;
      binding?.destroy();
      binding = null;
      if (!panelOpen || panel === null || anchor === null) {
        return;
      }
      const options: PositionElementOptions = {
        placement: resolved.value.placement,
        offset: resolved.value.offset,
        alignOffset: props.alignOffset,
        padding: resolved.value.padding,
        boundary: resolved.value.boundary,
        arrow: props.arrow as never,
        arrowPadding: props.arrowPadding,
      } as PositionElementOptions;
      binding = positionElement(anchor, panel, options);
    });
    onBeforeUnmount(() => {
      binding?.destroy();
      binding = null;
    });

    const containerElement =
      typeof props.container === "function" ? (props.container as () => HTMLElement)() : (props.container as HTMLElement | undefined);
    if (containerElement !== undefined) {
      providePortalTarget(containerElement);
    }

    return () => {
      void handle.revision.value;
      const state = handle.state as unknown as { open?: boolean };
      const panelOpen = state.open === true;

      const fieldNode = renderPart(handle as never, "input", {
        key: "input",
        id: props.id,
        ref: (node: unknown) => {
          field.value = node instanceof HTMLInputElement ? node : null;
        },
      });
      const clearIcon = renderPart(handle as never, "clear-icon", { key: "clear-icon" }, "×");
      const clear = renderPart(handle as never, "clear", { key: "clear", onClick: focusField }, [clearIcon]);
      const triggerIcon = renderPart(handle as never, "trigger-icon", { key: "trigger-icon" }, "▾");
      const triggerNode = renderPart(handle as never, "trigger", {
        key: "trigger",
        ref: (node: unknown) => {
          trigger.value = node instanceof HTMLButtonElement ? node : null;
        },
        onClick: settleFocus,
      }, [triggerIcon]);
      const hintNode = renderPart(handle as never, "hint", { key: "hint" }, props.hint);
      const previous = renderPart(handle as never, "previous", { key: "previous" }, [
        h("span", { "aria-hidden": "true" }, "‹"),
      ]);
      const next = renderPart(handle as never, "next", { key: "next" }, [
        h("span", { "aria-hidden": "true" }, "›"),
      ]);
      const nav = renderPart(handle as never, "panel-nav", { key: "panel-nav" }, [
        h(Fragment, null, [previous, next] as never),
      ]);

      const selectedValue = kernel.value();
      const calendar = panelOpen
        ? h(Calendar, {
            month: kernel.visibleMonth(),
            weekStartsOn: props.weekStartsOn,
            locale: props.locale,
            label: kernel.calendarLabel(),
            isDateDisabled: (date: CivilDate) => kernel.calendarDisabled(date),
            onSelect: choose,
            ...(selectedValue === undefined ? {} : { selected: selectedValue }),
            ...(props.today === undefined ? {} : { today: props.today }),
          })
        : null;
      const calendarHost = renderPart(handle as never, "calendar-host", { key: "calendar-host" },
        calendar === null ? undefined : [calendar as never]);

      const presets = (props.presets as typeof NO_PRESETS | undefined) ?? NO_PRESETS;
      const presetRows = presets.map((preset, index) =>
        renderPart(handle as never, "preset", {
          key: `preset:${preset.label}:${String(preset.value.year)}-${String(preset.value.month)}-${String(preset.value.day)}`,
          onClick: focusField,
        }, preset.label, { index }),
      );

      const slotContent = slots.default?.();
      const panelContent = renderPart(handle as never, "panel-content", { key: "panel-content" }, slotContent as never);
      const panel = renderPart(handle as never, "panel", {
        key: "panel",
        ref: (node: unknown) => {
          panelNode.value = node instanceof HTMLElement ? node : null;
        },
        // The binding writes a viewport transform, so the panel is fixed.
        style: { position: "fixed", left: "0", top: "0" },
      }, [h(Fragment, null, [nav, calendarHost, ...(presetRows as never[]), panelContent] as never)], { portal: true });
      const carrier = renderPart(handle as never, "carrier", { key: "carrier" });

      const host: Record<string, unknown> = {
        // The primitive ran first and called preventDefault when it closed the
        // panel; only then does focus have somewhere to return to.
        onKeydown: (event: KeyboardEvent) => {
          if (event.key === "Escape" && event.defaultPrevented) {
            focusOpener();
          }
        },
      };
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onChange" || key === "onValueChange" || key === "onOpenChange") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [
        h(Fragment, null, [fieldNode, clear, triggerNode, hintNode, panel, carrier] as never),
      ]);
    };
  },
});

/** Props for `DatePicker`. */
export type DatePickerProps = InstanceType<typeof DatePicker>["$props"];
