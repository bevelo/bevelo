// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
// What every collapsible implementation renders. Labels and text are the
// contract the specs rely on, so change them here and nowhere else.
const collapsibleFixture = {
  trigger: "Order details",
  content: "Shipped on March 3 from the Lisbon warehouse.",
  // A labelled text field inside the panel, after its content.
  field: "Delivery note",
  // A button inside the panel that closes it.
  close: "Done",
  // A button outside that toggles the panel through a controller.
  controller: "Toggle details",
}

// Options a spec can set through the URL: ?open starts open, ?disabled
// disables it, ?keep-mounted and ?hidden-until-found keep the closed panel,
// and ?cancel=open or ?cancel=close cancels that change.
function collapsibleOptions() {
  const params = new URLSearchParams(location.search)
  return {
    defaultOpen: params.has("open"),
    disabled: params.has("disabled"),
    keepMounted: params.has("keep-mounted"),
    hiddenUntilFound: params.has("hidden-until-found"),
    cancel: params.get("cancel") as "open" | "close" | null,
  }
}

export { collapsibleFixture, collapsibleOptions }
