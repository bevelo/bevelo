// The public surface of @ui-kit/web: the preset strict elements plus the
// runtime pieces around them. Each element class wraps one primitive, exposes
// the instance and api on a connected host, and carries a static render() for
// server markup.


// The distribution: one class per component plus the runtime that makes them elements.
export {
  UiButtonElement,
  UiInputElement,
  UiSwitchElement,
  UiCheckboxElement,
  UiSliderElement,
  UiSelectElement,
  UiDialogElement,
  UiPopoverElement,
  UiTooltipElement,
  UiTabsElement,
  UiAccordionElement,
  UiMenuElement,
  UiProgressElement,
  UiMeterElement,
  UiAvatarElement,
  UiToggleElement,
  UiTextareaElement,
  UiToastElement,
  UiFieldElement,
  UiSeparatorElement,
  UiSheetElement,
} from "./elements";
export { definePreferencesElements } from "./preferences";
export type { UiPreferencesElement } from "./preferences";
export {
  attributeNameFor,
  coercionForKind,
  codecFor,
  elementBase,
  hasElementRegistry,
  registerElement,
  createReporter,
  detailOf,
  eventNameFor,
  reportEvent,
  adoptServerMarkup,
  renderElementMarkup,
} from "./runtime/index";
export type {
  Codec,
  Coercion,
  HydrationStatus,
  RenderElementOptions,
} from "./runtime/index";

export { StrictVirtualListElement } from "./virtual-list-strict";
export { StrictSortableBoardElement } from "./sortable-board-strict";
