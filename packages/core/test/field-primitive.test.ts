import { describe, expect, it, vi } from "vite-plus/test";
import { fieldPrimitive } from "../src/primitives/field";

// A field's contract without a view: the ids, the parts' attributes, the
// caption's disabled guard, and the two shapes (div and fieldset).

describe("field primitive ids", () => {
  it("derives every id from the id prop", () => {
    const field = fieldPrimitive({ id: "email", hint: "Hint", error: "Bad" });
    expect(field.api.controlId()).toBe("email");
    expect(field.api.labelId()).toBe("email-label");
    expect(field.api.describedBy()).toBe("email-hint email-error");
    expect(field.part("label")?.attrs["for"]).toBe("email");
    expect(field.part("label")?.attrs["id"]).toBe("email-label");
    expect(field.part("description")?.attrs["id"]).toBe("email-hint");
    expect(field.part("error")?.attrs["id"]).toBe("email-error");
    field.dispose();
  });

  it("uses the adapter's seed when there is no id", () => {
    const first = fieldPrimitive({ idSeed: "r0", label: "One" });
    const second = fieldPrimitive({ idSeed: "r1", label: "Two" });
    expect(first.api.controlId()).toBe("ui-field-r0");
    expect(second.api.controlId()).toBe("ui-field-r1");
    expect(first.api.controlId()).not.toBe(second.api.controlId());
    first.dispose();
    second.dispose();
  });

  it("falls back to a creation counter, unique per instance", () => {
    const first = fieldPrimitive({ label: "One" });
    const second = fieldPrimitive({ label: "Two" });
    expect(first.api.controlId()).not.toBe(second.api.controlId());
    expect(first.api.controlId().startsWith("ui-field-")).toBe(true);
    first.dispose();
    second.dispose();
  });

  it("describes only the messages it has", () => {
    const hintOnly = fieldPrimitive({ id: "a", hint: "Hint" });
    expect(hintOnly.api.describedBy()).toBe("a-hint");
    const neither = fieldPrimitive({ id: "b" });
    expect(neither.api.describedBy()).toBe("");
    hintOnly.dispose();
    neither.dispose();
  });
});

