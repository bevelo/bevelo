import { useState } from "react";
import { icon } from "@bevelo/icons";
import { Button, Radio } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "radio",
  title: "Radio group",
  description:
    "One choice out of a short list, as a single labelled radiogroup. Arrows move focus and choose at the same time, Home and End move focus without choosing, and the group keeps one tab stop however many radios it holds.",
  keyboard: [
    {
      keys: "Tab",
      does: "Enters the group at the checked radio, or at the first enabled one when nothing is checked.",
    },
    {
      keys: "ArrowDown",
      does: "In a vertical group, moves to the next enabled radio and selects it; wraps at the end unless loop is false.",
    },
    {
      keys: "ArrowUp",
      does: "In a vertical group, moves to the previous enabled radio and selects it.",
    },
    {
      keys: "ArrowRight",
      does: "In a horizontal group, moves forward and selects; in a right-to-left subtree the horizontal arrows swap, so this is the backward key there.",
    },
    {
      keys: "ArrowLeft",
      does: "In a horizontal group, moves backward and selects, swapped in a right-to-left subtree.",
    },
    {
      keys: "Home",
      does: "Moves focus to the first enabled radio without selecting it, as the APG radio pattern asks.",
    },
    { keys: "End", does: "Moves focus to the last enabled radio without selecting it." },
    { keys: "Space", does: "Selects the radio that currently has focus." },
  ],
  notes: [
    "value makes the group controlled; defaultValue only seeds the uncontrolled copy. A controlled host that ignores onValueChange keeps its own selection, and the click is undone.",
    "Arrows choose as they move, while Home and End only move focus — the difference is deliberate: a user can look at the last option without committing to it.",
    "The group is one tab stop. Its position is the radio the user moved to, else the selection, else the first enabled radio, so a group with nothing selected is still reachable.",
    "disabled on the group marks it aria-disabled and takes every radio out of the tab order; disabled on an item skips that radio in movement, focus and clicks.",
    "loop defaults to true, so the arrows wrap; with loop off they stop at the ends.",
    "Enter is deliberately not handled: Space is the activation key of the radio pattern.",
    "The tabindex is rendered from state rather than written by the roving engine, so it survives re-renders; the group carries data-orientation for the stylesheet.",
  ],
  examples: [
    {
      id: "radio-basic",
      title: "Basic",
      description:
        "An uncontrolled vertical group that starts on Standard. The log shows each change; ArrowUp and ArrowDown walk the list and wrap at the ends.",
      render() {
        const [log, setLog] = useState("Standard is selected at the start");
        return (
          <div className="stack">
            <Radio
              label="Plan"
              defaultValue="standard"
              onValueChange={(next) => {
                setLog("last change: " + next);
              }}
              items={[
                { value: "free", label: "Free" },
                { value: "standard", label: "Standard" },
                { value: "pro", label: "Pro" },
              ]}
            />
            <p data-log>{log}</p>
          </div>
        );
      },
    },
    {
      id: "radio-controlled",
      title: "Controlled",
      description:
        "The host owns the selection, so it can also clear it from outside. Clearing leaves no radio checked, and the group still has exactly one tab stop on its first enabled radio.",
      render() {
        const [value, setValue] = useState("free");
        return (
          <div className="stack">
            <Radio
              label="Plan"
              value={value}
              onValueChange={setValue}
              items={[
                { value: "free", label: "Free" },
                { value: "standard", label: "Standard" },
                { value: "pro", label: "Pro" },
              ]}
            />
            <div className="row">
              <Button
                label="Clear selection"
                onPress={() => {
                  setValue("");
                }}
              />
            </div>
            <p data-log>{value === "" ? "nothing selected" : "selected: " + value}</p>
          </div>
        );
      },
    },
    {
      id: "radio-horizontal",
      title: "Horizontal",
      description:
        "orientation=horizontal makes the left and right arrows the moving pair and ignores up and down. The tab stop still enters at the checked radio.",
      render() {
        const [value, setValue] = useState("m");
        return (
          <div className="stack">
            <Radio
              label="T-shirt size"
              orientation="horizontal"
              value={value}
              onValueChange={setValue}
              items={[
                { value: "s", label: "Small" },
                { value: "m", label: "Medium" },
                { value: "l", label: "Large" },
                { value: "xl", label: "Extra large" },
              ]}
            />
            <p data-log>selected: {value}</p>
          </div>
        );
      },
    },
    {
      id: "radio-disabled",
      title: "Disabled radios and a disabled group",
      description:
        "The first group has one unavailable choice: arrows skip it, a click on it does nothing, and the tab order never lands on it. The second group is disabled as a whole.",
      render() {
        return (
          <div className="stack">
            <Radio
              label="Delivery"
              defaultValue="standard"
              items={[
                { value: "standard", label: "Standard, 3 to 5 days" },
                { value: "express", label: "Express, next day" },
                { value: "pickup", label: "Collection", disabled: true },
              ]}
            />
            <Radio
              label="Payment method"
              disabled
              defaultValue="card"
              items={[
                { value: "card", label: "Card" },
                { value: "invoice", label: "Invoice" },
              ]}
            />
            <p className="muted">
              A disabled item is skipped by movement and clicks; a disabled group is aria-disabled
              and has no tab stop at all.
            </p>
          </div>
        );
      },
    },
    {
      id: "radio-rtl",
      title: "Right to left",
      description:
        "Inside dir=rtl a horizontal group follows the reading direction: ArrowLeft moves forward, ArrowRight moves back, and the layout puts the first radio on the right.",
      render() {
        const [value, setValue] = useState("standard");
        return (
          <div dir="rtl" className="stack">
            <Radio
              label="Plan"
              orientation="horizontal"
              value={value}
              onValueChange={setValue}
              items={[
                { value: "free", label: "Free" },
                { value: "standard", label: "Standard" },
                { value: "pro", label: "Pro" },
              ]}
            />
            <p data-log>selected: {value}</p>
          </div>
        );
      },
    },
    {
      id: "radio-custom-marks",
      title: "Custom marks and item icons",
      description:
        "indicator replaces the drawn circle for every radio in the group with the host's content, and an item's icon renders before its label. Both slots are aria-hidden, so the labels still name their radios: the mark never speaks, and each radio is read once.",
      render() {
        const [value, setValue] = useState("light");
        return (
          <div className="stack">
            <Radio
              label="Theme"
              value={value}
              onValueChange={setValue}
              indicator={[icon("check")]}
              items={[
                { value: "light", label: "Light", icon: [icon("sun")] },
                { value: "dark", label: "Dark", icon: [icon("moon")] },
                { value: "system", label: "System", icon: [icon("monitor")] },
              ]}
            />
            <p className="muted" data-log>
              selected: {value}
            </p>
            <p className="muted">
              The check is the group's mark; the sun, moon and monitor are each item's icon. Both
              are aria-hidden, so Light, Dark and System remain the accessible names.
            </p>
          </div>
        );
      },
    },
  ],
};
