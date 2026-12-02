// Copyable reference-idiom examples.
//
// Each module is self-contained: it imports from @bevelo/react (and the
// primitive subpath where it needs to own an element) and exports both the
// component the docs render and the entry the examples index lists. A reader can
// copy one file, not a fragment of a demo page.

import { confirmButtonExample } from "./confirm-button";
import { controlledDialogExample } from "./controlled-dialog";
import { controlledSwitchExample } from "./controlled-switch";
import { menuPartsExample } from "./menu-parts";
import { pressButtonExample } from "./press-button";
import { renderAnchorExample } from "./render-anchor";
import { settingsRowExample } from "./settings-row";

/** One copyable example: what it shows and the component to render. */
export interface CompatExample {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly render: () => import("react").ReactNode;
}

/** Every compat example, in the order a reader should meet them. */
export const compatExamples: readonly CompatExample[] = [
  pressButtonExample,
  renderAnchorExample,
  confirmButtonExample,
  controlledSwitchExample,
  controlledDialogExample,
  menuPartsExample,
  settingsRowExample,
];

export { PressButton, pressButtonExample } from "./press-button";
export { SaveLink, renderAnchorExample } from "./render-anchor";
export { ConfirmButton, confirmButtonExample } from "./confirm-button";
export type { ConfirmButtonProps } from "./confirm-button";
export { NotificationSwitch, controlledSwitchExample } from "./controlled-switch";
export { ConfirmDialog, controlledDialogExample } from "./controlled-dialog";
export { EditorMenu, menuPartsExample } from "./menu-parts";
export { SettingsRow, settingsRow, settingsRowExample } from "./settings-row";
