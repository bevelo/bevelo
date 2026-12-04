import { describe, expect, it } from "vite-plus/test";
import { fieldPrimitive } from "../src/primitives/field";
import { fieldLinks } from "../src/primitives/field-links";

// Which elements inside a field its label names, and what an element's own
// name or description keeps.

describe("fieldLinks", () => {
  const field = fieldPrimitive({ id: "volume", hint: "Hint" }).api;

  it("names and describes a control role or a native text control", () => {
    for (const [tag, attrs] of [
      ["div", { role: "slider" }],
      ["div", { role: "listbox" }],
      ["div", { role: "radiogroup" }],
      ["div", { role: "group" }],
      ["input", { role: "spinbutton" }],
      ["textarea", {}],
      ["select", {}],
      ["input", {}],
      ["input", { type: "email" }],
    ] as const) {
      expect(fieldLinks(tag, attrs, field)).toEqual({
        "aria-labelledby": "volume-label",
        "aria-describedby": "volume-hint",
      });
    }
  });

  it("leaves options, buttons, hidden carriers and self-labelled inputs alone", () => {
    for (const [tag, attrs] of [
      ["div", { role: "option" }],
      ["button", {}],
      ["div", { role: "radio" }],
      ["input", { type: "hidden" }],
      ["input", { type: "checkbox" }],
      ["div", {}],
      ["div", { role: "slider", "aria-hidden": "true" }],
      ["input", { hidden: true }],
    ] as const) {
      expect(fieldLinks(tag, attrs, field)).toEqual({});
    }
  });

  it("keeps an element's own name, and adds the field's description to its own", () => {
    expect(fieldLinks("div", { role: "slider", "aria-label": "Master" }, field)).toEqual({
      "aria-describedby": "volume-hint",
    });
    expect(fieldLinks("div", { role: "slider", "aria-labelledby": "other" }, field)).toEqual({
      "aria-describedby": "volume-hint",
    });
    expect(fieldLinks("div", { role: "slider", "aria-describedby": "mine" }, field)).toEqual({
      "aria-labelledby": "volume-label",
      "aria-describedby": "mine volume-hint",
    });
    expect(fieldLinks("div", { role: "slider", "aria-describedby": "volume-hint" }, field)).toEqual({
      "aria-labelledby": "volume-label",
    });
  });

  it("describes nothing when the field has no hint or error", () => {
    const bare = fieldPrimitive({ id: "bare" }).api;
    expect(fieldLinks("div", { role: "slider" }, bare)).toEqual({ "aria-labelledby": "bare-label" });
  });
});
