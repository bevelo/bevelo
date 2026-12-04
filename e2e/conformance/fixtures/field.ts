// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
// What every field-radios fixture renders: a Field labelled "Size" around a
// radio group, with each radio in a Field of its own with a label, between
// the buttons Before and After. A last button disables the first radio, or
// enables it again.
const fieldRadiosFixture = {
  label: "Size",
  name: "size",
  sizes: [
    { value: "small", label: "Small" },
    { value: "medium", label: "Medium" },
    { value: "large", label: "Large" },
  ],
  disableFirst: "Disable Small",
}

// With `?disabled-field`, the Field around the first radio is disabled.
function fieldRadiosOptions() {
  const params = new URLSearchParams(location.search)
  return { disabledField: params.has("disabled-field") }
}

export { fieldRadiosFixture, fieldRadiosOptions }
