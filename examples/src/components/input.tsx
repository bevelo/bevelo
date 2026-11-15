import { useRef, useState } from "react";
import { Input } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "input",
  title: "Input",
  description:
    "A single-line text input. The browser already owns typing, selection and the form value; this component adds only the contract around it — mirrored attributes, the ARIA a host would otherwise repeat, Escape-to-clear and Enter-as-a-callback.",
  keyboard: [
    { keys: "Enter", does: "Calls onEnter with the current value and leaves the default alone, so a surrounding form still submits." },
    { keys: "Escape", does: "When clearable and the value is not empty: prevents the default, clears, reports onClear and focuses the input." },
  ],
  notes: [
    "Controlled or not: a present value prop is the truth the input renders, otherwise it keeps its own copy. The DOM is written only when it differs from that value, so a controlled update that changes nothing does not move the caret.",
    "A controlled host that ignores a change sees it snap back: on the input event the value is reported, and the DOM is rewritten from the prop before the rejected character paints.",
    "The root is always a wrapper div and the control is the input inside it, so clearable can be turned on and off after mount: the button appears or disappears inside the same root, which is not replaced, so the input keeps its value and caret. An input cannot contain the clear button, which is why the wrapper exists rather than the control being the root.",
    "The clear button exists only while there is something to clear, and it is disabled on a disabled or readOnly input. The wrapper repeats the input's data-state, data-disabled, data-invalid and data-clearable so a stylesheet can lay out the button beside the control.",
    "Escape clears only when clearable, the value is not empty, and the input is neither disabled nor readOnly; the clear button and Escape both call onClear and put focus back in the input.",
    "Enter calls onEnter with the current value and does not prevent the default, so inside a form it still submits.",
    "label becomes aria-label only — for a visible caption use field (or label) and pass the id and describedBy it hands out. type is one of text, email, password, search, tel, url; autocomplete and inputMode are forwarded verbatim.",
    "The api exposes value(), clear() and focus() through the ref.",
  ],
  examples: [
    {
      id: "input-basic",
      title: "Text with an Enter callback",
      description:
        "Uncontrolled: defaultValue starts it, onValueChange reports every keystroke, and Enter reports the value the host would submit.",
      render() {
        const [log, setLog] = useState("nothing typed yet");
        return (
          <div className="stack">
            <Input
              label="Search"
              type="search"
              placeholder="Type and press Enter"
              defaultValue=""
              autocomplete="off"
              onValueChange={(value) => setLog(value === "" ? "empty" : `"${value}"`)}
              onEnter={(value) => setLog(`submitted "${value}"`)}
            />
            <p className="muted" data-log>
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "input-controlled",
      title: "Controlled, rejecting input",
      description:
        "The host owns the value and accepts digits only. Anything else is reported, refused, and rewritten from the prop before it can paint — the input snaps back rather than showing a character the host did not accept.",
      render() {
        const [value, setValue] = useState("42");
        return (
          <div className="stack">
            <Input
              label="Quantity"
              inputMode="numeric"
              value={value}
              onValueChange={(next) => {
                if (/^\d*$/.test(next)) {
                  setValue(next);
                }
              }}
            />
            <p className="muted" data-log>
              {`value prop "${value}"`}
            </p>
          </div>
        );
      },
    },
    {
      id: "input-clearable",
      title: "Clearable",
      description:
        "clearable adds a clear button while there is something to clear, and Escape does the same: it clears, prevents the default and puts focus back in the input. Both paths report onClear.",
      render() {
        const [log, setLog] = useState("nothing cleared yet");
        return (
          <div className="stack">
            <Input
              label="Nickname"
              defaultValue="ada"
              clearable
              onClear={() => setLog("cleared")}
              onValueChange={(value) => setLog(value === "" ? "empty" : `"${value}"`)}
            />
            <p className="muted" data-log>
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "input-clearable-toggled",
      title: "Clearable, switched on after mount",
      description:
        "The wrapper is the root from the first render, so turning clearable on later does not replace anything: the clear button appears, Escape starts clearing, and the value and caret stay where they were. Turning it off again removes the button and the Escape behaviour.",
      render() {
        const [clearable, setClearable] = useState(false);
        const [log, setLog] = useState("nothing cleared yet");
        return (
          <div className="stack">
            <div className="row">
              <button type="button" onClick={() => setClearable((on) => !on)}>
                clearable: {clearable ? "on" : "off"}
              </button>
            </div>
            <Input
              label="Nickname"
              defaultValue="ada"
              clearable={clearable}
              onClear={() => setLog("cleared by button or Escape")}
              onValueChange={(value) => setLog(value === "" ? "empty" : `"${value}"`)}
            />
            <p className="muted" data-log>
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "input-invalid",
      title: "Invalid, described by a message",
      description:
        "invalid sets aria-invalid and data-invalid for the stylesheet; describedBy points at an error the host renders itself. Neither is owned by the input — a field is what connects them.",
      render() {
        const [value, setValue] = useState("not-an-address");
        const invalid = !value.includes("@");
        return (
          <div className="stack">
            <Input
              label="Contact email"
              type="email"
              value={value}
              invalid={invalid}
              describedBy={invalid ? "contact-email-error" : ""}
              onValueChange={setValue}
            />
            {invalid ? (
              <p className="muted" id="contact-email-error">
                Enter an address containing @.
              </p>
            ) : (
              <p className="muted">Address looks plausible.</p>
            )}
          </div>
        );
      },
    },
  ],
};
