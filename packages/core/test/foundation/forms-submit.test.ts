import { describe, expect, it } from "vite-plus/test";
import { formValueCarrier } from "../../src/foundation/forms";

describe("formValueCarrier", () => {
  it("is null for an unnamed field — nothing submits", () => {
    expect(
      formValueCarrier({ name: "", type: "hidden", slot: "x-input" }),
    ).toBeNull();
  });

  it("a checkbox carrier submits checked state and is concealed", () => {
    expect(
      formValueCarrier({
        name: "agree",
        type: "checkbox",
        value: "yes",
        checked: true,
        slot: "switch-input",
      }),
    ).toEqual({
      type: "checkbox",
      hidden: true,
      "aria-hidden": "true",
      tabindex: -1,
      name: "agree",
      value: "yes",
      checked: true,
      disabled: undefined,
      "data-form-value": "",
      "data-slot": "switch-input",
    });
  });

  it("a hidden carrier omits checked and the hidden attribute", () => {
    const attrs = formValueCarrier({
      name: "amount",
      type: "hidden",
      value: "42",
      slot: "number-input-hidden-input",
    });
    expect(attrs?.type).toBe("hidden");
    expect(attrs?.hidden).toBeUndefined();
    expect(attrs?.checked).toBeUndefined();
    expect(attrs?.value).toBe("42");
  });
});
