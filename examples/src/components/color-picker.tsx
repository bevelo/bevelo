import { useState } from "react";
import { ColorPicker } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "color-picker",
  title: "Color picker",
  description:
    "A trigger showing the current colour and a panel with a saturation/brightness square, a hue strip, a hex field and optional presets. The panel is a non-modal dialog positioned against the trigger and portalled into the layer root, so a clipped ancestor cannot cut it off.",
  spec: "APG: Dialog (non-modal) containing two Slider patterns",
  keyboard: [
    {
      keys: "Enter",
      does: "Opens the panel from the trigger. The key is prevented so the button's native activation cannot fire a second toggle.",
    },
    {
      keys: "ArrowDown",
      does: "Opens the panel from the trigger, with Enter.",
    },
    {
      keys: "ArrowLeft ArrowRight",
      does: "Move saturation by one percent in the square; with Shift, by ten percent.",
    },
    {
      keys: "ArrowUp ArrowDown",
      does: "Move brightness by one percent in the square; with Shift, by ten percent.",
    },
    {
      keys: "ArrowLeft ArrowDown",
      does: "Move hue down by one degree on the hue strip; with Shift, by ten.",
    },
    {
      keys: "ArrowRight ArrowUp",
      does: "Move hue up by one degree on the hue strip; with Shift, by ten.",
    },
    {
      keys: "Home End",
      does: "Jump the hue strip to its far ends: 0 degrees and 360 degrees, which are the same colour.",
    },
    {
      keys: "Escape",
      does: "Closes the panel while it is the top layer, through the platform dismissal stack rather than a local handler.",
    },
  ],
  notes: [
    "The trigger's text is formatColor(value, format), because format is a display choice only. The value the component reports and the data-color attribute are always normalised lowercase hex, with an alpha pair when the colour is translucent.",
    "A present value makes the picker controlled and wins on every render, so the host can refuse a change. Without it the component keeps its own colour, starting from defaultValue.",
    "The panel opens on a click or on Enter/ArrowDown; it is not modal and does not trap focus. Focus moves to the first control in the panel when it opens, but it is not restored to the trigger when the panel closes.",
    "The square and the hue strip are role=slider with aria-valuenow, but the square reports saturation only and puts both numbers in aria-valuetext: a screen reader hears \"Saturation 62%, brightness 80%\" from one two-axis control.",
    "presets are buttons that commit a parsed colour. A preset string parseColor rejects still renders a button with an aria-label of \"Use <value>\" and does nothing when pressed.",
    "The hex field accepts 3, 4, 6 and 8 digit hex, rgb()/rgba() and hsl()/hsla(); half-typed text is ignored rather than rejected, so the field can be edited through incomplete states.",
    "The panel is portalled, so it is outside the host's DOM subtree. Hosts that measure or query it need the layer root, not the picker's parent.",
  ],
  examples: [
    {
      id: "color-picker-basic",
      title: "Basic",
      description:
        "An uncontrolled picker with a starting colour. Every change is reported as normalised hex and written to a log below.",
      render() {
        const [color, setColor] = useState("#3b82f6");
        return (
          <div className="stack">
            <ColorPicker
              label="Accent colour"
              defaultValue="#3b82f6"
              onValueChange={setColor}
            />
            <p className="muted" data-log>
              reported: {color}
            </p>
          </div>
        );
      },
    },
    {
      id: "color-picker-controlled",
      title: "Controlled",
      description:
        "value is the host's. onValueChange reports the candidate, and the swatch follows only because the callback writes it back; the reset button shows the host can also set it from outside.",
      render() {
        const [color, setColor] = useState("#22c55e");
        return (
          <div className="stack">
            <ColorPicker label="Brand colour" value={color} onValueChange={setColor} />
            <p className="muted" data-log>
              value: {color}
            </p>
            <button type="button" onClick={() => setColor("#22c55e")}>
              Reset to green
            </button>
          </div>
        );
      },
    },
    {
      id: "color-picker-formats",
      title: "Formats",
      description:
        "format changes only how the trigger writes the colour out; the value inside the panel is the same in all three. The labels are accessible names only, so the format is shown as text here.",
      render() {
        return (
          <div className="stack">
            <p className="muted">format: hex</p>
            <ColorPicker label="Hex colour" format="hex" defaultValue="#ff6b35" />
            <p className="muted">format: rgb</p>
            <ColorPicker label="RGB colour" format="rgb" defaultValue="#ff6b35" />
            <p className="muted">format: hsl</p>
            <ColorPicker label="HSL colour" format="hsl" defaultValue="#ff6b35" />
          </div>
        );
      },
    },
    {
      id: "color-picker-presets",
      title: "Presets",
      description:
        "presets adds swatch buttons at the bottom of the panel. Choosing one commits its colour through the same path as dragging the square.",
      render() {
        const [chosen, setChosen] = useState("#3b82f6");
        return (
          <div className="stack">
            <ColorPicker
              label="Tag colour"
              defaultValue="#3b82f6"
              presets={["#ef4444", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7"]}
              onValueChange={setChosen}
            />
            <p className="muted" data-log>
              chosen: {chosen}
            </p>
          </div>
        );
      },
    },
    {
      id: "color-picker-disabled",
      title: "Disabled",
      description:
        "A disabled picker cannot open from the trigger or from the api, and the trigger is a disabled button with aria-disabled. The colour is still shown.",
      render() {
        return <ColorPicker label="Locked colour" defaultValue="#64748b" disabled />;
      },
    },
  ],
};
