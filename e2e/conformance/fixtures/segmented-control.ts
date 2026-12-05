// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
// The segmented control every implementation renders. Labels, values and
// order are the contract the specs rely on, so change them here and nowhere else.
type SegmentedControlFixtureItem = {
  value: string
  label: string
  disabled?: boolean
}

const segmentedControlFixture = {
  label: "View",
  name: "view",
  items: [
    { value: "list", label: "List" },
    { value: "grid", label: "Grid" },
    { value: "board", label: "Board", disabled: true },
    { value: "calendar", label: "Calendar" },
  ] satisfies SegmentedControlFixtureItem[] as SegmentedControlFixtureItem[],
}

// Options a spec can set through the URL: ?default=<value> (or none for no
// default), ?orientation=vertical, ?disabled, ?follow-hover, and
// ?cancel=<value> cancels the change to that value.
function segmentedControlOptions() {
  const params = new URLSearchParams(location.search)
  const orientation = params.get("orientation")
  const defaultValue = params.get("default") ?? "list"
  return {
    defaultValue: defaultValue === "none" ? undefined : defaultValue,
    disabled: params.has("disabled"),
    cancel: params.get("cancel"),
    ...(orientation !== null && {
      orientation: orientation as "horizontal" | "vertical",
    }),
  }
}

// The indicator's own option, read from the same URL.
function indicatorOptions() {
  return { followHover: new URLSearchParams(location.search).has("follow-hover") }
}

export {
  indicatorOptions,
  segmentedControlFixture,
  segmentedControlOptions,
  type SegmentedControlFixtureItem,
}
