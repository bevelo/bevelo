import { useState } from "react";
import { MentionMenu } from "@ui-kit/react";
import { icon } from "@ui-kit/icons";
import type { MentionItem } from "@ui-kit/core/mention-menu";
import type { ComponentDoc } from "../types";

const people: readonly MentionItem[] = [
  { id: "hollis", label: "Hollis Grant", description: "@hollis" },
  { id: "ines", label: "Ines Moreau", description: "@ines", keywords: ["design"] },
  { id: "kofi", label: "Kofi Mensah", description: "@kofi" },
  { id: "wren", label: "Wren Takahashi", description: "@wren" },
  { id: "tomasz", label: "Tomasz Wojcik", description: "@tomasz", disabled: true },
];

const commands: readonly MentionItem[] = [
  { id: "summarise", label: "Summarise thread", description: "condense the last ten messages" },
  { id: "translate", label: "Translate", description: "into the reader's language" },
  { id: "assign", label: "Assign to", description: "hand the thread to someone" },
  { id: "archive", label: "Archive", description: "file it and close the thread" },
];

const team: readonly MentionItem[] = [
  {
    id: "hollis",
    label: "Hollis Grant",
    description: "Product designer",
    group: "Design",
    icon: icon("user"),
  },
  {
    id: "ines",
    label: "Ines Moreau",
    description: "Design lead",
    group: "Design",
    icon: icon("user"),
  },
  {
    id: "kofi",
    label: "Kofi Mensah",
    description: "Engineer",
    group: "Engineering",
    icon: icon("users"),
  },
  {
    id: "wren",
    label: "Wren Takahashi",
    description: "On leave",
    group: "Engineering",
    icon: icon("users"),
    disabled: true,
  },
];

export const doc: ComponentDoc = {
  name: "mention-menu",
  title: "Mention menu",
  description:
    "A suggestion menu inside a text field: typing a trigger such as @ or / at a word boundary opens a list anchored to the caret, filtering as the user types and inserting the chosen item's text. The field keeps focus while the list is open, and onSelect reports the text after the insertion and the range it replaced.",
  spec: "APG: Combobox (list autocomplete) over a text field",
  keyboard: [
    {
      keys: "@ /",
      does: "Typing the trigger at the start of a word opens the list under the caret; the query runs from the trigger to the caret and never crosses a space.",
    },
    {
      keys: "ArrowDown ArrowUp",
      does: "Move the highlighted row by one enabled row. The move stops at the ends instead of wrapping.",
    },
    {
      keys: "Home End",
      does: "While the list is open: the first or last enabled row. While it is closed they belong to the caret.",
    },
    {
      keys: "Enter",
      does: "Inserts the highlighted row, closes the list and keeps focus in the field.",
    },
    {
      keys: "Tab",
      does: "Inserts the highlighted row without leaving the field. With nothing highlighted, Tab leaves the field and closes the list.",
    },
    {
      keys: "Escape",
      does: "Closes the list without inserting anything, and keeps it closed while the user types on inside the same word.",
    },
    {
      keys: "Space",
      does: "Ends the word, so the list closes; a trigger typed after the space starts a new one.",
    },
  ],
  notes: [
    "The field is a combobox over the listbox the panel renders: aria-expanded, aria-controls and aria-activedescendant are on the field, focus never moves into the list, and a press on a suggestion is prevented from taking focus so the click that follows cannot be preceded by a blur that closes the panel.",
    "The panel is portalled to the layer root and positioned below the caret. A caret has no element, so the component keeps a zero-size marker at the caret's viewport position and lets the positioning engine place the panel against it; the caret's box itself comes from a mirror of the field's text.",
    "onSelect reports the chosen item, the text after the insertion, the range of the text before it that was replaced, and where the caret belongs after it. insert replaces the default insertion (the trigger, the label and a space), which is what a host that mentions ids instead of names uses.",
    "A controlled text is applied when the prop changes rather than after every keystroke: rewriting the field from a stale prop would move the caret to the end, which re-anchors the menu and loses the user's place. A host that rejects a change sets the prop back and the field follows on that commit.",
    "Group headings and the rule between two groups are parts of this component, painted under the reference's data-slot names. The reference's separator is host markup (a part a host writes between items), so the rule here marks the boundary between two groups. An item's description is rendered in the reference's hint slot.",
    "The empty state is a role=status line reading \"No matches\" and is not configurable; the status region next to it is host text for a loading state or a count, and is hidden by the stylesheet while it is empty.",
    "No enter or exit animation is rendered: the panel is absent while closed, so data-starting-style and data-ending-style have nothing to describe. The Vue, Solid and Svelte ports of these variants are not written yet, so those tabs say so.",
  ],
  examples: [
    {
      id: "mention-menu-basic",
      title: "Mentions",
      description:
        "Type @ and a name. The list opens under the caret and filters as the query grows; Enter or a press inserts the name, and the log shows the text after the insertion and the range that was replaced.",
      render() {
        const [log, setLog] = useState("nothing inserted yet");
        return (
          <div className="stack">
            <MentionMenu
              items={people}
              label="Message"
              placeholder="Type @ to mention someone"
              onSelect={(selection) =>
                setLog(
                  "inserted " +
                    selection.item.label +
                    " -> " +
                    selection.text +
                    " (replaced " +
                    selection.range.start +
                    "-" +
                    selection.range.end +
                    ")",
                )
              }
            />
            <p className="muted" data-log>
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "mention-menu-commands",
      title: "Slash commands",
      description:
        "The same component with trigger set to /. The content element carries the trigger it matched, which is what the stylesheet sets the monospace row for, and keywords let a command answer to a word that is not in its label.",
      render() {
        const [log, setLog] = useState("nothing inserted yet");
        return (
          <div className="stack">
            <MentionMenu
              items={commands}
              trigger="/"
              label="Command"
              placeholder="Type / for a command"
              onSelect={(selection) => setLog("ran " + selection.item.label + " -> " + selection.text)}
            />
            <p className="muted" data-log>
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "mention-menu-groups",
      title: "Groups, icons and ids",
      description:
        "Rows are grouped into announced groups with a heading and a rule between them, each row carries an icon and a hint, and insert writes the id instead of the label. The disabled row is visible and skipped by the keyboard.",
      render() {
        const [log, setLog] = useState("nothing inserted yet");
        return (
          <div className="stack">
            <MentionMenu
              items={team}
              label="Assign to"
              placeholder="Type @ and a name"
              status="Only people with access can be assigned"
              insert={(item) => "@" + item.id + " "}
              onSelect={(selection) => setLog("assigned " + selection.item.id + " -> " + selection.text)}
            />
            <p className="muted" data-log>
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "mention-menu-controlled",
      title: "Controlled, and disabled",
      description:
        "text puts the host in charge of the field, which reports every change through onTextChange, insertion included. The second field is disabled: it shows the text, announces the state and never opens the list.",
      render() {
        const [text, setText] = useState("");
        return (
          <div className="stack">
            <MentionMenu
              text={text}
              onTextChange={setText}
              items={people}
              label="Controlled message"
              placeholder="Type @ to mention someone"
            />
            <p className="muted" data-log>
              text: {text === "" ? "(empty)" : text}
            </p>
            <MentionMenu
              disabled
              defaultText="Locked, this message cannot be edited"
              items={people}
              label="Disabled message"
              placeholder="Not editable"
            />
          </div>
        );
      },
    },
  ],
};
