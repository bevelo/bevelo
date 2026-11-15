import { useState } from "react";
import { Tabs } from "@ui-kit/react";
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
            label="Account"
            defaultValue="profile"
            items={[
              {
                value: "profile",
                label: "Profile",
                content: [
                  { tag: "p", children: ["Your name, email and avatar, shown wherever you comment."] },
                ],
              },
              {
                value: "notifications",
                label: "Notifications",
                content: [
                  { tag: "p", children: ["Digest mail is on; mentions are sent immediately."] },
                ],
              },
              {
                value: "billing",
                label: "Billing",
                content: [
                  { tag: "p", children: ["Three seats are in use."] },
                  {
                    tag: "ul",
                    children: [
                      { tag: "li", children: ["ana@example.com"] },
                      { tag: "li", children: ["bas@example.com"] },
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
      id: "tabs-controlled",
      title: "Controlled",
      description:
        "The host owns the selected value: a press reports the next one, and the button below selects a tab without touching the tablist, which then renders the new selection.",
      render() {
        const [value, setValue] = useState("inbox");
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
                  content: [{ tag: "p", children: ["Four unread messages."] }],
                },
                {
                  value: "drafts",
                  label: "Drafts",
                  content: [{ tag: "p", children: ["Two drafts, both unsent for a week."] }],
                },
                {
                  value: "sent",
                  label: "Sent",
                  content: [{ tag: "p", children: ["Nothing new since Tuesday."] }],
                },
              ]}
            />
            <p data-log>host value: {value}</p>
            <button type="button" onClick={() => setValue("sent")}>
              Select Sent from the host
            </button>
          </div>
        );
      },
    },
    {
      id: "tabs-manual",
      title: "Manual activation",
      description:
        "With activationMode=manual the arrows move focus without selecting, and Enter or Space is what selects. The fourth tab is disabled, so the arrows skip it and pressing it does nothing.",
      render() {
        const [value, setValue] = useState("inbox");
        return (
          <div className="stack">
            <Tabs
              label="Mailboxes"
              activationMode="manual"
              value={value}
              onValueChange={setValue}
              items={[
                {
                  value: "inbox",
                  label: "Inbox",
                  content: [{ tag: "p", children: ["Selected when the host was last told."] }],
                },
                {
                  value: "drafts",
                  label: "Drafts",
                  content: [{ tag: "p", children: ["Arrow here and the panel stays on Inbox until you press Enter."] }],
                },
                {
                  value: "sent",
                  label: "Sent",
                  content: [{ tag: "p", children: ["Nothing new since Tuesday."] }],
                },
                {
                  value: "archive",
                  label: "Archive",
                  disabled: true,
                  content: [{ tag: "p", children: ["Never shown: the tab cannot be selected."] }],
                },
              ]}
            />
            <p data-log>selected: {value}</p>
          </div>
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
            label="Release stages"
            orientation="vertical"
            defaultValue="build"
            items={[
              {
                value: "build",
                label: "Build",
                content: [{ tag: "p", children: ["Passed in 3 minutes 40 seconds."] }],
              },
              {
                value: "test",
                label: "Test",
                content: [{ tag: "p", children: ["Two flaky specs were retried and passed."] }],
              },
              {
                value: "deploy",
                label: "Deploy",
                content: [{ tag: "p", children: ["Waiting for an approver."] }],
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
                  content: [{ tag: "p", children: ["Back on a tab that exists."] }],
                },
                {
                  value: "drafts",
                  label: "Drafts",
                  content: [{ tag: "p", children: ["Two drafts, both unsent for a week."] }],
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
