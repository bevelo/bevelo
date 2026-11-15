// The public surface of @ui-kit/web: the custom-element adapter only.
//
// \`defineElement\` is the whole contract; its types describe the element it
// returns so a consumer does not have to cast to reach \`.instance\`/\`.api\` or
// the prop properties the adapter installs from the schema.

export { defineElement } from "./element";
export type {
  ComponentFactory,
  DefineElementOptions,
  ElementProps,
  UIElement,
  UIElementConstructor,
} from "./element";