describe("field primitive parts", () => {
  it("marks the root with the state attributes only when set", () => {
    const plain = fieldPrimitive({});
    expect(plain.part("root")?.attrs["data-slot"]).toBe("field");
    for (const name of ["data-disabled", "data-invalid", "data-required", "data-set"]) {
      expect(plain.part("root")?.attrs[name]).toBeUndefined();
    }
    plain.dispose();

    const flagged = fieldPrimitive({
      disabled: true,
      invalid: true,
      required: true,
      items: ["a"],
    });
    expect(flagged.part("root")?.attrs["data-disabled"]).toBe("");
    expect(flagged.part("root")?.attrs["data-invalid"]).toBe("");
    expect(flagged.part("root")?.attrs["data-required"]).toBe("");
    expect(flagged.part("root")?.attrs["data-set"]).toBe("");
    flagged.dispose();
  });

  it("marks data-valid only while not invalid", () => {
    const valid = fieldPrimitive({ valid: true });
    expect(valid.part("root")?.attrs["data-valid"]).toBe("");
    valid.dispose();
    const both = fieldPrimitive({ valid: true, invalid: true });
    expect(both.part("root")?.attrs["data-valid"]).toBeUndefined();
    both.dispose();
  });

  it("exposes the caption, the messages and the set with their slots", () => {
    const field = fieldPrimitive({ id: "brand", label: "Brand", hint: "Hint", error: "Bad" });
    expect(field.part("label")?.tag).toBe("label");
    expect(field.part("label")?.attrs["data-slot"]).toBe("field-label");
    expect(field.part("label")?.attrs["data-part"]).toBe("label");
    expect(field.part("label")?.state).toEqual({ text: "Brand", required: false, disabled: false });
    expect(field.part("description")?.attrs["data-slot"]).toBe("field-description");
    expect(field.part("description")?.attrs["data-part"]).toBe("description");
    expect(field.part("error")?.attrs["data-slot"]).toBe("field-error");
    expect(field.part("error")?.attrs["data-part"]).toBe("error");
    expect(field.part("set")).toBeUndefined();
    expect(field.part("legend")).toBeUndefined();
    expect(field.part("group")).toBeUndefined();
    field.dispose();
  });

  it("renders the set shape from items", () => {
    const field = fieldPrimitive({
      id: "tags",
      label: "Tags",
      hint: "Pick some",
      required: true,
      disabled: true,
      items: ["one", "two"],
    });
    expect(field.part("set")?.tag).toBe("fieldset");
    expect(field.part("set")?.attrs["data-slot"]).toBe("field-set");
    expect(field.part("set")?.attrs["disabled"]).toBe(true);
    expect(field.part("set")?.attrs["aria-describedby"]).toBe("tags-hint");
    expect(field.part("legend")?.tag).toBe("legend");
    expect(field.part("legend")?.attrs["id"]).toBe("tags-label");
    expect(field.part("legend")?.attrs["data-required"]).toBe("");
    expect(field.part("group")?.attrs["data-slot"]).toBe("field-group");
    field.dispose();
  });

  it("swallows a caption click while disabled", () => {
    const click = () => {
      const event = {
        defaultPrevented: false,
        preventDefault(): void {
          event.defaultPrevented = true;
        },
      };
      return event;
    };
    const disabled = fieldPrimitive({ label: "X", disabled: true });
    const blocked = click();
    disabled.part("label")?.on["click"]?.(blocked as unknown as Event);
    expect(blocked.defaultPrevented).toBe(true);
    disabled.dispose();

    const enabled = fieldPrimitive({ label: "X" });
    const untouched = click();
    enabled.part("label")?.on["click"]?.(untouched as unknown as Event);
    expect(untouched.defaultPrevented).toBe(false);
    enabled.dispose();
  });
});

describe("field primitive updates", () => {
  it("follows the props it is given", () => {
    const field = fieldPrimitive({ id: "email", label: "Email" });
    field.update({ label: "Mail", hint: "We never share it", error: "Required", invalid: true });
    expect(field.part("label")?.state).toEqual({
      text: "Mail",
      required: false,
      disabled: false,
    });
    expect(field.part("description")?.attrs["id"]).toBe("email-hint");
    expect(field.part("error")?.attrs["id"]).toBe("email-error");
    expect(field.part("root")?.attrs["data-invalid"]).toBe("");
    expect(field.api.describedBy()).toBe("email-hint email-error");
    field.dispose();
  });

  it("switches to the set shape when items arrive", () => {
    const field = fieldPrimitive({ id: "group", label: "Group" });
    expect(field.part("set")).toBeUndefined();
    field.update({ items: ["a"] });
    expect(field.part("set")?.tag).toBe("fieldset");
    field.update({ items: [] });
    expect(field.part("set")).toBeUndefined();
    field.dispose();
  });

  it("keeps the id it generated when the id prop stays absent", () => {
    const field = fieldPrimitive({ label: "Email" });
    const first = field.api.controlId();
    field.update({ label: "Mail" });
    expect(field.api.controlId()).toBe(first);
    field.dispose();
  });

  it("reports the host's own id when it changes", () => {
    const field = fieldPrimitive({ id: "a", label: "Email" });
    field.update({ id: "b" });
    expect(field.api.controlId()).toBe("b");
    expect(field.part("label")?.attrs["for"]).toBe("b");
    field.dispose();
  });

  it("stops notifying after dispose", () => {
    const listener = vi.fn();
    const field = fieldPrimitive({ id: "a", label: "Before" });
    field.subscribe(listener);
    field.dispose();
    field.update({ label: "After" });
    expect(listener).not.toHaveBeenCalled();
  });
});
