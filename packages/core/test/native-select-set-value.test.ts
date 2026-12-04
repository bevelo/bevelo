import { describe, expect, it, vi } from "vite-plus/test";
import { nativeSelectPrimitive } from "../src/primitives/native-select";

const visibility = [
  { value: "private", label: "Private" },
  { value: "workspace", label: "Workspace" },
  { value: "public", label: "Public link" },
];

describe("native select setValue", () => {
  it("takes an option's value or its label", () => {
    const onChange = vi.fn();
    const select = nativeSelectPrimitive({ options: visibility, defaultValue: "workspace", onChange });
    select.api.setValue("private");
    expect(select.api.value()).toBe("private");
    select.api.setValue("Public link");
    expect(select.api.value()).toBe("public");
    expect(onChange).toHaveBeenLastCalledWith("public");
    select.dispose();
  });

  it("refuses text that names no option and keeps the choice", () => {
    const onChange = vi.fn();
    const select = nativeSelectPrimitive({ options: visibility, defaultValue: "workspace", onChange });
    expect(() => select.api.setValue("Everyone")).toThrow(/not an option/);
    expect(select.api.value()).toBe("workspace");
    expect(onChange).not.toHaveBeenCalled();
    select.dispose();
  });

  it("takes any text when the options are the host's own children", () => {
    const select = nativeSelectPrimitive({});
    select.api.setValue("anything");
    expect(select.api.value()).toBe("anything");
    select.dispose();
  });
});
