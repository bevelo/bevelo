import { useState } from "react";
import { Tabs } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "tabs",
  title: "Tabs",
  description:
    "A tablist with one panel per tab and a single tab stop. Use it to switch between sibling views in place; the selected value is a value the host can own, while focus is the part the component keeps.",
  spec: "APG: Tabs",
  keyboard: [
    {
      keys: "Enter Space",
      does: "Selects the focused tab. In automatic mode the tab is already selected, so the press changes nothing.",
    },
    {
      keys: "ArrowRight ArrowLeft",
      does: "On a horizontal tablist, moves focus to the next or previous enabled tab, wrapping at the ends. Reversed inside dir=rtl.",
    },
    {
      keys: "ArrowDown ArrowUp",
      does: "On a vertical tablist, moves focus the same way. The horizontal arrows do nothing when the tablist is vertical.",
    },
    { keys: "Home", does: "Moves focus to the first enabled tab." },
    { keys: "End", does: "Moves focus to the last enabled tab." },
  ],
  notes: [
    "The component owns focus, not selection: with value passed it renders the host's value, without it defaultValue, and every gesture reports the next value through onValueChange.",
    "A panel's content is a DOM description tree, not React nodes. JSX inside items[i].content is a type error; describe plain elements there, or render React content outside the tablist.",
    "Every panel is mounted by default and the inactive ones are hidden, so each tab's aria-controls resolves (APG expects the panels to exist). mountAllPanels={false} unmounts the inactive panels for a tablist whose content is expensive, and the reference is then written only for the mounted one.",
    "A controlled value that names no enabled tab leaves nothing selected, rather than quietly falling back. Uncontrolled tabs do fall back to the first enabled tab.",
    "aria-controls is written for every tab even while its panel is unmounted. Ids use id as a prefix, or a counter when the host passes none.",
    "A disabled tab is skipped by the arrows and cannot be activated; disabling the whole tablist removes the tab stop entirely.",
  ],
  examples: [
    {
      id: "tabs-basic",
      title: "Basic",
      description:
        "Uncontrolled tabs with defaultValue. Arrows move and select, Home and End jump to the ends, and the panels follow the selection.",
      render() {
        return (
          <Tabs
            label="Settings"
            defaultValue="account"
            mountAllPanels={false}
            items={[
              {
                value: "account",
                label: "Account",
                content: ["Update your name, email address and profile photo. Your team sees changes right away."],
              },
              {
                value: "password",
                label: "Password",
                content: ["Choose a new password for hollis@example.com. You stay signed in on this device."],
              },
            ]}
          />
        );
      },
    },
    {
      id: "tabs-controlled",
      title: "Controlled",
      description:
        "The host owns the selected value: a press reports the next one, and the button above selects a tab without touching the tablist, which then renders the new selection.",
      render() {
        const [value, setValue] = useState("inbox");
        return (
          <div>
            <div data-slot="controls">
              <button type="button" onClick={() => setValue("sent")}>
                Show Sent Mail
              </button>
            </div>
            <Tabs
              label="Mail"
              value={value}
              onValueChange={setValue}
              indicator
              mountAllPanels={false}
              items={[
                {
                  value: "inbox",
                  label: "Inbox",
                  content: ["3 unread messages from Hollis Grant and Inès Moreau."],
                },
                {
                  value: "drafts",
                  label: "Drafts",
                  content: ["2 drafts, the last one edited yesterday at 4:12 PM."],
                },
                {
                  value: "sent",
                  label: "Sent",
                  content: ["12 messages sent this week, all delivered."],
                },
              ]}
            />
          </div>
        );
      },
    },
    {
      id: "tabs-manual",
      title: "Manual activation",
      description:
        "With activationMode=manual the arrows move focus without selecting, and Enter or Space is what selects.",
      render() {
        return (
          <Tabs
            label="Snippet"
            defaultValue="preview"
            activationMode="manual"
            mountAllPanels={false}
            items={[
              {
                value: "preview",
                label: "Preview",
                content: ["Welcome back, Hollis. You have 3 unread messages."],
              },
              {
                value: "code",
                label: "Code",
                content: [
                  {
                    tag: "div",
                    attrs: { "data-slot": "field" },
                    children: [
                      {
                        tag: "label",
                        attrs: {
                          "data-slot": "field-label",
                          id: "tabs-manual-code-label",
                          for: "tabs-manual-code-input",
                        },
                        children: ["Source"],
                      },
                      {
                        tag: "input",
                        attrs: {
                          "data-slot": "input",
                          "data-filled": "",
                          id: "tabs-manual-code-input",
                          "aria-labelledby": "tabs-manual-code-label",
                          value: '<Welcome name="Hollis" unread={3} />',
                        },
                      },
                    ],
                  },
                ],
              },
            ]}
          />
        );
      },
    },
    {
      id: "tabs-vertical",
      title: "Vertical",
      description:
        "A vertical tablist with the same behaviour on the vertical arrows. The horizontal arrows are ignored, so Left and Right stay available to whatever runs around the tablist.",
      render() {
        return (
          <Tabs
            label="Preferences"
            defaultValue="general"
            orientation="vertical"
            mountAllPanels={false}
            items={[
              {
                value: "general",
                label: "General",
                content: ["Choose your language, time zone and the page you start on."],
              },
              {
                value: "security",
                label: "Security",
                content: ["Manage passkeys, signed-in sessions and recovery codes."],
              },
              {
                value: "integrations",
                label: "Integrations",
                content: ["Connect your calendar and chat apps to get reminders."],
              },
            ]}
          />
        );
      },
    },
    {
      id: "tabs-missing-value",
      title: "Controlled value that names no tab",
      description:
        "A controlled value matching no enabled tab selects nothing: no tab is selected and no panel is shown. The tablist is still reachable, because the first enabled tab carries the tab stop.",
      render() {
        const [value, setValue] = useState("archived");
        return (
          <div className="stack">
            <Tabs
              label="Messages"
              value={value}
              onValueChange={setValue}
              items={[
                {
                  value: "inbox",
                  label: "Inbox",
                  content: ["Back on a tab that exists."],
                },
                {
                  value: "drafts",
                  label: "Drafts",
                  content: ["Two drafts, both unsent for a week."],
                },
              ]}
            />
            <p data-log>host value: {value}</p>
            <button type="button" onClick={() => setValue("inbox")}>
              Point the value at a real tab
            </button>
          </div>
        );
      },
    },
  ],
};
