// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
// The color picker every implementation renders. Labels, values and order
// are the contract the specs rely on, so change them here and nowhere else.
const colorPickerFixture = {
  label: "Brand color",
  name: "color",
  inputLabel: "Color value",
  swatches: ["#ef4444", "#22c55e", "oklch(0.7 0.2 250)"],
}

// Options a spec can set through the URL: ?default=<color> starts with it,
// ?disabled, ?readonly, and ?cancel cancels every change.
function colorPickerOptions() {
  const params = new URLSearchParams(location.search)
  return {
    defaultValue: params.get("default") ?? "#3b82f6",
    disabled: params.has("disabled"),
    readOnly: params.has("readonly"),
    cancel: params.has("cancel"),
  }
}

export { colorPickerFixture, colorPickerOptions }
