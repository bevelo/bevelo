import { describe, expect, it } from "vite-plus/test";
import { inputHints, INPUT_KINDS } from "../../src/foundation/forms";

describe("inputHints", () => {
  it("knows every kind of field it advertises", () => {
    for (const kind of INPUT_KINDS) {
      const hints = inputHints(kind);
      expect(hints.autocomplete).toBeTypeOf("string");
      expect(hints.inputmode).toBeTypeOf("string");
      expect(hints.spellcheck).toBeTypeOf("boolean");
      expect(hints.autocapitalize).toBeTypeOf("string");
      expect(hints.autocorrect).toBeTypeOf("string");
      expect(hints.enterkeyhint).toBeTypeOf("string");
    }
  });

  it("keeps an email address exactly as typed", () => {
    expect(inputHints("email")).toEqual({
      autocomplete: "email",
      inputmode: "email",
      spellcheck: false,
      autocapitalize: "none",
      autocorrect: "off",
      enterkeyhint: "enter",
    });
  });

  it("raises a numeric keypad for a one-time code and says done", () => {
    const hints = inputHints("one-time-code");
    expect(hints.inputmode).toBe("numeric");
    expect(hints.autocomplete).toBe("one-time-code");
    expect(hints.enterkeyhint).toBe("done");
    expect(hints.autocapitalize).toBe("none");
  });

  it("leaves a search box alone, and spells a message properly", () => {
    expect(inputHints("search").enterkeyhint).toBe("search");
    expect(inputHints("search").autocomplete).toBe("off");
    expect(inputHints("message").enterkeyhint).toBe("send");
    expect(inputHints("message").spellcheck).toBe(true);
    expect(inputHints("message").autocapitalize).toBe("sentences");
  });

  it("allows a host to override the return key and the autofill token", () => {
    const hints = inputHints("email", { enter: "next", autocomplete: "section-blue email" });
    expect(hints.enterkeyhint).toBe("next");
    expect(hints.autocomplete).toBe("section-blue email");
    expect(hints.inputmode).toBe("email");
    // The default case returns the table's own object; an override must not.
    expect(inputHints("email")).toBe(inputHints("email"));
    expect(inputHints("email", { enter: "next" })).not.toBe(inputHints("email"));
  });
});
