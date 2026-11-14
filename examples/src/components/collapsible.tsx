import { useState } from "react";
import { Collapsible } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "collapsible",
  title: "Collapsible",
  description:
    "One trigger and one panel: the smallest correct disclosure. Use it for a single optional section; a list of them is an accordion, which adds grouping and a shared open policy.",
  spec: "APG: Disclosure",
  keyboard: [
    {
      keys: "Enter",
      does: "Toggles the disclosure from the trigger. The key is prevented so the native button does not also fire a click and toggle twice.",
    },
    {
      keys: "Space",
      does: "Toggles the disclosure from the trigger, with the same prevention as Enter.",
    },
  ],
  notes: [
    "The panel is unmounted while closed: no hidden attribute, no find-in-page hit and nothing for assistive technology to skip. A host that wants to animate the close has to render the panel itself.",
    "open makes the disclosure controlled and wins over the machine. When open is absent the component owns the state, starting from defaultOpen.",
    "A disabled trigger refuses presses and reports nothing through onOpenChange; the panel, if open, stays open. api.setOpen is the host's channel and ignores disabled.",
    "Ids are derived from the id prop, or from a per-instance counter when it is absent: <prefix>-trigger and <prefix>-panel. aria-controls names the panel even while the panel is absent from the DOM.",
    "The panel content is a Child list, not arbitrary React nodes: strings, numbers or description objects. The trigger takes its text from label.",
  ],
  examples: [
    {
      id: "collapsible-basic",
      title: "Basic",
      description:
        "An uncontrolled disclosure, closed at first. Enter, Space or a click on the trigger opens it; the same keys close it again.",
      render() {
        return (
          <Collapsible
            label="Shipping details"
            children={["Orders placed before 15:00 ship the same working day."]}
          />
        );
      },
    },
    {
      id: "collapsible-open",
      title: "Open by default",
      description:
        "defaultOpen mounts the panel on the first render. The id prop fixes the trigger and panel ids instead of leaving them to the instance counter.",
      render() {
        return (
          <Collapsible
            id="release-notes"
            defaultOpen
            label="Release notes"
            children={[
              "1.4: keyboard table for every disclosure.",
              "1.3: ids are stable for the life of the instance.",
            ]}
          />
        );
      },
    },
    {
      id: "collapsible-controlled",
      title: "Controlled",
      description:
        "The host owns open and writes it back from onOpenChange. The extra button opens the same panel from outside the trigger, which is only possible while the host controls the state.",
      render() {
        const [open, setOpen] = useState(false);
        return (
          <div className="stack">
            <Collapsible
              label="Advanced settings"
              open={open}
              onOpenChange={setOpen}
              children={["Region, retry policy and timeout overrides."]}
            />
            <p className="muted" data-log>
              open: {String(open)}
            </p>
            <button type="button" onClick={() => setOpen((current) => !current)}>
              Toggle from the host
            </button>
          </div>
        );
      },
    },
    {
      id: "collapsible-disabled",
      title: "Disabled",
      description:
        "A disabled trigger is a disabled button with aria-disabled, and the machine refuses the transition rather than reporting a change that cannot happen. The second example was open by default and stays open.",
      render() {
        return (
          <div className="stack">
            <Collapsible
              label="Unavailable section"
              disabled
              children={["This content cannot be revealed from the trigger."]}
            />
            <Collapsible
              label="Locked open section"
              defaultOpen
              disabled
              children={["Already open, and the trigger cannot close it."]}
            />
          </div>
        );
      },
    },
  ],
};
