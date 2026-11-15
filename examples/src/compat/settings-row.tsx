// One example, two adapters: the props both renderers read.
//
// The same component written once is rendered by the React adapter in the docs
// and by the custom-element adapter in the cross-adapter test. The test does not
// re-state the props, it imports `settingsRow`, so "the same example file" is
// literally the same data: a button and a switch whose accessible tree must not
// depend on which adapter placed the elements.

import { Button, Switch } from "@ui-kit/react";

/**
 * The props of the example, adapter-free.
 *
 * A React host spreads them onto <Button>/<Switch>; the web adapter sets them as
 * properties on the custom elements. Neither shape is baked in here, which is
 * the point: the parity check is about the components, not the adapter's API.
 */
export const settingsRow = {
  save: { label: "Save" },
  notify: { label: "Notifications", checked: true },
} as const;

/** The same row as React content, for the docs and the playground. */
export function SettingsRow() {
  return (
    <div className="row">
      <Button label={settingsRow.save.label} />
      <Switch label={settingsRow.notify.label} checked={settingsRow.notify.checked} />
    </div>
  );
}

export const settingsRowExample = {
  id: "compat-settings-row",
  title: "One example, two adapters",
  description:
    "The same props render through the React adapter and the custom-element adapter; the accessible tree is identical, so a host can switch adapters without changing what a screen reader hears.",
  render: () => <SettingsRow />,
} as const;
