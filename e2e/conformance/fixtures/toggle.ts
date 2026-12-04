// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
// What every Toggle, Toggle Group, Button and Separator fixture renders.
// Labels, values and order are the contract the specs rely on, so change them
// here and nowhere else.
type ToggleFixtureItem = { value: string; label: string; disabled?: boolean }

const toggleFixture = {
  // A toggle on its own, named by its text.
  toggle: { value: "bookmark", label: "Bookmark" },
  // One pressed at a time.
  alignment: {
    name: "alignment",
    label: "Text alignment",
    defaultValue: ["left"],
    items: [
      { value: "left", label: "Left" },
      { value: "center", label: "Center" },
      { value: "right", label: "Right" },
    ] satisfies ToggleFixtureItem[] as ToggleFixtureItem[],
  },
  // Any number pressed, with one disabled toggle.
  formatting: {
    name: "formatting",
    label: "Text formatting",
    defaultValue: ["bold"],
    items: [
      { value: "bold", label: "Bold" },
      { value: "italic", label: "Italic" },
      { value: "underline", label: "Underline" },
      { value: "strikethrough", label: "Strikethrough", disabled: true },
    ] satisfies ToggleFixtureItem[] as ToggleFixtureItem[],
  },
  // Buttons, by their text. "Submit" returns a Promise that "Finish saving"
  // resolves, and "Publish" one that "Finish publishing" resolves or "Fail
  // publishing" rejects.
  form: { label: "Profile", field: "Name", defaultName: "Ada" },
  docs: { label: "Docs", href: "#docs" },
  changelog: { label: "Changelog", href: "#changelog" },
}

// What the "Last action" status says after a change.
const toggleAction = {
  toggle: (pressed: boolean) => `bookmark: ${pressed ? "on" : "off"}`,
  group: (name: string, value: string[]) =>
    `${name}: ${value.join(", ") || "none"}`,
}

// Options a spec can set through the URL: ?orientation, ?deselectable=false,
// ?loop=false, ?disabled (the formatting group), ?pressed (the lone toggle),
// ?alignment=<value> and ?cancel=<value>.
function toggleOptions() {
  const params = new URLSearchParams(location.search)
  const orientation = params.get("orientation")
  return {
    orientation: (orientation ?? undefined) as
      "horizontal" | "vertical" | undefined,
    deselectable: params.get("deselectable") !== "false",
    loop: params.get("loop") !== "false",
    disabled: params.has("disabled"),
    defaultPressed: params.has("pressed"),
    alignment: params.get("alignment"),
    cancel: params.get("cancel"),
  }
}

// The value a toggle group change touches: the one added or removed.
function changedValue(before: readonly string[], after: readonly string[]) {
  return (
    after.find((value) => !before.includes(value)) ??
    before.find((value) => !after.includes(value)) ??
    null
  )
}

export {
  changedValue,
  toggleAction,
  toggleFixture,
  toggleOptions,
  type ToggleFixtureItem,
}
