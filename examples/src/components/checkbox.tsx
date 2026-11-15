import { useState } from "react";
import { icon } from "@ui-kit/icons";
import { Checkbox } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "checkbox",
  title: "Checkbox",
  description:
    "A checkbox in one of two host shapes: a native input inside a label, or a button with role=checkbox. The native shape leaves Space, the form value and the change event to the browser; the button shape lets the component own the toggle and its keyboard path, because a button would otherwise toggle on Enter where the checkbox pattern says Space.",
  spec: "APG: Checkbox",
  keyboard: [
    {
      keys: "Space",
      does: "Toggles. On the native shape the browser fires change; on the button shape the component handles the key itself.",
    },
    {
      keys: "Enter",
      does: "Does not toggle either shape: the button shape prevents the key so its default activation cannot turn Enter into a toggle, and the native input has no Enter behaviour in the browser.",
    },
  ],
  notes: [
    "The shape is fixed when the instance is created: renderAsButton draws button[role=checkbox]; anything else draws label > input[type=checkbox]. The runtime replaces an element whose root tag changes, so passing renderAsButton later does not convert one shape into the other.",
    "A present checked makes the checkbox controlled and wins outright. A press still reports the next value through onCheckedChange, but the box only moves when the host writes checked back.",
    "indeterminate is a DOM property, not an attribute. A press from the mixed state becomes checked and clears it; a stylesheet can see the state through data-state=\"indeterminate\" on the root and on the indicator.",
    "disabled on the native shape is the native attribute: no tab stop, no change event. On the button shape the trigger keeps tabindex=-1 with aria-disabled=\"true\", so a disabled checkbox that had focus does not drop focus to the document body.",
    "No ids are owned or generated, and label is the only visible text; there is no way to render arbitrary content inside the label from the props.",
    "required is the native attribute on the input. The button shape only writes data-required: it is not part of a form submission and aria-required is not set.",
  ],
  examples: [
    {
      id: "checkbox-basic",
      title: "Basic",
      description:
        "An uncontrolled checkbox marked checked by default, with onCheckedChange reporting what the box became.",
      render() {
        const [last, setLast] = useState("checked");
        return (
          <div className="stack">
            <Checkbox
              label="Email me a weekly summary"
              defaultChecked
              onCheckedChange={(checked) => setLast(checked ? "checked" : "unchecked")}
            />
            <p className="muted" data-log>
              Last reported: {last}
            </p>
          </div>
        );
      },
    },
    {
      id: "checkbox-controlled",
      title: "Controlled",
      description:
        "checked is owned by the host. The toggle is reported, not applied: the box moves only because the callback writes the new value back.",
      render() {
        const [accepted, setAccepted] = useState(false);
        return (
          <div className="stack">
            <Checkbox
              label="I accept the terms"
              checked={accepted}
              onCheckedChange={setAccepted}
            />
            <p className="muted" data-log>
              accepted: {String(accepted)}
            </p>
          </div>
        );
      },
    },
    {
      id: "checkbox-indeterminate",
      title: "Mixed state",
      description:
        "indeterminate mirrors a parent checkbox whose children are partly selected. The parent reports true from the mixed state; the children report their own values.",
      render() {
        const permissions = ["Read", "Write", "Admin"] as const;
        type Permission = (typeof permissions)[number];
        const [selected, setSelected] = useState<Permission[]>(["Read"]);
        const all = selected.length === permissions.length;
        const mixed = selected.length > 0 && !all;
        return (
          <div className="stack">
            <Checkbox
              label="All permissions"
              checked={all}
              indeterminate={mixed}
              onCheckedChange={(checked) => setSelected(checked ? [...permissions] : [])}
            />
            <div className="stack">
              {permissions.map((permission) => (
                <Checkbox
                  key={permission}
                  label={permission}
                  checked={selected.includes(permission)}
                  onCheckedChange={(checked) =>
                    setSelected((current) =>
                      checked
                        ? [...current, permission]
                        : current.filter((entry) => entry !== permission),
                    )
                  }
                />
              ))}
            </div>
            <p className="muted" data-log>
              {selected.length} of {permissions.length} selected
            </p>
          </div>
        );
      },
    },
    {
      id: "checkbox-disabled",
      title: "Disabled",
      description:
        "The native shape uses the disabled attribute, so the input leaves the tab order and its label is inert. A checked disabled box keeps its state.",
      render() {
        return (
          <div className="stack">
            <Checkbox label="Unavailable option" disabled />
            <Checkbox label="Already agreed" defaultChecked disabled />
          </div>
        );
      },
    },
    {
      id: "checkbox-button-shape",
      title: "Button shape",
      description:
        "renderAsButton draws button[role=checkbox]. Space toggles it and Enter is swallowed; a disabled one has tabindex=-1 and aria-disabled rather than the native disabled attribute.",
      render() {
        const [pinned, setPinned] = useState(false);
        return (
          <div className="stack">
            <Checkbox
              renderAsButton
              label="Pin to top"
              onCheckedChange={setPinned}
            />
            <Checkbox renderAsButton label="Unavailable pin" disabled />
            <p className="muted" data-log>
              pinned: {String(pinned)}
            </p>
          </div>
        );
      },
    },
    {
      id: "checkbox-custom-mark",
      title: "Custom mark: a star",
      description:
        "indicator replaces the tick with the host's content — a star icon here — in one unchecked and one checked box. The mark is aria-hidden inside span[data-indicator], so the label stays the accessible name and the star is never announced; the drawing itself follows the state.",
      render() {
        const [watched, setWatched] = useState(false);
        return (
          <div className="stack">
            <Checkbox
              label="Watch this repository"
              indicator={[icon("star")]}
              checked={watched}
              onCheckedChange={setWatched}
            />
            <Checkbox label="Watch releases" indicator={[icon("star")]} defaultChecked />
            <p className="muted" data-log>
              watching: {String(watched)}
            </p>
            <p className="muted">
              A screen reader reads the label and the checked state, never the star: the mark is
              decoration, and the label is the checkbox's name.
            </p>
          </div>
        );
      },
    },
  ],
};
