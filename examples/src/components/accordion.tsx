import { useState } from "react";
import { Accordion } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "accordion",
  title: "Accordion",
  description:
    "A vertical stack of disclosures sharing one open set and one roving tab stop. Use it when several short sections compete for the same space and the reader only needs one or two at a time.",
  spec: "APG: Accordion",
  keyboard: [
    {
      keys: "Enter",
      does: "Toggles the focused trigger; the native click default is prevented so the press is handled once.",
    },
    {
      keys: "Space",
      does: "Toggles the focused trigger, like Enter.",
    },
    {
      keys: "ArrowDown",
      does: "Moves focus to the next enabled trigger. It moves focus only and opens nothing.",
    },
    {
      keys: "ArrowUp",
      does: "Moves focus to the previous enabled trigger.",
    },
    {
      keys: "Home",
      does: "Moves focus to the first enabled trigger.",
    },
    {
      keys: "End",
      does: "Moves focus to the last enabled trigger.",
    },
  ],
  notes: [
    "value makes the open set controlled; defaultValue is the uncontrolled copy. onValueChange reports the next set either way, and in single mode the set is normalised to its first value.",
    "Only one trigger is in the tab order. Arrow movement clamps at the ends instead of wrapping, and disabled items are skipped.",
    "The component generates its own ids from a counter, or uses id as a prefix; triggers and panels are <id>-trigger-<value> and <id>-panel-<value>, so two accordions on one page need different id values.",
    "A trigger is a bare button: the accordion does not wrap triggers in headings, which the APG pattern recommends for landmark navigation.",
    "content is a list of render descriptions, not React nodes. Through the React adapter pass strings (or a description object); a React element is not a Child.",
    "A closed panel is unmounted unless keepMounted is set; keepMounted leaves it in the DOM with hidden, so CSS can animate it.",
  ],
  examples: [
    {
      id: "accordion-basic",
      title: "Basic",
      description:
        "An uncontrolled single accordion with the first section open. Opening another section closes it, because single keeps one value.",
      render() {
        return (
          <Accordion
            id="accordion-basic"
            defaultValue={["shipping"]}
            items={[
              {
                value: "shipping",
                label: "Shipping",
                content: ["Orders leave the warehouse within two working days."],
              },
              {
                value: "returns",
                label: "Returns",
                content: ["Anything unopened can come back within 30 days."],
              },
              {
                value: "support",
                label: "Support",
                content: ["Messages are answered within one working day."],
              },
            ]}
          />
        );
      },
    },
    {
      id: "accordion-multiple",
      title: "Several sections open",
      description:
        "type multiple keeps the whole set, so opening a second section leaves the first one open. Both are open at first render.",
      render() {
        return (
          <Accordion
            id="accordion-multiple"
            type="multiple"
            defaultValue={["shipping", "returns"]}
            items={[
              {
                value: "shipping",
                label: "Shipping",
                content: ["Orders leave the warehouse within two working days."],
              },
              {
                value: "returns",
                label: "Returns",
                content: ["Anything unopened can come back within 30 days."],
              },
              {
                value: "support",
                label: "Support",
                content: ["Messages are answered within one working day."],
              },
            ]}
          />
        );
      },
    },
    {
      id: "accordion-controlled",
      title: "Controlled open set",
      description:
        "value makes the host the owner of the open set. The log follows onValueChange, and the host's own button closes every section, which the component could not do on its own.",
      render() {
        const [open, setOpen] = useState<string[]>(["returns"]);
        return (
          <div className="stack">
            <Accordion
              id="accordion-controlled"
              value={open}
              onValueChange={setOpen}
              items={[
                {
                  value: "shipping",
                  label: "Shipping",
                  content: ["Orders leave the warehouse within two working days."],
                },
                {
                  value: "returns",
                  label: "Returns",
                  content: ["Anything unopened can come back within 30 days."],
                },
                {
                  value: "support",
                  label: "Support",
                  content: ["Messages are answered within one working day."],
                },
              ]}
            />
            <div className="row">
              <button type="button" onClick={() => setOpen([])}>
                Close all
              </button>
              <p data-log>open: {open.length === 0 ? "none" : open.join(", ")}</p>
            </div>
          </div>
        );
      },
    },
    {
      id: "accordion-disabled",
      title: "Disabled item and disabled accordion",
      description:
        "A disabled item cannot be opened, closed or reached with the arrows. The second accordion sets the root disabled prop, which removes every trigger from the tab order.",
      render() {
        return (
          <div className="stack">
            <Accordion
              id="accordion-item-disabled"
              items={[
                { value: "account", label: "Account", content: ["Name, email and password."] },
                {
                  value: "audit",
                  label: "Audit log (disabled)",
                  disabled: true,
                  content: ["Only an owner can read this."],
                },
                { value: "billing", label: "Billing", content: ["Invoices and payment methods."] },
              ]}
            />
            <Accordion
              id="accordion-root-disabled"
              disabled
              defaultValue={["one"]}
              items={[
                { value: "one", label: "Section one", content: ["The whole accordion is off."] },
                { value: "two", label: "Section two", content: ["Nothing here can be opened."] },
              ]}
            />
          </div>
        );
      },
    },
    {
      id: "accordion-keep-mounted",
      title: "Panel kept in the DOM",
      description:
        "keepMounted leaves closed panels in the document with the hidden attribute, which is what CSS needs to animate height; collapsible false keeps the last open section from being closed again.",
      render() {
        return (
          <Accordion
            id="accordion-keep-mounted"
            keepMounted
            collapsible={false}
            defaultValue={["draft"]}
            items={[
              {
                value: "draft",
                label: "Draft",
                content: ["This section cannot be closed: pressing its trigger does nothing."],
              },
              {
                value: "published",
                label: "Published",
                content: ["Closed panels stay mounted while this one opens."],
              },
            ]}
          />
        );
      },
    },
  ],
};
