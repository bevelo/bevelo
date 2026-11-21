// The public surface of @ui-kit/web: the custom-element adapter only.
//
// \`defineElement\` is the whole contract; its types describe the element it
// returns so a consumer does not have to cast to reach \`.instance\`/\`.api\` or
// the prop properties the adapter installs from the schema.

export { defineElement } from "./element";
export { adoptParts, restoreParts } from "./parts";
export type { AdoptedPart } from "./parts";
export type {
  ComponentFactory,
  DefineElementOptions,
  ElementProps,
  UIElement,
  UIElementConstructor,
} from "./element";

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
  createChangeQueue,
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
  ChangeQueue,
  HydrationStatus,
  RenderElementOptions,
} from "./runtime/index";
