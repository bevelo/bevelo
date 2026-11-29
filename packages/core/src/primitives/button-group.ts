// A button group: several buttons as one labelled unit, on the headless kernel.
//
// A group is ARIA and CSS, not behaviour, so the primitive is one slot with three
// attributes and no machine. The name belongs to the group, which is what makes a
// screen reader announce "Text style, group" instead of three unrelated buttons.
//
// It deliberately does not manage focus. Tab reaches every button in DOM order
// and the arrow keys stay the host's business. A roving group (one tab stop,
// arrows inside) is a different component — `toggle-group` — because there the
// item that keeps focus is the selected one, so focus and selection move
// together. Adding keys here would take them away from a host whose buttons do
// their own thing, and a group that announces itself as one control would then be
// lying.
//
// Markup: div[role=group][aria-label][aria-orientation][data-attached].
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import type { AttrValue } from "../description";

export type ButtonGroupOrientation = "horizontal" | "vertical";

export type PrimitiveButtonGroupOptions = {
  /** The group's accessible name, written to aria-label. Empty means none. */
  label?: string;
  /** Layout direction; also the group's aria-orientation. Defaults to horizontal. */
  orientation?: ButtonGroupOrientation;
  /** Shares one border between edges and rounds only the outer corners. Defaults to true. */
  attached?: boolean;
};

/**
 * The render-prop snapshot. A group has no machine, so the shared PrimitiveState
 * fields are their empty values and the group's own facts sit beside them —
 * exactly the shape the React wrapper published before the migration.
 */
export type PrimitiveButtonGroupState = {
  state: undefined;
  disabled: boolean;
  pending: boolean;
  busy: boolean;
  open: boolean;
  pressed: boolean;
  checked: boolean;
  selected: boolean;
  expanded: boolean;
  value: undefined;
  label: string;
  orientation: ButtonGroupOrientation;
  attached: boolean;
};

export type PrimitiveButtonGroupApi = Record<string, never>;

function groupState(options: PrimitiveButtonGroupOptions): PrimitiveButtonGroupState {
  return {
    state: undefined,
    disabled: false,
    pending: false,
    busy: false,
    open: false,
    pressed: false,
    checked: false,
    selected: false,
    expanded: false,
    value: undefined,
    label: options.label ?? "",
    orientation: options.orientation ?? "horizontal",
    attached: options.attached !== false,
  };
}

export const buttonGroupPrimitive = definePrimitive<
  PrimitiveButtonGroupOptions,
  PrimitiveButtonGroupState,
  PrimitiveButtonGroupApi
>({
  name: "button-group",
  defaults: { label: "", orientation: "horizontal", attached: true },
  options: {
    label: "string",
    orientation: "string",
    attached: "boolean",
  },
  state: (options) => groupState(options),
  sync: (options) => ({
    label: options.label ?? "",
    orientation: options.orientation ?? "horizontal",
    attached: options.attached !== false,
  }),
  slots: (_state, _options): Record<
    string,
    SlotDefinition<PrimitiveButtonGroupOptions, PrimitiveButtonGroupState, PrimitiveButtonGroupApi>
  > => ({
    root: {
      tag: "div",
      role: "group",
      state: (current) => ({ ...current }),
      attrs: (current): Record<string, AttrValue> => ({
        role: "group",
        // `aria-label=""` is an empty name rather than a missing one, so it is
        // omitted when empty: the failure stays visible in the DOM instead of
        // being silently papered over.
        "aria-label": current.label === "" ? undefined : current.label,
        "aria-orientation": current.orientation,
        // The stylesheet keys on presence (`[data-attached]`), so `attached={false}`
        // drops the attribute rather than writing "false".
        "data-attached": current.attached ? "" : undefined,
      }),
    },
  }),
});
