// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
// The tabs every implementation renders. Labels, values and order are the
// contract the specs rely on, so change them here and nowhere else.
type TabsFixtureTab = {
  value: string
  label: string
  content: string
  disabled?: boolean
  // A labelled text field inside the panel, after its content.
  field?: string
}

const tabsFixture = {
  // The tab list's accessible name.
  label: "Settings",
  defaultValue: "account",
  tabs: [
    {
      value: "account",
      label: "Account",
      content: "Manage your account details.",
    },
    {
      value: "password",
      label: "Password",
      content: "Change your password.",
      field: "Current password",
    },
    {
      value: "billing",
      label: "Billing",
      content: "Billing is managed by your organization.",
      disabled: true,
    },
    {
      value: "notifications",
      label: "Notifications",
      content: "Choose what we email you about.",
    },
  ] satisfies TabsFixtureTab[] as TabsFixtureTab[],
}

// Options a spec can set through the URL: ?default=none, ?keep-mounted,
// ?cancel=<value>, ?activation=automatic|manual and ?orientation.
function tabsOptions() {
  const params = new URLSearchParams(location.search)
  const activation = params.get("activation")
  const orientation = params.get("orientation")
  return {
    defaultValue: params.get("default") === "none" ? undefined : "account",
    mountAllPanels: params.has("keep-mounted"),
    cancel: params.get("cancel"),
    ...(activation && { activationMode: activation as "automatic" | "manual" }),
    ...(orientation && {
      orientation: orientation as "horizontal" | "vertical",
    }),
  }
}

// Indicator options a spec can set through the URL: ?follow-hover follows the
// tab under the pointer.
function indicatorOptions() {
  return {
    followHover: new URLSearchParams(location.search).has("follow-hover"),
  }
}

export { indicatorOptions, tabsFixture, type TabsFixtureTab, tabsOptions }
