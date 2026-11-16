import { describe, expect, it } from "vite-plus/test";
import { controlState, isEditable } from "../../src/foundation/forms";

describe("controlState", () => {
  it("reports the tri-state a checkbox has", () => {
    expect(controlState("checkbox", { checked: true }).check).toBe("checked");
    expect(controlState("checkbox", {}).check).toBe("unchecked");
    // A partially checked box is mixed even while some of its items are checked.
    const mixed = controlState("checkbox", { checked: true, indeterminate: true });
    expect(mixed.check).toBe("mixed");
    expect(mixed.checked).toBe(true);
    expect(mixed.indeterminate).toBe(true);
    expect(mixed.attributes["aria-checked"]).toBe("mixed");
    expect(mixed.attributes["data-state"]).toBe("mixed");
  });

  it("gives a native input the attributes it has and the state it needs as properties", () => {
    const state = controlState("checkbox", { native: true, checked: true, required: true });
    expect(state.attributes["aria-checked"]).toBe("true");
    expect(state.attributes.required).toBe(true);
    expect(state.attributes.disabled).toBeUndefined();
    // checked and indeterminate are properties on a native input, not attributes.
    expect(state.checked).toBe(true);
    expect(state.indeterminate).toBe(false);
    expect(state.attributes["data-state"]).toBe("checked");
  });

  it("disables natively or through ARIA, depending on the element", () => {
    expect(controlState("checkbox", { native: true, disabled: true }).attributes.disabled).toBe(true);
    const button = controlState("checkbox", { disabled: true });
    expect(button.attributes["aria-disabled"]).toBe("true");
    expect(button.attributes.disabled).toBeUndefined();
    expect(button.attributes["data-disabled"]).toBe("");
    expect(controlState("checkbox", { disabled: true }).disabled).toBe(true);
  });

  it("makes a read-only checkable control reachable, because no native state exists", () => {
    const native = controlState("checkbox", { native: true, readOnly: true });
    // The disabled attribute would take it out of the tab order, so ARIA is the
    // only spelling that keeps it reachable.
    expect(native.attributes.disabled).toBeUndefined();
    expect(native.attributes["aria-disabled"]).toBe("true");
    expect(native.attributes["data-readonly"]).toBe("");
    expect(isEditable(native)).toBe(false);
  });

  it("gives a text control its native read-only and required attributes", () => {
    const native = controlState("textbox", { native: true, readOnly: true, required: true });
    expect(native.attributes.readonly).toBe(true);
    expect(native.attributes.required).toBe(true);
    expect(native.attributes["aria-readonly"]).toBeUndefined();
    const aria = controlState("textbox", { readOnly: true, required: true });
    expect(aria.attributes["aria-readonly"]).toBe("true");
    expect(aria.attributes["aria-required"]).toBe("true");
    expect(aria.attributes.readonly).toBeUndefined();
  });

  it("has no check state for a text control", () => {
    const text = controlState("textbox", { checked: true });
    expect(text.check).toBeUndefined();
    expect(text.checked).toBe(false);
    expect(text.attributes["aria-checked"]).toBeUndefined();
    expect(text.attributes["data-state"]).toBeUndefined();
  });

  it("marks an invalid control for a stylesheet and a screen reader", () => {
    const state = controlState("switch", { invalid: true });
    expect(state.attributes["aria-invalid"]).toBe("true");
    expect(state.attributes["data-invalid"]).toBe("");
    expect(controlState("switch", {}).attributes["aria-invalid"]).toBeUndefined();
  });

  it("is editable unless it is disabled or read-only", () => {
    expect(isEditable(controlState("checkbox", {}))).toBe(true);
    expect(isEditable(controlState("checkbox", { readOnly: true }))).toBe(false);
    expect(isEditable(controlState("checkbox", { disabled: true, readOnly: true }))).toBe(false);
  });
});
