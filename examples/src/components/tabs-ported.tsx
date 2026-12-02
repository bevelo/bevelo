// Tabs composed out of a list, tabs and panels.

import { Tabs, TabsList, TabsPanel, TabsTab } from "@bevelo/react/tabs";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "tabs-ported",
  title: "Tabs (composed parts)",
  description:
    "Tabs composed out of a list, tabs and panels, each placed by the host.",
  spec: "APG: Tabs",
  keyboard: [
    { keys: "ArrowRight / ArrowLeft", does: "Moves focus (and selection) along a horizontal tablist." },
    { keys: "ArrowDown / ArrowUp", does: "The same on a vertical tablist." },
    { keys: "Home / End", does: "Moves to the first or last enabled tab." },
    { keys: "Enter Space", does: "Selects the focused tab in manual activation." },
  ],
  notes: [
    "The tabs name themselves: the values the TabsTab parts carry are the component's items, so a composed tablist needs no items prop. Passing items still works and wins, for a tablist whose panel content is a description tree.",
    "Manual activation is set with activationMode; the keyboard table says which keys the component implements.",
    "A disabled tab is skipped by the arrows and refuses a press, because the part's disabled flag becomes the item's.",
  ],
  examples: [
    {
      id: "tabs-ported-basic",
      title: "Basic",
      description:
        "Two tabs over two panels, the account tab selected first.",
      render() {
        return (
          <Tabs defaultValue="account">
            <TabsList aria-label="Settings">
              <TabsTab value="account">Account</TabsTab>
              <TabsTab value="password">Password</TabsTab>
            </TabsList>
            <TabsPanel value="account">
              Update your name, email address and profile photo. Your team sees changes right away.
            </TabsPanel>
            <TabsPanel value="password">
              Choose a new password for hollis@example.com. You stay signed in on this device.
            </TabsPanel>
          </Tabs>
        );
      },
    },
    {
      id: "tabs-ported-disabled",
      title: "Disabled tab",
      description:
        "The third tab is disabled, so the arrows skip it and a press does nothing.",
      render() {
        return (
          <Tabs defaultValue="overview">
            <TabsList aria-label="Dashboard">
              <TabsTab value="overview">Overview</TabsTab>
              <TabsTab value="analytics">Analytics</TabsTab>
              <TabsTab value="reports" disabled>
                Reports
              </TabsTab>
            </TabsList>
            <TabsPanel value="overview">
              Revenue, visitors and sign-ups for the last 30 days.
            </TabsPanel>
            <TabsPanel value="analytics">
              Where your visitors come from and the pages they read most.
            </TabsPanel>
            <TabsPanel value="reports">
              Monthly reports are available on the Pro plan.
            </TabsPanel>
          </Tabs>
        );
      },
    },
  ],
};
