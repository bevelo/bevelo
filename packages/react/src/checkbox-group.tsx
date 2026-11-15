import { checkboxGroup } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` is the React idiom; the schema calls the callback `onValueChange`.
 * Both names work; when a host passes both, the React name wins.
 *
 * `items` stays data (`{ id, label, description?, disabled? }`): the group reports
 * the chosen ids, so the rows need no React content. The one content channel the
 * React adapter converts is `children`, which this component does not take.
 */
export const CheckboxGroup = createReactComponent(checkboxGroup, {
  events: { onChange: "onValueChange" },
});

/** Props for `CheckboxGroup`, including the `onChange` alias. */
export type CheckboxGroupProps = PropsOfComponent<typeof CheckboxGroup>;
